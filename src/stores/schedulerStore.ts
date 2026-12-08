import { create } from "zustand";
import { scheduleService, type ScheduleInput } from "@/services/scheduleService";
import { normalizeError } from "@/services/backend";
import { isoWeekday, isTimeWithin } from "@/lib/utils";
import { solarTimes, twilightState } from "@/lib/solar";
import type { AppErrorShape, ColorConfig, Preset, Schedule } from "@/types";
import { useDisplayStore } from "./displayStore";
import { usePresetStore } from "./presetStore";
import { useSettingsStore } from "./settingsStore";

interface SchedulerStore {
  schedules: Schedule[];
  loading: boolean;
  error: AppErrorShape | null;
  lastSunApplyAt: number | null;
  load: () => Promise<void>;
  save: (id: string | null, input: ScheduleInput) => Promise<Schedule | null>;
  remove: (id: string) => Promise<boolean>;
  runEngine: () => Promise<void>;
  clearError: () => void;
}

let lastTaskKey: string | null = null;

function interpolateColor(
  day: ColorConfig,
  night: ColorConfig,
  dayFactor: number,
): ColorConfig {
  const t = Math.min(1, Math.max(0, dayFactor));
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    brightness: lerp(night.brightness, day.brightness),
    colorTemperature: Math.round(
      lerp(night.colorTemperature, day.colorTemperature),
    ),
    red: lerp(night.red, day.red),
    green: lerp(night.green, day.green),
    blue: lerp(night.blue, day.blue),
    gamma: lerp(night.gamma, day.gamma),
    saturation: lerp(night.saturation, day.saturation),
    contrast: lerp(night.contrast, day.contrast),
  };
}

function configChanged(a: ColorConfig, b: ColorConfig): boolean {
  return (
    Math.abs(a.brightness - b.brightness) >= 0.5 ||
    Math.abs(a.colorTemperature - b.colorTemperature) >= 25 ||
    Math.abs(a.saturation - b.saturation) >= 0.5 ||
    Math.abs(a.contrast - b.contrast) >= 0.01 ||
    Math.abs(a.gamma - b.gamma) >= 0.01
  );
}

async function applyAutomation(config: ColorConfig) {
  try {
    const display = useDisplayStore.getState();
    if (!display.enabled) {
      await display.setEnabled(true);
    }
    await useDisplayStore.getState().applyConfigToAll(config);
  } catch {
    // The display store reports failures through its global error toast.
  }
}

function findPreset(id: string | null | undefined): Preset | undefined {
  if (!id) return undefined;
  return usePresetStore.getState().presets.find((preset) => preset.id === id);
}

export const useSchedulerStore = create<SchedulerStore>((set, get) => ({
  schedules: [],
  loading: false,
  error: null,
  lastSunApplyAt: null,

  load: async () => {
    set({ loading: true });
    try {
      const schedules = await scheduleService.list();
      set({ schedules, loading: false });
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
    }
  },

  save: async (id, input) => {
    try {
      const schedule = id
        ? await scheduleService.update(id, input)
        : await scheduleService.create(input);
      await get().load();
      return schedule;
    } catch (error) {
      set({ error: normalizeError(error) });
      return null;
    }
  },

  remove: async (id) => {
    try {
      await scheduleService.delete(id);
      await get().load();
      return true;
    } catch (error) {
      set({ error: normalizeError(error) });
      return false;
    }
  },

  runEngine: async () => {
    if (useDisplayStore.getState().previewing) return;
    const { auto } = useSettingsStore.getState();
    if (!auto.enabled) return;

    const now = new Date();
    const weekday = isoWeekday(now);
    const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    const schedules = get().schedules;

    let matchedKey: string | null = null;
    let matchedPreset: Preset | undefined;

    if (auto.tasksEnabled) {
      for (const schedule of schedules) {
        if (!schedule.enabled) continue;
        if (!schedule.weekdays.includes(weekday)) continue;
        if (!isTimeWithin(minutes, schedule.startTime, schedule.endTime)) continue;
        const preset = findPreset(schedule.presetId);
        if (!preset) continue;
        matchedKey = `${schedule.id}:${now.toDateString()}:${schedule.startTime}`;
        matchedPreset = preset;
        break;
      }
    }

    if (matchedKey && matchedPreset) {
      if (matchedKey !== lastTaskKey) {
        lastTaskKey = matchedKey;
        await applyAutomation(matchedPreset.config);
      }
      return;
    }
    lastTaskKey = null;

    if (!auto.sunEnabled) return;
    if (auto.latitude == null || auto.longitude == null) return;

    // Don't fight a user who just adjusted a slider manually.
    const manualAt = useDisplayStore.getState().lastManualEditAt;
    if (manualAt && Date.now() - manualAt < 120_000) return;

    const times = solarTimes(now, auto.latitude, auto.longitude);
    if (!times) return;

    const currentMinute = Math.floor(minutes / 5);
    const last = get().lastSunApplyAt;
    if (last != null && currentMinute === last) return;

    const dayPreset = findPreset(auto.dayPresetId) ?? findPreset("sys-day");
    const nightPreset =
      findPreset(auto.nightPresetId) ?? findPreset("sys-sleep");
    if (!dayPreset || !nightPreset) return;

    const state = twilightState(now, times, auto.transitionMinutes);
    const desired = interpolateColor(
      dayPreset.config,
      nightPreset.config,
      state.dayFactor,
    );

    const displayState = useDisplayStore.getState();
    const activeId = displayState.activeDisplayId;
    const current = activeId ? displayState.configs[activeId] : undefined;
    if (current && !configChanged(current, desired)) {
      set({ lastSunApplyAt: currentMinute });
      return;
    }

    set({ lastSunApplyAt: currentMinute });
    await applyAutomation(desired);
  },

  clearError: () => set({ error: null }),
}));
