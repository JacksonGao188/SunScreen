import { create } from "zustand";
import { settingsService } from "@/services/settingsService";
import { normalizeError, isTauri } from "@/services/backend";
import { shortcutService } from "@/services/shortcutService";
import { refreshTray } from "@/services/trayService";
import { DEFAULT_THEME_COLOR, normalizeHexColor } from "@/lib/theme";
import { normalizeBreakSeconds } from "@/lib/breakDuration";
import {
  DEFAULT_REMINDER_SETTINGS,
  DEFAULT_SETTINGS,
  DEFAULT_SHORTCUTS,
  LANGUAGES,
  type AppErrorShape,
  type AutoSettings,
  type Language,
  type ReminderSettings,
  type ShortcutDef,
  type ThemeMode,
} from "@/types";

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return value === "true";
}

function parseNumber(value: string | undefined, fallback: number): number {
  const parsed = Number.parseFloat(value ?? "");
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseNullableNumber(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseShortcuts(value: string | undefined): ShortcutDef[] {
  const parsed = (() => {
    if (!value) return [] as ShortcutDef[];
    try {
      const items = JSON.parse(value) as ShortcutDef[];
      if (!Array.isArray(items)) return [];
      return items.filter(
        (item) =>
          typeof item.action === "string" &&
          typeof item.accelerator === "string" &&
          typeof item.enabled === "boolean",
      );
    } catch {
      return [];
    }
  })();
  if (parsed.length === 0) return DEFAULT_SHORTCUTS;
  // New actions (for example "reset all displays") must appear for existing
  // databases too, without discarding the user's custom bindings.
  const merged = [...parsed];
  for (const fallback of DEFAULT_SHORTCUTS) {
    if (!merged.some((item) => item.action === fallback.action)) {
      merged.push({ ...fallback });
    }
  }
  return merged;
}

function shortcutsNeedUpgrade(value: string | undefined): boolean {
  if (!value) return true;
  try {
    const items = JSON.parse(value) as ShortcutDef[];
    if (!Array.isArray(items)) return true;
    return DEFAULT_SHORTCUTS.some(
      (fallback) => !items.some((item) => item.action === fallback.action),
    );
  } catch {
    return true;
  }
}

interface SettingsStore {
  theme: ThemeMode;
  themeColor: string;
  language: Language;
  minimizeToTray: boolean;
  startAtLogin: boolean;
  autoRestore: boolean;
  reminder: ReminderSettings;
  auto: AutoSettings;
  shortcuts: ShortcutDef[];
  usageRecording: boolean;
  smartBrightness: boolean;
  smartBrightnessStrength: number;
  smartBrightnessMin: number;
  smartBrightnessMax: number;
  loaded: boolean;
  error: AppErrorShape | null;
  load: () => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setThemeColor: (color: string) => Promise<void>;
  setLanguage: (language: Language) => Promise<void>;
  setMinimizeToTray: (value: boolean) => Promise<void>;
  setStartAtLogin: (value: boolean) => Promise<void>;
  setAutoRestore: (value: boolean) => Promise<void>;
  setReminder: (patch: Partial<ReminderSettings>) => Promise<void>;
  setAuto: (patch: Partial<AutoSettings>) => Promise<void>;
  setShortcuts: (shortcuts: ShortcutDef[]) => Promise<void>;
  setUsageRecording: (value: boolean) => Promise<void>;
  setSmartBrightness: (value: boolean) => Promise<void>;
  setSmartBrightnessStrength: (value: number) => Promise<void>;
  setSmartBrightnessRange: (min: number, max: number) => Promise<void>;
  clearError: () => void;
}

async function syncAutostart(value: boolean) {
  if (!isTauri()) return;
  try {
    const autostart = await import("@tauri-apps/plugin-autostart");
    if (value) {
      // Always rewrite the login item with the current executable. On macOS
      // `isEnabled()` only checks that the LaunchAgent plist exists, not which
      // binary it launches, so an item registered by an older or dev build
      // would otherwise keep starting that build forever (e.g. after moving
      // the .app or switching between debug and release builds).
      await autostart.enable();
    } else if (await autostart.isEnabled()) {
      await autostart.disable();
    }
  } catch {
    // Login items can be restricted by the OS; the setting is still stored.
  }
}

async function persist(key: string, value: string) {
  try {
    await settingsService.set(key, value);
  } catch {
    // Preferences are best-effort; the UI stays usable offline.
  }
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  theme: DEFAULT_SETTINGS.theme,
  themeColor: DEFAULT_SETTINGS.themeColor,
  language: DEFAULT_SETTINGS.language,
  minimizeToTray: DEFAULT_SETTINGS.minimizeToTray,
  startAtLogin: DEFAULT_SETTINGS.startAtLogin,
  autoRestore: DEFAULT_SETTINGS.autoRestore,
  reminder: { ...DEFAULT_REMINDER_SETTINGS },
  auto: { ...DEFAULT_SETTINGS.auto },
  shortcuts: DEFAULT_SHORTCUTS,
  usageRecording: true,
  smartBrightness: DEFAULT_SETTINGS.smartBrightness,
  smartBrightnessStrength: DEFAULT_SETTINGS.smartBrightnessStrength,
  smartBrightnessMin: DEFAULT_SETTINGS.smartBrightnessMin,
  smartBrightnessMax: DEFAULT_SETTINGS.smartBrightnessMax,
  loaded: false,
  error: null,

  load: async () => {
    try {
      const raw = await settingsService.getAll();
      const theme: ThemeMode =
        raw.theme === "light" || raw.theme === "system" || raw.theme === "dark"
          ? raw.theme
          : DEFAULT_SETTINGS.theme;
      const themeColor =
        normalizeHexColor(raw.theme_color ?? "") ?? DEFAULT_THEME_COLOR;
      const language: Language = LANGUAGES.some(
        (option) => option.code === raw.language,
      )
        ? (raw.language as Language)
        : "zh-CN";
      const reminder: ReminderSettings = {
        enabled: parseBool(raw.reminder_enabled, false),
        workMinutes: Math.min(
          180,
          Math.max(1, parseNumber(raw.reminder_work_minutes, 20)),
        ),
        breakSeconds: normalizeBreakSeconds(
          parseNumber(raw.reminder_break_seconds, 60),
        ),
        notify: parseBool(raw.reminder_notify, true),
        sound: parseBool(raw.reminder_sound, true),
        fullscreen: parseBool(raw.reminder_fullscreen, false),
      };
      const auto: AutoSettings = {
        enabled: parseBool(raw.auto_enabled, DEFAULT_SETTINGS.auto.enabled),
        tasksEnabled: parseBool(raw.auto_tasks_enabled, true),
        sunEnabled: parseBool(raw.auto_sun_enabled, false),
        latitude: parseNullableNumber(raw.location_lat),
        longitude: parseNullableNumber(raw.location_lon),
        locationLabel: raw.location_label ?? "",
        transitionMinutes: Math.min(
          120,
          Math.max(1, parseNumber(raw.transition_minutes, 30)),
        ),
        dayPresetId: raw.auto_day_preset || "sys-day",
        nightPresetId: raw.auto_night_preset || "sys-sleep",
      };
      const smartStrength = Math.min(
        10,
        Math.max(
          0,
          Math.round(
            parseNumber(
              raw.smart_brightness_strength,
              DEFAULT_SETTINGS.smartBrightnessStrength,
            ),
          ),
        ),
      );
      const smartMin = Math.min(
        100,
        Math.max(
          0,
          Math.round(
            parseNumber(
              raw.smart_brightness_min,
              DEFAULT_SETTINGS.smartBrightnessMin,
            ),
          ),
        ),
      );
      const smartMax = Math.min(
        100,
        Math.max(
          0,
          Math.round(
            parseNumber(
              raw.smart_brightness_max,
              DEFAULT_SETTINGS.smartBrightnessMax,
            ),
          ),
        ),
      );
      const startAtLogin = parseBool(raw.start_at_login, false);
      const shortcuts = parseShortcuts(raw.shortcuts);
      if (shortcutsNeedUpgrade(raw.shortcuts)) {
        void persist("shortcuts", JSON.stringify(shortcuts));
        void shortcutService.register(shortcuts).catch(() => undefined);
      }
      set({
        theme,
        themeColor,
        language,
        minimizeToTray: parseBool(raw.minimize_to_tray, true),
        startAtLogin,
        autoRestore: parseBool(raw.auto_restore, true),
        reminder,
        auto,
        shortcuts,
        usageRecording: parseBool(raw.usage_recording, true),
        smartBrightness: parseBool(
          raw.smart_brightness,
          DEFAULT_SETTINGS.smartBrightness,
        ),
        smartBrightnessStrength: smartStrength,
        smartBrightnessMin: Math.min(smartMin, smartMax),
        smartBrightnessMax: Math.max(smartMin, smartMax),
        loaded: true,
      });
      void syncAutostart(startAtLogin);
    } catch (error) {
      set({ loaded: true, error: normalizeError(error) });
    }
  },

  setTheme: async (theme) => {
    set({ theme });
    await persist("theme", theme);
  },

  setThemeColor: async (color) => {
    const themeColor = normalizeHexColor(color) ?? DEFAULT_THEME_COLOR;
    set({ themeColor });
    await persist("theme_color", themeColor);
  },

  setLanguage: async (language) => {
    set({ language });
    await persist("language", language);
  },

  setMinimizeToTray: async (value) => {
    set({ minimizeToTray: value });
    await persist("minimize_to_tray", value ? "true" : "false");
  },

  setStartAtLogin: async (value) => {
    set({ startAtLogin: value });
    await persist("start_at_login", value ? "true" : "false");
    if (!isTauri()) return;
    try {
      const autostart = await import("@tauri-apps/plugin-autostart");
      if (value) {
        await autostart.enable();
      } else {
        await autostart.disable();
      }
    } catch (error) {
      set({ error: normalizeError(error) });
    }
  },

  setAutoRestore: async (value) => {
    set({ autoRestore: value });
    await persist("auto_restore", value ? "true" : "false");
  },

  setReminder: async (patch) => {
    const next = { ...get().reminder, ...patch };
    set({ reminder: next });
    await Promise.all([
      persist("reminder_enabled", next.enabled ? "true" : "false"),
      persist("reminder_work_minutes", String(next.workMinutes)),
      persist("reminder_break_seconds", String(next.breakSeconds)),
      persist("reminder_notify", next.notify ? "true" : "false"),
      persist("reminder_sound", next.sound ? "true" : "false"),
      persist("reminder_fullscreen", next.fullscreen ? "true" : "false"),
    ]);
  },

  setAuto: async (patch) => {
    const next = { ...get().auto, ...patch };
    set({ auto: next });
    await Promise.all([
      persist("auto_enabled", next.enabled ? "true" : "false"),
      persist("auto_tasks_enabled", next.tasksEnabled ? "true" : "false"),
      persist("auto_sun_enabled", next.sunEnabled ? "true" : "false"),
      persist("location_lat", next.latitude == null ? "" : String(next.latitude)),
      persist(
        "location_lon",
        next.longitude == null ? "" : String(next.longitude),
      ),
      persist("location_label", next.locationLabel),
      persist("transition_minutes", String(next.transitionMinutes)),
      persist("auto_day_preset", next.dayPresetId),
      persist("auto_night_preset", next.nightPresetId),
    ]);
  },

  setShortcuts: async (shortcuts) => {
    set({ shortcuts });
    await persist("shortcuts", JSON.stringify(shortcuts));
  },

  setUsageRecording: async (value) => {
    set({ usageRecording: value });
    await persist("usage_recording", value ? "true" : "false");
  },

  setSmartBrightness: async (value) => {
    set({ smartBrightness: value });
    await persist("smart_brightness", value ? "true" : "false");
    // Keep the tray checkmark in sync, including when the OS declined the
    // screen-recording permission and the value stayed unchanged.
    void refreshTray();
  },

  setSmartBrightnessStrength: async (value) => {
    const smartBrightnessStrength = Math.min(
      10,
      Math.max(0, Math.round(value)),
    );
    set({ smartBrightnessStrength });
    await persist("smart_brightness_strength", String(smartBrightnessStrength));
  },

  setSmartBrightnessRange: async (min, max) => {
    const low = Math.min(100, Math.max(0, Math.round(min)));
    const high = Math.min(100, Math.max(0, Math.round(max)));
    const smartBrightnessMin = Math.min(low, high);
    const smartBrightnessMax = Math.max(low, high);
    set({ smartBrightnessMin, smartBrightnessMax });
    await Promise.all([
      persist("smart_brightness_min", String(smartBrightnessMin)),
      persist("smart_brightness_max", String(smartBrightnessMax)),
    ]);
  },

  clearError: () => set({ error: null }),
}));
