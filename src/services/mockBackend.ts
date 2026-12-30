/**
 * Browser-only mock of the Rust backend. It exists so the whole UI can be
 * developed and verified without Tauri. All data is kept in localStorage and
 * no display is ever touched.
 */
import {
  clampConfig,
  type ColorConfig,
  type DisplaySettings,
  type Preset,
  type RecoveryState,
  type Schedule,
  type ShortcutDef,
  type ShortcutResult,
  type UsageLog,
} from "@/types";
import {
  DEFAULT_SETTINGS_MAP,
  MOCK_DISPLAYS,
  buildSystemPresets,
} from "./mockData";
import { normalizeAccelerator } from "@/lib/shortcut";

const STORAGE_KEY = "sunscreen-mock-db-v1";

interface MockDb {
  settings: Record<string, string>;
  presets: Preset[];
  schedules: Schedule[];
  usage: UsageLog[];
  displaySettings: Record<string, DisplaySettings>;
  applied: Record<string, ColorConfig>;
  recoveries: Record<string, RecoveryState>;
}

const now = () => new Date().toISOString();

function seeded(): MockDb {
  return {
    settings: { ...DEFAULT_SETTINGS_MAP },
    presets: buildSystemPresets(now()),
    schedules: [],
    usage: [],
    displaySettings: {},
    applied: {},
    recoveries: {},
  };
}

let memo: MockDb | null = null;

function loadDb(): MockDb {
  if (memo) return memo;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockDb>;
      const base = seeded();
      memo = {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings ?? {}) },
        presets: parsed.presets?.length ? parsed.presets : base.presets,
      };
      return memo;
    }
  } catch {
    // Corrupted preview data: start clean.
  }
  memo = seeded();
  save();
  return memo;
}

function save() {
  if (!memo) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memo));
  } catch {
    // Storage can be unavailable (private mode); keep the in-memory copy.
  }
}

function fail(code: string, message: string): never {
  throw { code, message };
}

const delay = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

function findPreset(id: string): Preset {
  const db = loadDb();
  const preset = db.presets.find((p) => p.id === id);
  if (!preset) fail("NOT_FOUND", `Preset ${id} was not found.`);
  return preset;
}

export async function mockInvoke<T>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  await delay();
  const db = loadDb();
  const arg = <V>(name: string): V => args[name] as V;

  switch (command) {
    case "get_displays":
      return MOCK_DISPLAYS as T;

    case "sample_screen": {
      // Browser preview: synthesize plausible content so the whole smart
      // brightness flow can be exercised without touching a real display.
      const seconds = Date.now() / 1000;
      const whiteRatio = 0.28 + 0.22 * Math.abs(Math.sin(seconds / 24));
      const blackRatio = 0.18 + 0.14 * Math.abs(Math.cos(seconds / 31));
      return {
        whiteRatio,
        blackRatio,
        meanLuminance: Math.min(1, 0.3 + whiteRatio - blackRatio),
        highlightRatio: Math.max(0, whiteRatio - 0.25) * 0.8,
        contrast: Math.min(1, Math.abs(whiteRatio - blackRatio) + 0.1),
        sampleCount: 16000,
      } as T;
    }

    case "check_screen_capture_permission":
    case "request_screen_capture_permission":
      return true as T;

    case "open_screen_capture_settings":
      return undefined as T;

    case "open_break_overlay_windows":
      // Browser preview has a single window; the in-app overlay covers it.
      return 0 as T;

    case "close_break_overlay_windows":
      return undefined as T;

    case "get_display_capabilities": {
      const display = MOCK_DISPLAYS.find((d) => d.id === arg<string>("displayId"));
      if (!display) fail("DEVICE_NOT_FOUND", "The selected display is not connected.");
      return display.capabilities as T;
    }

    case "apply_display_state": {
      const displayId = arg<string>("displayId");
      const config = clampConfig(arg<ColorConfig>("config"));
      const enabled = arg<boolean>("enabled");
      const display = MOCK_DISPLAYS.find((d) => d.id === displayId);
      if (!display) fail("DEVICE_NOT_FOUND", "The selected display is not connected.");
      db.displaySettings[displayId] = {
        displayId,
        ...config,
        updatedAt: now(),
      };
      if (enabled) {
        db.applied[displayId] = config;
        db.recoveries[displayId] = {
          id: `mock-recovery-${displayId}`,
          displayId,
          originalState: JSON.stringify({ captured: true, platform: "browser-mock" }),
          appliedState: JSON.stringify(config),
          isActive: true,
          createdAt: db.recoveries[displayId]?.createdAt ?? now(),
          updatedAt: now(),
        };
      } else {
        delete db.applied[displayId];
        delete db.recoveries[displayId];
      }
      save();
      return undefined as T;
    }

    case "preview_display_state": {
      const displayId = arg<string>("displayId");
      const config = clampConfig(arg<ColorConfig>("config"));
      const display = MOCK_DISPLAYS.find((item) => item.id === displayId);
      if (!display) fail("DEVICE_NOT_FOUND", "The selected display is not connected.");
      db.applied[displayId] = config;
      db.recoveries[displayId] = {
        id: `mock-recovery-${displayId}`,
        displayId,
        originalState: JSON.stringify({ captured: true, platform: "browser-mock" }),
        appliedState: JSON.stringify(config),
        isActive: true,
        createdAt: db.recoveries[displayId]?.createdAt ?? now(),
        updatedAt: now(),
      };
      save();
      return undefined as T;
    }

    case "apply_display_brightness": {
      const config = clampConfig(arg<ColorConfig>("config"));
      const display = MOCK_DISPLAYS.find(
        (item) => item.platformId === arg<string>("platformId"),
      );
      if (!display) {
        fail("DEVICE_NOT_FOUND", "The selected display is not connected.");
      }
      // Transient only: touch neither saved settings nor recovery rows. No
      // `save()` here because transitions may update many times per second.
      db.applied[display.id] = config;
      return undefined as T;
    }

    case "reset_display": {
      const displayId = arg<string>("displayId");
      delete db.displaySettings[displayId];
      delete db.applied[displayId];
      delete db.recoveries[displayId];
      save();
      return undefined as T;
    }

    case "restore_all_displays":
      db.applied = {};
      db.recoveries = {};
      save();
      return undefined as T;

    case "reset_all_displays":
      db.applied = {};
      db.recoveries = {};
      db.displaySettings = {};
      save();
      return undefined as T;

    case "get_display_settings":
      return Object.values(db.displaySettings) as T;

    case "get_recovery_states":
      return Object.values(db.recoveries).filter((r) => r.isActive) as T;

    case "list_presets":
      return db.presets as T;

    case "create_preset": {
      const name = String(args.name ?? "").trim();
      if (!name) fail("INVALID_PARAMETER", "Preset name cannot be empty.");
      const preset: Preset = {
        id: `mock-preset-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        name,
        description: String(args.description ?? ""),
        icon: String(args.icon ?? "sparkles") || "sparkles",
        config: clampConfig(arg<ColorConfig>("config")),
        isSystem: false,
        createdAt: now(),
        updatedAt: now(),
      };
      db.presets.push(preset);
      save();
      return preset as T;
    }

    case "update_preset": {
      const preset = findPreset(arg<string>("id"));
      if (preset.isSystem) {
        fail("UNSUPPORTED", "System presets cannot be edited directly. Duplicate it first.");
      }
      preset.name = String(args.name ?? preset.name).trim();
      preset.description = String(args.description ?? preset.description);
      preset.icon = String(args.icon ?? preset.icon);
      preset.config = clampConfig(arg<ColorConfig>("config"));
      preset.updatedAt = now();
      save();
      return preset as T;
    }

    case "delete_preset": {
      const preset = findPreset(arg<string>("id"));
      if (preset.isSystem) fail("UNSUPPORTED", "System presets cannot be deleted.");
      db.presets = db.presets.filter((p) => p.id !== preset.id);
      db.schedules = db.schedules.map((s) =>
        s.presetId === preset.id ? { ...s, presetId: null } : s,
      );
      save();
      return undefined as T;
    }

    case "duplicate_preset": {
      const source = findPreset(arg<string>("id"));
      const name = args.name ? String(args.name) : `${source.name} Copy`;
      const preset: Preset = {
        ...source,
        id: `mock-preset-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        name,
        config: { ...source.config },
        isSystem: false,
        createdAt: now(),
        updatedAt: now(),
      };
      db.presets.push(preset);
      save();
      return preset as T;
    }

    case "list_schedules":
      return db.schedules as T;

    case "create_schedule": {
      const schedule: Schedule = {
        id: `mock-schedule-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        name: String(args.name ?? "").trim(),
        presetId: (args.presetId as string | null) ?? null,
        startTime: String(args.startTime ?? "09:00"),
        endTime: String(args.endTime ?? "18:00"),
        weekdays: (args.weekdays as number[]) ?? [1, 2, 3, 4, 5],
        enabled: Boolean(args.enabled ?? true),
        createdAt: now(),
      };
      if (!schedule.name) fail("INVALID_PARAMETER", "Schedule name cannot be empty.");
      db.schedules.push(schedule);
      save();
      return schedule as T;
    }

    case "update_schedule": {
      const index = db.schedules.findIndex((s) => s.id === arg<string>("id"));
      if (index < 0) fail("NOT_FOUND", "Schedule was not found.");
      const updated: Schedule = {
        ...db.schedules[index],
        name: String(args.name ?? db.schedules[index].name),
        presetId: (args.presetId as string | null) ?? null,
        startTime: String(args.startTime ?? db.schedules[index].startTime),
        endTime: String(args.endTime ?? db.schedules[index].endTime),
        weekdays: (args.weekdays as number[]) ?? db.schedules[index].weekdays,
        enabled: Boolean(args.enabled ?? db.schedules[index].enabled),
      };
      db.schedules[index] = updated;
      save();
      return updated as T;
    }

    case "delete_schedule":
      db.schedules = db.schedules.filter((s) => s.id !== arg<string>("id"));
      save();
      return undefined as T;

    case "get_settings":
      return { ...db.settings } as T;

    case "set_setting":
      db.settings[String(args.key)] = String(args.value);
      save();
      return undefined as T;

    case "update_tray_status":
    case "refresh_tray":
      return undefined as T;

    case "open_update_page":
      if (typeof window !== "undefined") {
        window.open("https://apps.apple.com/", "_blank", "noopener");
      }
      return undefined as T;

    case "get_app_info":
      return {
        name: "SunScreen",
        version: "1.1.0",
        bundleId: "com.sunscreen.app",
        platform: "browser-preview",
        arch: "unknown",
        databasePath: `localStorage://${STORAGE_KEY}`,
        localOnly: true,
        supportsLocation: false,
        supportsScreenSampling: true,
      } as T;

    case "log_usage": {
      const log: UsageLog = {
        id: `mock-usage-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        mode: String(args.mode ?? "custom"),
        startedAt: String(args.startedAt ?? now()),
        endedAt: String(args.endedAt ?? now()),
        duration: Number(args.duration ?? 0),
      };
      if (log.duration > 0) db.usage.push(log);
      save();
      return log as T;
    }

    case "list_usage_logs":
      return db.usage
        .slice()
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, Number(args.limit ?? 1000)) as T;

    case "clear_usage_logs":
      db.usage = [];
      save();
      return undefined as T;

    case "get_system_location":
      fail(
        "UNSUPPORTED",
        "System location is only available in the packaged macOS app.",
      );

    case "open_location_settings":
      return undefined as T;

    case "register_shortcuts": {
      const shortcuts = (args.shortcuts as ShortcutDef[]) ?? [];
      const isMac =
        typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");
      const seen = new Map<string, string>();
      const results: ShortcutResult[] = [];
      for (const shortcut of shortcuts) {
        if (!shortcut.enabled || !shortcut.accelerator) {
          results.push({
            action: shortcut.action,
            accelerator: shortcut.accelerator,
            success: true,
            error: null,
          });
          continue;
        }
        const normalized = normalizeAccelerator(shortcut.accelerator, isMac);
        const existing = seen.get(normalized);
        if (existing) {
          results.push({
            action: shortcut.action,
            accelerator: shortcut.accelerator,
            success: false,
            error: `Conflicts with another action (${existing}).`,
          });
          continue;
        }
        seen.set(normalized, shortcut.action);
        results.push({
          action: shortcut.action,
          accelerator: shortcut.accelerator,
          success: true,
          error: null,
        });
      }
      return results as T;
    }

    case "export_backup":
    case "import_backup":
      fail(
        "UNSUPPORTED",
        "Backup files are available in the desktop app. Browser preview uses local storage only.",
      );

    case "reset_all_data":
      memo = seeded();
      save();
      return undefined as T;

    default:
      fail("UNSUPPORTED", `Unknown command: ${command}`);
  }
}

