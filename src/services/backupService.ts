import type { ImportSummary, Preset, Schedule, DisplaySettings } from "@/types";
import { call, isTauri } from "./backend";

export interface BackupResult {
  path: string;
}

function stamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

export const backupService = {
  async exportBackup(): Promise<BackupResult | null> {
    if (isTauri()) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const path = await save({
        title: "SunScreen Backup",
        defaultPath: `sunscreen-backup-${stamp()}.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return null;
      await call("export_backup", { path });
      return { path };
    }

    // Browser preview: assemble a compatible bundle and download it.
    const [settings, presets, schedules, displaySettings] = await Promise.all([
      call<Record<string, string>>("get_settings"),
      call<Preset[]>("list_presets"),
      call<Schedule[]>("list_schedules"),
      call<DisplaySettings[]>("get_display_settings"),
    ]);
    const bundle = {
      format: "sunscreen-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: Object.entries(settings),
      presets,
      schedules,
      displaySettings,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `sunscreen-backup-${stamp()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    return { path: anchor.download };
  },

  async importBackup(): Promise<ImportSummary | null> {
    if (!isTauri()) {
      throw {
        code: "UNSUPPORTED",
        message: "Restoring a backup file is available in the desktop app.",
      };
    }
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      title: "SunScreen Backup",
      multiple: false,
      directory: false,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!path) return null;
    return call<ImportSummary>("import_backup", { path });
  },

  resetAllData(): Promise<void> {
    return call("reset_all_data");
  },
};
