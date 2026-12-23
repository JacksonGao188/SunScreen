pub mod backup;
pub mod presets;
pub mod schedules;
pub mod usage;

#[cfg(test)]
mod tests;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppResult;
use crate::models::{ColorConfig, DisplayInfo, DisplaySettings, RecoveryState};

pub const DB_FILE_NAME: &str = "sunscreen.db";

pub const DEFAULT_SHORTCUTS_JSON: &str = r#"[{"action":"toggle_eye_care","accelerator":"CmdOrCtrl+Shift+E","enabled":true},{"action":"next_preset","accelerator":"CmdOrCtrl+Shift+P","enabled":true},{"action":"brightness_up","accelerator":"CmdOrCtrl+Shift+Equal","enabled":true},{"action":"brightness_down","accelerator":"CmdOrCtrl+Shift+Minus","enabled":true},{"action":"temperature_up","accelerator":"CmdOrCtrl+Shift+BracketRight","enabled":true},{"action":"temperature_down","accelerator":"CmdOrCtrl+Shift+BracketLeft","enabled":true},{"action":"reset_all_displays","accelerator":"CmdOrCtrl+Shift+R","enabled":true}]"#;

const SCHEMA_V1: &str = r#"
CREATE TABLE IF NOT EXISTS displays (
    id                TEXT PRIMARY KEY,
    platform_id       TEXT NOT NULL,
    name              TEXT NOT NULL,
    model             TEXT NOT NULL DEFAULT '',
    display_type      TEXT NOT NULL DEFAULT 'external',
    is_primary        INTEGER NOT NULL DEFAULT 0,
    capabilities_json TEXT NOT NULL DEFAULT '{}',
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS display_settings (
    id                TEXT PRIMARY KEY,
    display_id        TEXT NOT NULL UNIQUE REFERENCES displays(id) ON DELETE CASCADE,
    brightness        REAL NOT NULL DEFAULT 100,
    color_temperature INTEGER NOT NULL DEFAULT 6500,
    red               REAL NOT NULL DEFAULT 100,
    green             REAL NOT NULL DEFAULT 100,
    blue              REAL NOT NULL DEFAULT 100,
    gamma             REAL NOT NULL DEFAULT 2.2,
    saturation        REAL NOT NULL DEFAULT 100,
    contrast          REAL NOT NULL DEFAULT 1.0,
    updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_display_settings_display ON display_settings(display_id);

CREATE TABLE IF NOT EXISTS presets (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    icon        TEXT NOT NULL DEFAULT 'sun',
    config_json TEXT NOT NULL,
    is_system   INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_presets_system ON presets(is_system);

CREATE TABLE IF NOT EXISTS schedules (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    preset_id  TEXT REFERENCES presets(id) ON DELETE SET NULL,
    start_time TEXT NOT NULL,
    end_time   TEXT NOT NULL,
    weekdays   TEXT NOT NULL DEFAULT '1,2,3,4,5',
    enabled    INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_schedules_enabled ON schedules(enabled);

CREATE TABLE IF NOT EXISTS settings (
    id            TEXT PRIMARY KEY,
    setting_key   TEXT NOT NULL UNIQUE,
    setting_value TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_settings_key ON settings(setting_key);

CREATE TABLE IF NOT EXISTS usage_logs (
    id         TEXT PRIMARY KEY,
    mode       TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at   TEXT NOT NULL,
    duration   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_started ON usage_logs(started_at);

CREATE TABLE IF NOT EXISTS recovery_states (
    id             TEXT PRIMARY KEY,
    display_id     TEXT NOT NULL UNIQUE,
    original_state TEXT NOT NULL DEFAULT '{}',
    applied_state  TEXT NOT NULL DEFAULT '{}',
    is_active      INTEGER NOT NULL DEFAULT 1,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recovery_active ON recovery_states(is_active);
"#;

fn now() -> String {
    Utc::now().to_rfc3339()
}

pub struct Database {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    pub fn open(data_dir: &Path) -> AppResult<Self> {
        std::fs::create_dir_all(data_dir)?;
        let path = data_dir.join(DB_FILE_NAME);
        match Self::open_at(&path) {
            Ok(db) => Ok(db),
            Err(err) => {
                // Never destroy user data silently: move the unreadable
                // database aside and start fresh so the app remains usable.
                eprintln!(
                    "[sunscreen] database could not be opened ({err}); starting a new database"
                );
                let stamp = Utc::now().format("%Y%m%d%H%M%S");
                for suffix in ["", "-wal", "-shm"] {
                    let mut name = path.as_os_str().to_os_string();
                    name.push(suffix);
                    let source = PathBuf::from(name);
                    if source.exists() {
                        let backup = data_dir.join(format!(
                            "sunscreen.db.corrupt-{stamp}{suffix}"
                        ));
                        let _ = std::fs::rename(source, backup);
                    }
                }
                Self::open_at(&path)
            }
        }
    }

    fn open_at(path: &Path) -> AppResult<Self> {
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        let db = Self {
            conn: Mutex::new(conn),
            path: path.to_path_buf(),
        };
        db.migrate()?;
        db.seed()?;
        Ok(db)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn lock(&self) -> MutexGuard<'_, Connection> {
        self.conn
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn migrate(&self) -> AppResult<()> {
        let conn = self.lock();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version < 1 {
            conn.execute_batch(SCHEMA_V1)?;
            conn.execute_batch("PRAGMA user_version = 1;")?;
        }
        if version < 2 {
            // One-time repair: older builds let users enable a schedule while
            // the automation master switch stayed off, so the schedule showed
            // as enabled but never fired. An enabled schedule is an explicit
            // request for automation, so turn the master switch on.
            conn.execute(
                "UPDATE settings SET setting_value = 'true', updated_at = ?
                 WHERE setting_key = 'auto_enabled'
                   AND setting_value != 'true'
                   AND EXISTS (SELECT 1 FROM schedules WHERE enabled = 1)",
                params![now()],
            )?;
            conn.execute_batch("PRAGMA user_version = 2;")?;
        }
        Ok(())
    }

    fn seed(&self) -> AppResult<()> {
        let conn = self.lock();
        let tx = conn.unchecked_transaction()?;
        let ts = now();
        let defaults: &[(&str, &str)] = &[
            ("theme", "dark"),
            ("language", "zh-CN"),
            ("eye_care_enabled", "false"),
            ("sync_displays", "false"),
            ("active_display", ""),
            ("minimize_to_tray", "true"),
            ("start_at_login", "false"),
            ("auto_restore", "true"),
            ("auto_enabled", "false"),
            ("auto_sun_enabled", "false"),
            ("auto_tasks_enabled", "true"),
            ("auto_day_preset", "sys-day"),
            ("auto_night_preset", "sys-sleep"),
            ("location_lat", ""),
            ("location_lon", ""),
            ("location_label", ""),
            ("transition_minutes", "30"),
            ("reminder_enabled", "false"),
            ("reminder_work_minutes", "20"),
            ("reminder_break_seconds", "20"),
            ("reminder_notify", "true"),
            ("reminder_sound", "true"),
            ("reminder_fullscreen", "false"),
            ("shortcuts", DEFAULT_SHORTCUTS_JSON),
            ("usage_recording", "true"),
        ];
        for (key, value) in defaults {
            tx.execute(
                "INSERT INTO settings (id, setting_key, setting_value, updated_at)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(setting_key) DO NOTHING",
                params![uuid::Uuid::new_v4().to_string(), key, value, ts],
            )?;
        }

        let system_presets: &[(&str, &str, &str, &str, ColorConfig)] = &[
            (
                "sys-day",
                "Daylight",
                "Standard daylight color for everyday use.",
                "sun",
                ColorConfig {
                    brightness: 100.0,
                    color_temperature: 6500,
                    ..Default::default()
                },
            ),
            (
                "sys-warm",
                "Warm Light",
                "Softer warm tone that reduces cool blue light.",
                "sunset",
                ColorConfig {
                    brightness: 90.0,
                    color_temperature: 4000,
                    ..Default::default()
                },
            ),
            (
                "sys-night",
                "Night",
                "Gentle, dim display for evening work.",
                "moon",
                ColorConfig {
                    brightness: 70.0,
                    color_temperature: 3000,
                    ..Default::default()
                },
            ),
            (
                "sys-reading",
                "Reading",
                "Paper-like warmth with slightly reduced intensity.",
                "book-open",
                ColorConfig {
                    brightness: 85.0,
                    color_temperature: 4500,
                    saturation: 90.0,
                    ..Default::default()
                },
            ),
            (
                "sys-coding",
                "Coding",
                "Balanced tone for long development sessions.",
                "code",
                ColorConfig {
                    brightness: 95.0,
                    color_temperature: 5500,
                    ..Default::default()
                },
            ),
            (
                "sys-design",
                "Design",
                "Neutral color with filters minimized for accuracy.",
                "palette",
                ColorConfig::default(),
            ),
            (
                "sys-movie",
                "Movie",
                "Slightly richer contrast for video.",
                "clapperboard",
                ColorConfig {
                    brightness: 80.0,
                    color_temperature: 5500,
                    contrast: 1.1,
                    saturation: 110.0,
                    ..Default::default()
                },
            ),
            (
                "sys-sleep",
                "Before Sleep",
                "Very warm, low brightness for winding down.",
                "bed",
                ColorConfig {
                    brightness: 45.0,
                    color_temperature: 2500,
                    ..Default::default()
                },
            ),
        ];

        for (id, name, description, icon, config) in system_presets {
            let config_json = serde_json::to_string(config)?;
            tx.execute(
                "INSERT INTO presets (id, name, description, icon, config_json, is_system, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, 1, ?, ?)
                 ON CONFLICT(id) DO NOTHING",
                params![id, name, description, icon, config_json, ts, ts],
            )?;
        }

        tx.commit()?;
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Displays
    // ---------------------------------------------------------------------

    pub fn upsert_display(&self, display: &DisplayInfo) -> AppResult<()> {
        let conn = self.lock();
        let ts = now();
        let caps = serde_json::to_string(&display.capabilities)?;
        conn.execute(
            "INSERT INTO displays (id, platform_id, name, model, display_type, is_primary, capabilities_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
                platform_id = excluded.platform_id,
                name = excluded.name,
                model = excluded.model,
                display_type = excluded.display_type,
                is_primary = excluded.is_primary,
                capabilities_json = excluded.capabilities_json,
                updated_at = excluded.updated_at",
            params![
                display.id,
                display.platform_id,
                display.name,
                display.model,
                display.display_type,
                display.is_primary as i32,
                caps,
                ts,
                ts
            ],
        )?;
        Ok(())
    }


    pub fn save_display_settings(
        &self,
        display_id: &str,
        config: &ColorConfig,
    ) -> AppResult<()> {
        let c = config.clamped();
        let conn = self.lock();
        conn.execute(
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
                display_id,
                c.brightness,
                c.color_temperature,
                c.red,
                c.green,
                c.blue,
                c.gamma,
                c.saturation,
                c.contrast,
                now()
            ],
        )?;
        Ok(())
    }

    pub fn list_display_settings(&self) -> AppResult<Vec<DisplaySettings>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(
            "SELECT display_id, brightness, color_temperature, red, green, blue, gamma, saturation, contrast, updated_at
             FROM display_settings",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(DisplaySettings {
                    display_id: row.get(0)?,
                    brightness: row.get(1)?,
                    color_temperature: row.get(2)?,
                    red: row.get(3)?,
                    green: row.get(4)?,
                    blue: row.get(5)?,
                    gamma: row.get(6)?,
                    saturation: row.get(7)?,
                    contrast: row.get(8)?,
                    updated_at: row.get(9)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn clear_display_settings(&self) -> AppResult<()> {
        let conn = self.lock();
        conn.execute("DELETE FROM display_settings", [])?;
        Ok(())
    }

    pub fn reset_display_settings(&self, display_id: &str) -> AppResult<()> {
        let conn = self.lock();
        conn.execute(
            "DELETE FROM display_settings WHERE display_id = ?",
            params![display_id],
        )?;
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Settings
    // ---------------------------------------------------------------------

    pub fn get_settings(&self) -> AppResult<HashMap<String, String>> {
        let conn = self.lock();
        let mut stmt = conn.prepare("SELECT setting_key, setting_value FROM settings")?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<Result<HashMap<_, _>, _>>()?;
        Ok(rows)
    }

    pub fn get_setting(&self, key: &str) -> AppResult<Option<String>> {
        let conn = self.lock();
        let value = conn
            .query_row(
                "SELECT setting_value FROM settings WHERE setting_key = ?",
                params![key],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        Ok(value)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> AppResult<()> {
        let conn = self.lock();
        conn.execute(
            "INSERT INTO settings (id, setting_key, setting_value, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(setting_key) DO UPDATE SET
                setting_value = excluded.setting_value,
                updated_at = excluded.updated_at",
            params![uuid::Uuid::new_v4().to_string(), key, value, now()],
        )?;
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Recovery
    // ---------------------------------------------------------------------

    pub fn upsert_recovery(
        &self,
        display_id: &str,
        original_state: &str,
        applied_state: &str,
    ) -> AppResult<()> {
        let conn = self.lock();
        let ts = now();
        conn.execute(
            "INSERT INTO recovery_states (id, display_id, original_state, applied_state, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, 1, ?, ?)
             ON CONFLICT(display_id) DO UPDATE SET
                original_state = CASE WHEN recovery_states.is_active = 1
                    THEN recovery_states.original_state ELSE excluded.original_state END,
                applied_state = excluded.applied_state,
                is_active = 1,
                updated_at = excluded.updated_at",
            params![uuid::Uuid::new_v4().to_string(), display_id, original_state, applied_state, ts, ts],
        )?;
        Ok(())
    }

    /// Records that a display has been restored. The row is kept as an audit
    /// trail but is no longer active.
    pub fn mark_recovery_restored(&self, display_id: &str) -> AppResult<()> {
        let conn = self.lock();
        conn.execute(
            "UPDATE recovery_states SET is_active = 0, updated_at = ? WHERE display_id = ?",
            params![now(), display_id],
        )?;
        Ok(())
    }

    pub fn mark_all_recoveries_restored(&self) -> AppResult<()> {
        let conn = self.lock();
        conn.execute(
            "UPDATE recovery_states SET is_active = 0, updated_at = ? WHERE is_active = 1",
            params![now()],
        )?;
        Ok(())
    }

    pub fn list_active_recoveries(&self) -> AppResult<Vec<RecoveryState>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(
            "SELECT id, display_id, original_state, applied_state, is_active, created_at, updated_at
             FROM recovery_states WHERE is_active = 1",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(RecoveryState {
                    id: row.get(0)?,
                    display_id: row.get(1)?,
                    original_state: row.get(2)?,
                    applied_state: row.get(3)?,
                    is_active: row.get::<_, i32>(4)? != 0,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn clear_recoveries(&self) -> AppResult<()> {
        let conn = self.lock();
        conn.execute("DELETE FROM recovery_states", [])?;
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Maintenance
    // ---------------------------------------------------------------------

    pub fn wipe_user_data(&self) -> AppResult<()> {
        let conn = self.lock();
        let tx = conn.unchecked_transaction()?;
        tx.execute("DELETE FROM usage_logs", [])?;
        tx.execute("DELETE FROM schedules", [])?;
        tx.execute("DELETE FROM presets WHERE is_system = 0", [])?;
        tx.execute("DELETE FROM display_settings", [])?;
        tx.execute("DELETE FROM recovery_states", [])?;
        tx.execute(
            "UPDATE settings SET setting_value = CASE setting_key
                WHEN 'theme' THEN 'dark'
                WHEN 'language' THEN 'zh-CN'
                WHEN 'eye_care_enabled' THEN 'false'
                WHEN 'sync_displays' THEN 'false'
                WHEN 'active_display' THEN ''
                WHEN 'minimize_to_tray' THEN 'true'
                WHEN 'start_at_login' THEN 'false'
                WHEN 'auto_restore' THEN 'true'
                WHEN 'auto_enabled' THEN 'false'
                WHEN 'auto_sun_enabled' THEN 'false'
                WHEN 'auto_tasks_enabled' THEN 'true'
                WHEN 'auto_day_preset' THEN 'sys-day'
                WHEN 'auto_night_preset' THEN 'sys-sleep'
                WHEN 'location_lat' THEN ''
                WHEN 'location_lon' THEN ''
                WHEN 'location_label' THEN ''
                WHEN 'transition_minutes' THEN '30'
                WHEN 'reminder_enabled' THEN 'false'
                WHEN 'reminder_work_minutes' THEN '20'
                WHEN 'reminder_break_seconds' THEN '20'
                WHEN 'reminder_notify' THEN 'true'
                WHEN 'reminder_sound' THEN 'true'
                WHEN 'reminder_fullscreen' THEN 'false'
                WHEN 'shortcuts' THEN '[]'
                WHEN 'usage_recording' THEN 'true'
                ELSE setting_value END,
                updated_at = ?",
            params![now()],
        )?;
        tx.execute(
            "UPDATE settings SET setting_value = ? WHERE setting_key = 'shortcuts'",
            params![DEFAULT_SHORTCUTS_JSON],
        )?;
        tx.commit()?;
        Ok(())
    }
}
