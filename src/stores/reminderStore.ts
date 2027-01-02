import { create } from "zustand";
import { playChime, sendNotification } from "@/services/notificationService";
import { localDateKey } from "@/lib/utils";
import { useSettingsStore } from "./settingsStore";
import { normalizeBreakSeconds } from "@/lib/breakDuration";
import i18n from "@/locales";

export type ReminderPhase = "work" | "break";

interface ReminderStore {
  running: boolean;
  phase: ReminderPhase;
  remaining: number;
  /** Duration of the current countdown (used to render progress rings). */
  total: number;
  endsAt: number | null;
  completedToday: number;
  overlayOpen: boolean;
  /** Countdown for the fullscreen break overlay; the main reminder timer is
   * paused while it runs. */
  overlayRemaining: number;
  overlayEndsAt: number | null;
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
  return normalizeBreakSeconds(settings.breakSeconds);
}

function phaseDuration(phase: ReminderPhase): number {
  return phase === "work" ? workSeconds() : breakSeconds();
}

export const useReminderStore = create<ReminderStore>((set, get) => ({
  running: false,
  phase: "work",
  remaining: 20 * 60,
  total: 20 * 60,
  endsAt: null,
  completedToday: readBreakCount(),
  overlayOpen: false,
  overlayRemaining: 0,
  overlayEndsAt: null,
  breakSignal: 0,

  start: () => {
    const state = get();
    if (state.overlayEndsAt != null) return;
    const fresh = state.remaining <= 0;
    const remaining = fresh ? phaseDuration(state.phase) : state.remaining;
    set({
      running: true,
      endsAt: Date.now() + remaining * 1000,
      remaining,
      total: fresh ? remaining : state.total,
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
      total: duration,
      endsAt: state.running ? Date.now() + duration * 1000 : null,
    });
  },

  skipBreak: () => {
    const work = workSeconds();
    set({
      phase: "work",
      remaining: work,
      total: work,
      endsAt: Date.now() + work * 1000,
      overlayOpen: false,
      overlayRemaining: 0,
      overlayEndsAt: null,
      running: true,
    });
  },

  snooze: () => {
    // The button always promises a 5-minute snooze and also updates the
    // configured work duration to 5 minutes so the next cycles match.
    const snoozeSeconds = 5 * 60;
    void useSettingsStore.getState().setReminder({ workMinutes: 5 });
    set({
      phase: "work",
      remaining: snoozeSeconds,
      total: snoozeSeconds,
      endsAt: Date.now() + snoozeSeconds * 1000,
      overlayOpen: false,
      overlayRemaining: 0,
      overlayEndsAt: null,
      running: true,
    });
  },

  dismissOverlay: () => {
    const state = get();
    if (state.overlayEndsAt != null) {
      const work = workSeconds();
      set({
        phase: "work",
        remaining: work,
        total: work,
        endsAt: Date.now() + work * 1000,
        overlayOpen: false,
        overlayRemaining: 0,
        overlayEndsAt: null,
        running: true,
      });
      return;
    }
    set({ overlayOpen: false });
  },

  configure: () => {
    const reminder = useSettingsStore.getState().reminder;
    if (!reminder.enabled) {
      get().pause();
      set({ overlayOpen: false, overlayRemaining: 0, overlayEndsAt: null });
      return;
    }
    const state = get();
    if (state.phase === "work" && !state.running) {
      const duration = workSeconds();
      set({
        remaining: duration,
        total: duration,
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
    // Forced fullscreen break: the main reminder timer stays paused while the
    // overlay counts down the break duration; when it ends, close the overlay
    // and restart the work countdown.
    if (state.overlayEndsAt != null) {
      const overlayRemaining = Math.max(
        0,
        Math.ceil((state.overlayEndsAt - Date.now()) / 1000),
      );
      if (overlayRemaining > 0) {
        set({ overlayRemaining });
        return;
      }
      const duration = workSeconds();
      set({
        phase: "work",
        remaining: duration,
        total: duration,
        endsAt: Date.now() + duration * 1000,
        overlayOpen: false,
        overlayRemaining: 0,
        overlayEndsAt: null,
        running: true,
      });
      return;
    }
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
      if (settings.fullscreen) {
        // Pause the reminder timer; the overlay owns its own countdown.
        set({
          phase: "break",
          remaining: duration,
          total: duration,
          endsAt: null,
          running: false,
          completedToday: count,
          overlayOpen: true,
          overlayRemaining: duration,
          overlayEndsAt: Date.now() + duration * 1000,
          breakSignal: state.breakSignal + 1,
        });
      } else {
        set({
          phase: "break",
          remaining: duration,
          total: duration,
          endsAt: Date.now() + duration * 1000,
          completedToday: count,
          overlayOpen: false,
          overlayRemaining: 0,
          overlayEndsAt: null,
          breakSignal: state.breakSignal + 1,
        });
      }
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
        total: duration,
        endsAt: Date.now() + duration * 1000,
        overlayOpen: false,
        overlayRemaining: 0,
        overlayEndsAt: null,
      });
    }
  },
}));
