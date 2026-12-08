use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::Serialize;

use crate::error::{AppError, AppResult};
use crate::models::{BackupBundle, ColorConfig};

use super::Database;

const BACKUP_FORMAT: &str = "sunscreen-backup";
const BACKUP_VERSION: u32 = 1;

const ALLOWED_SETTINGS: &[&str] = &[
    "theme",
    "language",
    "eye_care_enabled",
    "sync_displays",
    "active_display",
    "minimize_to_tray",
    "start_at_login",
    "auto_restore",
    "auto_enabled",
    "auto_sun_enabled",
    "auto_tasks_enabled",
    "auto_day_preset",
    "auto_night_preset",
    "location_lat",
    "location_lon",
    "location_label",
    "transition_minutes",
    "reminder_enabled",
    "reminder_work_minutes",
    "reminder_break_seconds",
    "reminder_notify",
    "reminder_sound",
    "reminder_fullscreen",
    "shortcuts",
    "usage_recording",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub presets_imported: u32,
    pub schedules_imported: u32,
    pub settings_imported: u32,
    pub display_settings_imported: u32,
}

impl Database {
    pub fn export_bundle(&self) -> AppResult<BackupBundle> {
        let mut settings: Vec<(String, String)> = self
            .get_settings()?
            .into_iter()
            .collect();
        settings.sort_by(|a, b| a.0.cmp(&b.0));
        Ok(BackupBundle {
            format: BACKUP_FORMAT.to_string(),
            version: BACKUP_VERSION,
            exported_at: Utc::now().to_rfc3339(),
            settings,
            presets: self.list_presets()?,
            schedules: self.list_schedules()?,
            display_settings: self.list_display_settings()?,
        })
    }

    pub fn export_to_path(&self, path: &Path) -> AppResult<()> {
        let bundle = self.export_bundle()?;
        let json = serde_json::to_string_pretty(&bundle)?;
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        std::fs::write(path, json)?;
        Ok(())
    }

    /// Creates at most one local backup per day under `<app data>/backups`,
    /// keeping the newest seven files. Never touches the network.
    pub fn auto_backup(&self, data_dir: &Path) -> AppResult<Option<PathBuf>> {
        let today = Utc::now().format("%Y-%m-%d").to_string();
        if let Some(last) = self.get_setting("last_auto_backup")? {
            if last == today {
                return Ok(None);
            }
        }

        let dir = data_dir.join("backups");
        std::fs::create_dir_all(&dir)?;
        let path = dir.join(format!(
            "sunscreen-auto-{}.json",
            Utc::now().format("%Y%m%d")
        ));
        let bundle = self.export_bundle()?;
        std::fs::write(&path, serde_json::to_string_pretty(&bundle)?)?;
        self.set_setting("last_auto_backup", &today)?;

        let mut files: Vec<PathBuf> = std::fs::read_dir(&dir)?
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .filter(|path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .map(|name| name.starts_with("sunscreen-") && name.ends_with(".json"))
                    .unwrap_or(false)
            })
            .collect();
        files.sort();
        while files.len() > 7 {
            let oldest = files.remove(0);
            let _ = std::fs::remove_file(oldest);
        }

        Ok(Some(path))
    }

    pub fn import_from_path(&self, path: &Path) -> AppResult<ImportSummary> {
        let metadata = std::fs::metadata(path)?;
        if metadata.len() > 20 * 1024 * 1024 {
            return Err(AppError::invalid("Backup file is too large (max 20 MB)."));
        }
        let raw = std::fs::read_to_string(path)?;
        let bundle: BackupBundle = serde_json::from_str(&raw)
            .map_err(|e| AppError::invalid(format!("This is not a valid SunScreen backup: {e}")))?;
        if bundle.format != BACKUP_FORMAT {
            return Err(AppError::invalid("Unsupported backup format."));
        }
        if bundle.version > BACKUP_VERSION {
            return Err(AppError::invalid(
                "This backup was created by a newer version of SunScreen.",
            ));
        }
        self.apply_bundle(bundle)
    }

    fn apply_bundle(&self, bundle: BackupBundle) -> AppResult<ImportSummary> {
        let conn = self.lock();
        let tx = conn.unchecked_transaction()?;
        let ts = Utc::now().to_rfc3339();
        let mut summary = ImportSummary {
            presets_imported: 0,
            schedules_imported: 0,
            settings_imported: 0,
            display_settings_imported: 0,
        };

        // Custom presets only; built-in presets always stay authoritative.
        tx.execute("DELETE FROM presets WHERE is_system = 0", [])?;
        for preset in &bundle.presets {
            // Never allow an import to replace built-in presets.
            if preset.is_system || preset.id.starts_with("sys-") {
                continue;
            }
            if preset.id.trim().is_empty() || preset.name.trim().is_empty() {
                continue;
            }
            if preset.name.chars().count() > 80
                || preset.description.chars().count() > 500
            {
                continue;
            }
            let config: ColorConfig = preset.config.clamped();
            let config_json = serde_json::to_string(&config)?;
            let icon = if preset.icon.trim().is_empty() {
                "sparkles"
            } else {
                preset.icon.as_str()
            };
            tx.execute(
                "INSERT OR REPLACE INTO presets
                    (id, name, description, icon, config_json, is_system, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
                params![
                    preset.id,
                    preset.name,
                    preset.description,
                    icon,
                    config_json,
                    preset.created_at,
                    ts
                ],
            )?;
            summary.presets_imported += 1;
        }

        tx.execute("DELETE FROM schedules", [])?;
        for schedule in &bundle.schedules {
            if schedule.name.trim().is_empty()
                || schedule.name.chars().count() > 80
                || !valid_time(&schedule.start_time)
                || !valid_time(&schedule.end_time)
            {
                continue;
            }
            // Drop references to presets that no longer exist instead of failing
            // the whole import on a foreign key error.
            let preset_exists = match &schedule.preset_id {
                Some(pid) => tx
                    .query_row("SELECT id FROM presets WHERE id = ?", params![pid], |r| {
                        r.get::<_, String>(0)
                    })
                    .optional()?
                    .is_some(),
                None => false,
            };
            let weekdays = schedule
                .weekdays
                .iter()
                .copied()
                .filter(|d| (1..=7).contains(d))
                .collect::<std::collections::BTreeSet<_>>()
                .into_iter()
                .map(|v| v.to_string())
                .collect::<Vec<_>>()
                .join(",");
            tx.execute(
                "INSERT OR REPLACE INTO schedules
                    (id, name, preset_id, start_time, end_time, weekdays, enabled, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                params![
                    schedule.id,
                    schedule.name,
                    if preset_exists {
                        schedule.preset_id.as_deref()
                    } else {
                        None
                    },
                    schedule.start_time,
                    schedule.end_time,
                    weekdays,
                    schedule.enabled as i32,
                    schedule.created_at
                ],
            )?;
            summary.schedules_imported += 1;
        }

        for setting in &bundle.settings {
            if !ALLOWED_SETTINGS.contains(&setting.0.as_str()) {
                continue;
            }
            if setting.1.len() > 100_000 {
                continue;
            }
            tx.execute(
                "INSERT INTO settings (id, setting_key, setting_value, updated_at)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(setting_key) DO UPDATE SET
                    setting_value = excluded.setting_value,
                    updated_at = excluded.updated_at",
                params![
                    uuid::Uuid::new_v4().to_string(),
                    setting.0,
                    setting.1,
                    ts
                ],
            )?;
            summary.settings_imported += 1;
        }

        for saved in &bundle.display_settings {
            let display_exists: Option<String> = tx
                .query_row(
                    "SELECT id FROM displays WHERE id = ?",
                    params![saved.display_id],
                    |r| r.get(0),
                )
                .optional()?;
            if display_exists.is_none() {
                continue;
            }
            let config = saved.config().clamped();
            tx.execute(
                "INSERT INTO display_settings
                    (id, display_id, brightness, color_temperature, red, green, blue, gamma, saturation, contrast, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(display_id) DO UPDATE SET
                    brightness = excluded.brightness,
                    color_temperature = excluded.color_temperature,
                    red = excluded.red,
                    green = excluded.green,
                    blue = excluded.blue,
                    gamma = excluded.gamma,
                    saturation = excluded.saturation,
                    contrast = excluded.contrast,
                    updated_at = excluded.updated_at",
                params![
                    uuid::Uuid::new_v4().to_string(),
                    saved.display_id,
                    config.brightness,
                    config.color_temperature,
                    config.red,
                    config.green,
                    config.blue,
                    config.gamma,
                    config.saturation,
                    config.contrast,
                    ts
                ],
            )?;
            summary.display_settings_imported += 1;
        }

        tx.commit()?;
        Ok(summary)
    }
}

fn valid_time(value: &str) -> bool {
    let mut parts = value.split(':');
    let (Some(hour), Some(minute), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    match (hour.parse::<u32>(), minute.parse::<u32>()) {
        (Ok(h), Ok(m)) => h < 24 && m < 60,
        _ => false,
    }
}
