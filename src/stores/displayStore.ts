import { create } from "zustand";
import { displayService } from "@/services/displayService";
import { settingsService } from "@/services/settingsService";
import { call, normalizeError } from "@/services/backend";
import {
  DEFAULT_COLOR_CONFIG,
  clampConfig,
  type AppErrorShape,
  type ColorConfig,
  type DisplayInfo,
  type DisplaySettings,
} from "@/types";

type SharedConfigMap = Record<string, ColorConfig>;

const applyTimers = new Map<string, ReturnType<typeof setTimeout>>();

function configFromSettings(saved: DisplaySettings): ColorConfig {
  return clampConfig({
    brightness: saved.brightness,
    colorTemperature: saved.colorTemperature,
    red: saved.red,
    green: saved.green,
    blue: saved.blue,
    gamma: saved.gamma,
    saturation: saved.saturation,
    contrast: saved.contrast,
  });
}

interface DisplayStore {
  displays: DisplayInfo[];
  configs: SharedConfigMap;
  activeDisplayId: string | null;
  enabled: boolean;
  syncDisplays: boolean;
  loading: boolean;
  initialized: boolean;
  applying: Record<string, boolean>;
  lastManualEditAt: number | null;
  error: AppErrorShape | null;
  load: () => Promise<void>;
  refreshDisplays: () => Promise<void>;
  setActiveDisplay: (id: string) => Promise<void>;
  updateConfig: (displayId: string, patch: Partial<ColorConfig>) => void;
  applyConfigToAll: (config: ColorConfig) => Promise<void>;
  setEnabled: (enabled: boolean) => Promise<void>;
  setSyncDisplays: (sync: boolean) => Promise<void>;
  applyDisplay: (displayId: string, immediate?: boolean) => Promise<boolean>;
  applyAll: (immediate?: boolean) => Promise<boolean>;
  reapply: () => Promise<void>;
  resetDisplay: (displayId: string) => Promise<void>;
  resetAll: () => Promise<void>;
  clearError: () => void;
}

async function pushConfig(
  display: DisplayInfo,
  config: ColorConfig,
  enabled: boolean,
): Promise<boolean> {
  useDisplayStore.setState((state) => ({
    applying: { ...state.applying, [display.id]: true },
  }));
  try {
    await displayService.apply(display.id, display.platformId, config, enabled);
    useDisplayStore.setState((state) => ({
      applying: { ...state.applying, [display.id]: false },
    }));
    return true;
  } catch (error) {
    useDisplayStore.setState((state) => ({
      applying: { ...state.applying, [display.id]: false },
      error: normalizeError(error),
    }));
    return false;
  }
}

export const useDisplayStore = create<DisplayStore>((set, get) => ({
  displays: [],
  configs: {},
  activeDisplayId: null,
  enabled: false,
  syncDisplays: false,
  loading: false,
  initialized: false,
  applying: {},
  lastManualEditAt: null,
  error: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const [displays, saved, settings] = await Promise.all([
        displayService.getDisplays(),
        displayService.getSavedSettings(),
        settingsService.getAll(),
      ]);
      const savedMap = new Map(saved.map((item) => [item.displayId, item]));
      const configs: SharedConfigMap = {};
      for (const display of displays) {
        const stored = savedMap.get(display.id);
        configs[display.id] = stored
          ? configFromSettings(stored)
          : { ...DEFAULT_COLOR_CONFIG };
      }

      const enabled = settings.eye_care_enabled === "true";
      const syncDisplays = settings.sync_displays === "true";
      const storedActive = settings.active_display;
      const activeDisplayId =
        (storedActive && displays.some((d) => d.id === storedActive)
          ? storedActive
          : displays.find((d) => d.isPrimary)?.id ?? displays[0]?.id) ?? null;

      set({
        displays,
        configs,
        enabled,
        syncDisplays,
        activeDisplayId,
        loading: false,
        initialized: true,
      });

      void call("update_tray_status", { enabled }).catch(() => undefined);
      if (enabled) {
        await get().applyAll(true);
      }
    } catch (error) {
      set({ loading: false, initialized: true, error: normalizeError(error) });
    }
  },

  refreshDisplays: async () => {
    try {
      const [displays, saved] = await Promise.all([
        displayService.getDisplays(),
        displayService.getSavedSettings(),
      ]);
      const savedMap = new Map(saved.map((item) => [item.displayId, item]));
      const state = get();
      const configs: SharedConfigMap = { ...state.configs };
      const knownIds = new Set(state.displays.map((display) => display.id));
      const added: DisplayInfo[] = [];
      for (const display of displays) {
        if (!configs[display.id]) {
          const stored = savedMap.get(display.id);
          configs[display.id] = stored
            ? configFromSettings(stored)
            : { ...DEFAULT_COLOR_CONFIG };
        }
        if (!knownIds.has(display.id)) added.push(display);
      }
      let activeDisplayId = state.activeDisplayId;
      if (!activeDisplayId || !displays.some((d) => d.id === activeDisplayId)) {
        activeDisplayId =
          displays.find((d) => d.isPrimary)?.id ?? displays[0]?.id ?? null;
      }
      set({ displays, configs, activeDisplayId });
      if (state.enabled) {
        // Apply only displays that just appeared; re-applying everything on a
        // timer would be wasteful and can cause visible flicker.
        await Promise.all(
          added.map((display) =>
            pushConfig(display, configs[display.id] ?? DEFAULT_COLOR_CONFIG, true),
          ),
        );
      }
    } catch (error) {
      set({ error: normalizeError(error) });
    }
  },

  setActiveDisplay: async (id) => {
    if (!get().displays.some((display) => display.id === id)) return;
    set({ activeDisplayId: id });
    try {
      await settingsService.set("active_display", id);
    } catch {
      // Non-fatal preference save.
    }
  },

  updateConfig: (displayId, patch) => {
    const state = get();
    const base = state.configs[displayId] ?? DEFAULT_COLOR_CONFIG;
    const next = clampConfig({ ...base, ...patch });
    const targets = state.syncDisplays
      ? state.displays.map((display) => display.id)
      : [displayId];
    const configs = { ...state.configs };
    for (const target of targets) {
      configs[target] = next;
    }
    set({ configs, lastManualEditAt: Date.now() });

    for (const target of targets) {
      const timer = applyTimers.get(target);
      if (timer) clearTimeout(timer);
      applyTimers.set(
        target,
        setTimeout(() => {
          applyTimers.delete(target);
          get().applyDisplay(target);
        }, 80),
      );
    }
  },

  applyConfigToAll: async (config) => {
    const state = get();
    const normalized = clampConfig(config);
    const configs = { ...state.configs };
    for (const display of state.displays) {
      configs[display.id] = { ...normalized };
    }
    set({ configs });
    const results = await Promise.all(
      state.displays.map((display) => get().applyDisplay(display.id, true)),
    );
    if (results.some((ok) => !ok)) {
      throw (
        get().error ?? {
          code: "SYSTEM_API_ERROR",
          message: "Failed to apply the display settings.",
        }
      );
    }
  },

  setEnabled: async (enabled) => {
    set({ enabled });
    try {
      await settingsService.set("eye_care_enabled", enabled ? "true" : "false");
    } catch {
      // Keep UI responsive even if persistence fails.
    }
    void call("update_tray_status", { enabled }).catch(() => undefined);
    if (enabled) {
      const ok = await get().applyAll(true);
      if (!ok) {
        throw (
          get().error ?? {
            code: "SYSTEM_API_ERROR",
            message: "Failed to apply the display settings.",
          }
        );
      }
    } else {
      try {
        await displayService.restoreAll();
      } catch (error) {
        const normalized = normalizeError(error);
        set({ error: normalized });
        throw normalized;
      }
    }
  },

  setSyncDisplays: async (sync) => {
    set({ syncDisplays: sync });
    try {
      await settingsService.set("sync_displays", sync ? "true" : "false");
    } catch {
      // Non-fatal.
    }
  },

  applyDisplay: async (displayId, immediate) => {
    const timer = applyTimers.get(displayId);
    if (timer) {
      clearTimeout(timer);
      applyTimers.delete(displayId);
    }
    const run = async (): Promise<boolean> => {
      const state = get();
      const display = state.displays.find((item) => item.id === displayId);
      if (!display) return true;
      const config = state.configs[displayId] ?? DEFAULT_COLOR_CONFIG;
      return pushConfig(display, config, state.enabled);
    };
    if (immediate) {
      return run();
    }
    applyTimers.set(displayId, setTimeout(() => void run(), 30));
    return true;
  },

  applyAll: async (immediate) => {
    const state = get();
    const results = await Promise.all(
      state.displays.map(async (display) => {
        if (!immediate) {
          void get().applyDisplay(display.id);
          return true;
        }
        return pushConfig(
          display,
          state.configs[display.id] ?? DEFAULT_COLOR_CONFIG,
          state.enabled,
        );
      }),
    );
    return results.every(Boolean);
  },

  reapply: async () => {
    const state = get();
    if (!state.enabled || state.displays.length === 0) return;
    await state.applyAll(true);
  },

  resetDisplay: async (displayId) => {
    const state = get();
    const display = state.displays.find((item) => item.id === displayId);
    if (!display) return;
    try {
      await displayService.reset(display.id, display.platformId);
      set((current) => ({
        configs: { ...current.configs, [display.id]: { ...DEFAULT_COLOR_CONFIG } },
      }));
      if (state.enabled) {
        const ok = await pushConfig(display, { ...DEFAULT_COLOR_CONFIG }, true);
        if (!ok) {
          throw (
            get().error ?? {
              code: "SYSTEM_API_ERROR",
              message: "Failed to apply the display settings.",
            }
          );
        }
      }
    } catch (error) {
      const normalized = normalizeError(error);
      set({ error: normalized });
      throw normalized;
    }
  },

  resetAll: async () => {
    try {
      await displayService.resetAll();
      const state = get();
      const configs: SharedConfigMap = {};
      for (const display of state.displays) {
        configs[display.id] = { ...DEFAULT_COLOR_CONFIG };
      }
      set({ configs });
      if (state.enabled) {
        const ok = await get().applyAll(true);
        if (!ok) {
          throw (
            get().error ?? {
              code: "SYSTEM_API_ERROR",
              message: "Failed to apply the display settings.",
            }
          );
        }
      }
    } catch (error) {
      const normalized = normalizeError(error);
      set({ error: normalized });
      throw normalized;
    }
  },

  clearError: () => set({ error: null }),
}));
