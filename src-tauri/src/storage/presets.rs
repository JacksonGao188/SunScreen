use chrono::Utc;
use rusqlite::{params, Row};

use crate::error::{AppError, AppResult};
use crate::models::{ColorConfig, Preset};

use super::Database;

fn now() -> String {
    Utc::now().to_rfc3339()
}

fn row_to_preset(row: &Row<'_>) -> rusqlite::Result<Preset> {
    let config_json: String = row.get(4)?;
    let config: ColorConfig = serde_json::from_str(&config_json).unwrap_or_default();
    Ok(Preset {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        icon: row.get(3)?,
        config: config.clamped(),
        is_system: row.get::<_, i32>(5)? != 0,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

const PRESET_ORDER: &str = "
    ORDER BY is_system DESC,
    CASE id
        WHEN 'sys-day' THEN 0
        WHEN 'sys-warm' THEN 1
        WHEN 'sys-night' THEN 2
        WHEN 'sys-reading' THEN 3
        WHEN 'sys-coding' THEN 4
        WHEN 'sys-design' THEN 5
        WHEN 'sys-movie' THEN 6
        WHEN 'sys-sleep' THEN 7
        ELSE 100
    END,
    created_at ASC";

fn validate(name: &str, description: &str) -> AppResult<()> {
    let name = name.trim();
    if name.is_empty() {
        return Err(AppError::invalid("Preset name cannot be empty."));
    }
    if name.chars().count() > 80 {
        return Err(AppError::invalid("Preset name is too long (max 80 characters)."));
    }
    if description.chars().count() > 500 {
        return Err(AppError::invalid(
            "Preset description is too long (max 500 characters).",
        ));
    }
    Ok(())
}

impl Database {
    pub fn list_presets(&self) -> AppResult<Vec<Preset>> {
        let conn = self.lock();
        let sql = format!(
            "SELECT id, name, description, icon, config_json, is_system, created_at, updated_at FROM presets {PRESET_ORDER}"
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt
            .query_map([], row_to_preset)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_preset(&self, id: &str) -> AppResult<Preset> {
        let conn = self.lock();
        let preset = conn
            .query_row(
                "SELECT id, name, description, icon, config_json, is_system, created_at, updated_at
                 FROM presets WHERE id = ?",
                params![id],
                row_to_preset,
            )
            .map_err(|_| AppError::not_found(format!("Preset {id} was not found.")))?;
        Ok(preset)
    }

    pub fn create_preset(
        &self,
        name: &str,
        description: &str,
        icon: &str,
        config: &ColorConfig,
    ) -> AppResult<Preset> {
        validate(name, description)?;
        let id = uuid::Uuid::new_v4().to_string();
        let ts = now();
        let config_json = serde_json::to_string(&config.clamped())?;
        let icon = if icon.trim().is_empty() {
            "sparkles"
        } else {
            icon.trim()
        };
        {
            let conn = self.lock();
            conn.execute(
                "INSERT INTO presets (id, name, description, icon, config_json, is_system, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
                params![id, name.trim(), description.trim(), icon, config_json, ts, ts],
            )?;
        }
        self.get_preset(&id)
    }

    pub fn update_preset(
        &self,
        id: &str,
        name: &str,
        description: &str,
        icon: &str,
        config: &ColorConfig,
    ) -> AppResult<Preset> {
        validate(name, description)?;
        let existing = self.get_preset(id)?;
        if existing.is_system {
            return Err(AppError::unsupported(
                "System presets cannot be edited directly. Duplicate it first.",
            ));
        }
        let ts = now();
        let config_json = serde_json::to_string(&config.clamped())?;
        let icon = if icon.trim().is_empty() {
            "sparkles"
        } else {
            icon.trim()
        };
        {
            let conn = self.lock();
            conn.execute(
                "UPDATE presets SET name = ?, description = ?, icon = ?, config_json = ?, updated_at = ?
                 WHERE id = ? AND is_system = 0",
                params![name.trim(), description.trim(), icon, config_json, ts, id],
            )?;
        }
        self.get_preset(id)
    }

    pub fn delete_preset(&self, id: &str) -> AppResult<()> {
        let existing = self.get_preset(id)?;
        if existing.is_system {
            return Err(AppError::unsupported(
                "System presets cannot be deleted.",
            ));
        }
        let conn = self.lock();
        conn.execute("DELETE FROM presets WHERE id = ? AND is_system = 0", params![id])?;
        Ok(())
    }

    pub fn duplicate_preset(&self, id: &str, name: Option<&str>) -> AppResult<Preset> {
        let source = self.get_preset(id)?;
        let fallback = format!("{} Copy", source.name);
        let new_name = name
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .unwrap_or(&fallback);
        let new_id = uuid::Uuid::new_v4().to_string();
        let ts = now();
        let config_json = serde_json::to_string(&source.config.clamped())?;
        {
            let conn = self.lock();
            conn.execute(
                "INSERT INTO presets (id, name, description, icon, config_json, is_system, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
                params![
                    new_id,
                    new_name,
                    source.description,
                    source.icon,
                    config_json,
                    ts,
                    ts
                ],
            )?;
        }
        self.get_preset(&new_id)
    }
}
