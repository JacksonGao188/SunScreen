import { create } from "zustand";
import { displayService } from "@/services/displayService";
import { settingsService } from "@/services/settingsService";
import { useSmartBrightnessStore } from "@/stores/smartBrightnessStore";
import { displaySupportsControl } from "@/lib/display";
import { withAppliedBrightness } from "@/lib/smartBrightness";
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

export type DisplayConfigMap = SharedConfigMap;

export interface DisplayPreviewSnapshot {
  configs: DisplayConfigMap;
  enabled: boolean;
}

const applyTimers = new Map<string, ReturnType<typeof setTimeout>>();
const previewTimers = new Map<string, ReturnType<typeof setTimeout>>();
let previewEpoch = 0;

function clearApplyTimers() {
  applyTimers.forEach((timer) => clearTimeout(timer));
  applyTimers.clear();
}

function clearPreviewTimers() {
  previewTimers.forEach((timer) => clearTimeout(timer));
  previewTimers.clear();
}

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
  previewing: boolean;
  error: AppErrorShape | null;
  load: () => Promise<void>;
  refreshDisplays: () => Promise<void>;
  setActiveDisplay: (id: string) => Promise<void>;
  updateConfig: (displayId: string, patch: Partial<ColorConfig>) => void;
  /**
   * Applies a temporary brightness override without changing the saved preset.
   * Used by smart brightness; re-applying the base config restores it.
   */
  applyAdaptiveBrightness: (
    displayId: string,
    brightness: number,
  ) => Promise<boolean>;
  applyConfigToAll: (config: ColorConfig) => Promise<void>;
  beginPreview: () => void;
  previewConfig: (config: ColorConfig) => void;
  restorePreview: (snapshot: DisplayPreviewSnapshot) => Promise<void>;
  endPreview: () => void;
  setEnabled: (enabled: boolean) => Promise<void>;
  setSyncDisplays: (sync: boolean) => Promise<void>;
  applyDisplay: (displayId: string, immediate?: boolean) => Promise<boolean>;
  applyAll: (immediate?: boolean) => Promise<boolean>;
  reapply: () => Promise<void>;
  resetDisplay: (displayId: string) => Promise<void>;
  resetAll: () => Promise<void>;
  clearError: () => void;
}

async function runApply(
  display: DisplayInfo,
  apply: () => Promise<void>,
): Promise<boolean> {
  if (!displaySupportsControl(display.capabilities)) {
    return true;
  }
  useDisplayStore.setState((state) => ({
    applying: { ...state.applying, [display.id]: true },
  }));
  try {
    await apply();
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

async function pushConfig(
  display: DisplayInfo,
  config: ColorConfig,
  enabled: boolean,
): Promise<boolean> {
  return runApply(display, () =>
    displayService.apply(display.id, display.platformId, config, enabled),
  );
}

/**
 * Applies a configuration without saving it as the display's preset. Used when
 * replaying what is actually on screen (smart brightness, wake recovery) so
 * the temporary override does not leak into the user's saved brightness.
 */
async function pushTransientConfig(
  display: DisplayInfo,
  config: ColorConfig,
): Promise<boolean> {
  return runApply(display, () =>
    displayService.applyBrightness(display.platformId, config),
  );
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
  previewing: false,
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
    const display = state.displays.find((item) => item.id === displayId);
    if (!display || !displaySupportsControl(display.capabilities)) return;
    const base = state.configs[displayId] ?? DEFAULT_COLOR_CONFIG;
    const next = clampConfig({ ...base, ...patch });
    const targets = state.syncDisplays
      ? state.displays
          .filter((item) => displaySupportsControl(item.capabilities))
          .map((item) => item.id)
      : [displayId];
    const configs = { ...state.configs };
    for (const target of targets) {
      configs[target] = next;
    }
    set({ configs, lastManualEditAt: Date.now() });

    // A manual brightness change is applied immediately; keep the animated
    // "effective brightness" display in sync until the next sample.
    if (patch.brightness !== undefined) {
      const smart = useSmartBrightnessStore.getState();
      for (const target of targets) {
        smart.updateAppliedBrightness(target, next.brightness);
      }
    }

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

  applyAdaptiveBrightness: async (displayId, brightness) => {
    const state = get();
    const display = state.displays.find((item) => item.id === displayId);
    if (!display || !displaySupportsControl(display.capabilities)) return false;
    const base = state.configs[displayId] ?? DEFAULT_COLOR_CONFIG;
    const config = clampConfig({ ...base, brightness });
    try {
      // Transient apply: the saved preset and its crash-safe recovery record
      // stay untouched. Transitions call this several times per second.
      await displayService.applyBrightness(display.platformId, config);
      return true;
    } catch (error) {
      set({ error: normalizeError(error) });
      return false;
    }
  },

  beginPreview: () => {
    clearApplyTimers();
    clearPreviewTimers();
    previewEpoch += 1;
    set({ previewing: true });
  },

  previewConfig: (config) => {
    const state = get();
    const normalized = clampConfig(config);
    const targets = state.displays.filter((display) =>
      displaySupportsControl(display.capabilities),
    );
    if (targets.length === 0) return;
    const configs = { ...state.configs };
    for (const display of targets) {
      configs[display.id] = normalized;
    }
    set({ configs, previewing: true });
    const epoch = previewEpoch;
    for (const display of targets) {
      const existing = previewTimers.get(display.id);
      if (existing) clearTimeout(existing);
      previewTimers.set(
        display.id,
        setTimeout(() => {
          previewTimers.delete(display.id);
          if (previewEpoch !== epoch || !get().previewing) return;
          void displayService
            .preview(display.id, display.platformId, normalized)
            .catch((error) => {
              set({ error: normalizeError(error) });
            });
        }, 60),
      );
    }
  },

  endPreview: () => {
    clearPreviewTimers();
    previewEpoch += 1;
    set({ previewing: false });
  },

  restorePreview: async (snapshot) => {
    clearPreviewTimers();
    previewEpoch += 1;
    const state = get();
    const configs: SharedConfigMap = {
      ...state.configs,
      ...snapshot.configs,
    };
    set({ configs, enabled: snapshot.enabled, previewing: false });
    const targets = state.displays.filter((display) =>
      displaySupportsControl(display.capabilities),
    );
    await Promise.all(
      targets.map((display) =>
        pushConfig(
          display,
          snapshot.configs[display.id] ?? DEFAULT_COLOR_CONFIG,
          snapshot.enabled,
        ),
      ),
    );
  },

  applyConfigToAll: async (config) => {
    const state = get();
    const normalized = clampConfig(config);
    const controllable = state.displays.filter((display) =>
      displaySupportsControl(display.capabilities),
    );
    const configs = { ...state.configs };
    for (const display of controllable) {
      configs[display.id] = { ...normalized };
    }
    set({ configs });
    const results = await Promise.all(
      controllable.map((display) => get().applyDisplay(display.id, true)),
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
      state.displays
        .filter((display) => displaySupportsControl(display.capabilities))
        .map(async (display) => {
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
    if (state.previewing || !state.enabled || state.displays.length === 0) {
      return;
    }
    // Smart brightness keeps a temporary brightness override on top of the
    // saved preset. Replaying the raw preset here (after wake or a display
    // change) would undo the dimming, and the sampler's debounce would not
    // restore it until the sampled content changes.
    const smart = useSmartBrightnessStore.getState();
    const metrics = smart.permission === "granted" ? smart.metrics : {};
    await Promise.all(
      state.displays
        .filter((display) => displaySupportsControl(display.capabilities))
        .map((display) =>
          pushTransientConfig(
            display,
            withAppliedBrightness(
              state.configs[display.id] ?? DEFAULT_COLOR_CONFIG,
              metrics[display.id],
            ),
          ),
        ),
    );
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
