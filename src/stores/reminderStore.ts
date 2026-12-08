import { create } from "zustand";
import { playChime, sendNotification } from "@/services/notificationService";
import { localDateKey } from "@/lib/utils";
import { useSettingsStore } from "./settingsStore";
import i18n from "@/locales";

export type ReminderPhase = "work" | "break";

interface ReminderStore {
  running: boolean;
  phase: ReminderPhase;
  remaining: number;
  endsAt: number | null;
  completedToday: number;
  overlayOpen: boolean;
  breakSignal: number;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  reset: () => void;
  skipBreak: () => void;
  snooze: () => void;
  dismissOverlay: () => void;
  configure: () => void;
  tick: () => void;
}

const BREAK_COUNT_KEY = "sunscreen-break-count";

function readBreakCount(): number {
  try {
    const raw = localStorage.getItem(BREAK_COUNT_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date: string; count: number };
    if (parsed.date !== localDateKey(new Date())) return 0;
    return Number.isFinite(parsed.count) ? parsed.count : 0;
  } catch {
    return 0;
  }
}

function writeBreakCount(count: number) {
  try {
    localStorage.setItem(
      BREAK_COUNT_KEY,
      JSON.stringify({ date: localDateKey(new Date()), count }),
    );
  } catch {
    // Non-fatal.
  }
}

let ticker: ReturnType<typeof setInterval> | null = null;
let breakDate = localDateKey(new Date());

function workSeconds(): number {
  const settings = useSettingsStore.getState().reminder;
  return Math.max(1, Math.round(settings.workMinutes * 60));
}

function breakSeconds(): number {
  const settings = useSettingsStore.getState().reminder;
  return Math.max(5, Math.round(settings.breakSeconds));
}

function phaseDuration(phase: ReminderPhase): number {
  return phase === "work" ? workSeconds() : breakSeconds();
}

export const useReminderStore = create<ReminderStore>((set, get) => ({
  running: false,
  phase: "work",
  remaining: 20 * 60,
  endsAt: null,
  completedToday: readBreakCount(),
  overlayOpen: false,
  breakSignal: 0,

  start: () => {
    const state = get();
    const remaining = state.remaining > 0 ? state.remaining : phaseDuration(state.phase);
    set({
      running: true,
      endsAt: Date.now() + remaining * 1000,
      remaining,
    });
    if (!ticker) {
      ticker = setInterval(() => {
        useReminderStore.getState().tick();
      }, 1000);
    }
  },

  pause: () => {
    const state = get();
    const remaining =
      state.endsAt != null
        ? Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000))
        : state.remaining;
    set({ running: false, remaining, endsAt: null });
  },

  toggle: () => {
    if (get().running) {
      get().pause();
    } else {
      get().start();
    }
  },

  reset: () => {
    const state = get();
    const duration = phaseDuration(state.phase);
    set({
      remaining: duration,
      endsAt: state.running ? Date.now() + duration * 1000 : null,
    });
  },

  skipBreak: () => {
    const work = workSeconds();
    set({
      phase: "work",
      remaining: work,
      endsAt: Date.now() + work * 1000,
      overlayOpen: false,
      running: true,
    });
  },

  snooze: () => {
    const snoozeSeconds = Math.min(workSeconds(), 5 * 60);
    set({
      phase: "work",
      remaining: snoozeSeconds,
      endsAt: Date.now() + snoozeSeconds * 1000,
      overlayOpen: false,
      running: true,
    });
  },

  dismissOverlay: () => set({ overlayOpen: false }),

  configure: () => {
    const reminder = useSettingsStore.getState().reminder;
    if (!reminder.enabled) {
      get().pause();
      set({ overlayOpen: false });
      return;
    }
    const state = get();
    if (state.phase === "work" && !state.running) {
      const duration = workSeconds();
      set({
        remaining: duration,
        endsAt: Date.now() + duration * 1000,
        running: true,
      });
      if (!ticker) {
        ticker = setInterval(() => {
          useReminderStore.getState().tick();
        }, 1000);
      }
    }
  },

  tick: () => {
    const today = localDateKey(new Date());
    if (today !== breakDate) {
      breakDate = today;
      writeBreakCount(0);
      set({ completedToday: 0 });
    }
    const state = get();
    if (!state.running || state.endsAt == null) return;
    const remaining = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000));
    if (remaining > 0) {
      set({ remaining });
      return;
    }

    const settings = useSettingsStore.getState().reminder;
    if (state.phase === "work") {
      const count = state.completedToday + 1;
      writeBreakCount(count);
      const duration = breakSeconds();
      set({
        phase: "break",
        remaining: duration,
        endsAt: Date.now() + duration * 1000,
        completedToday: count,
        overlayOpen: settings.fullscreen,
        breakSignal: state.breakSignal + 1,
      });
      if (settings.notify) {
        void sendNotification(
          i18n.t("breaks.notificationTitle"),
          i18n.t("breaks.notificationBody"),
        );
      }
      if (settings.sound) {
        playChime();
      }
    } else {
      const duration = workSeconds();
      set({
        phase: "work",
        remaining: duration,
        endsAt: Date.now() + duration * 1000,
        overlayOpen: false,
      });
    }
  },
}));
