use chrono::Utc;
use rusqlite::{params, OptionalExtension, Row};

use crate::error::{AppError, AppResult};
use crate::models::Schedule;

use super::Database;

fn now() -> String {
    Utc::now().to_rfc3339()
}

fn row_to_schedule(row: &Row<'_>) -> rusqlite::Result<Schedule> {
    let weekdays: String = row.get(5)?;
    Ok(Schedule {
        id: row.get(0)?,
        name: row.get(1)?,
        preset_id: row.get(2)?,
        start_time: row.get(3)?,
        end_time: row.get(4)?,
        weekdays: weekdays
            .split(',')
            .filter_map(|v| v.trim().parse::<u8>().ok())
            .filter(|v| (1..=7).contains(v))
            .collect(),
        enabled: row.get::<_, i32>(6)? != 0,
        created_at: row.get(7)?,
    })
}

fn validate_time(value: &str, field: &str) -> AppResult<()> {
    let parts: Vec<&str> = value.split(':').collect();
    if parts.len() != 2 {
        return Err(AppError::invalid(format!(
            "{field} must use the HH:MM format."
        )));
    }
    let hour: u32 = parts[0]
        .parse()
        .map_err(|_| AppError::invalid(format!("{field} has an invalid hour.")))?;
    let minute: u32 = parts[1]
        .parse()
        .map_err(|_| AppError::invalid(format!("{field} has an invalid minute.")))?;
    if hour > 23 || minute > 59 {
        return Err(AppError::invalid(format!("{field} is out of range.")));
    }
    Ok(())
}

fn validate(name: &str, start: &str, end: &str, weekdays: &[u8]) -> AppResult<()> {
    if name.trim().is_empty() {
        return Err(AppError::invalid("Schedule name cannot be empty."));
    }
    if name.chars().count() > 80 {
        return Err(AppError::invalid("Schedule name is too long (max 80 characters)."));
    }
    validate_time(start, "Start time")?;
    validate_time(end, "End time")?;
    if weekdays.is_empty() {
        return Err(AppError::invalid("Select at least one weekday."));
    }
    if weekdays.iter().any(|d| !(1..=7).contains(d)) {
        return Err(AppError::invalid("Weekdays must be between 1 and 7."));
    }
    Ok(())
}

fn weekdays_to_string(weekdays: &[u8]) -> String {
    weekdays
        .iter()
        .copied()
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .map(|v| v.to_string())
        .collect::<Vec<_>>()
        .join(",")
}

impl Database {
    pub fn list_schedules(&self) -> AppResult<Vec<Schedule>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(
            "SELECT id, name, preset_id, start_time, end_time, weekdays, enabled, created_at
             FROM schedules ORDER BY start_time ASC, created_at ASC",
        )?;
        let rows = stmt
            .query_map([], row_to_schedule)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_schedule(&self, id: &str) -> AppResult<Schedule> {
        let conn = self.lock();
        let schedule = conn
            .query_row(
                "SELECT id, name, preset_id, start_time, end_time, weekdays, enabled, created_at
                 FROM schedules WHERE id = ?",
                params![id],
                row_to_schedule,
            )
            .map_err(|_| AppError::not_found(format!("Schedule {id} was not found.")))?;
        Ok(schedule)
    }

    pub fn create_schedule(
        &self,
        name: &str,
        preset_id: Option<&str>,
        start_time: &str,
        end_time: &str,
        weekdays: &[u8],
        enabled: bool,
    ) -> AppResult<Schedule> {
        validate(name, start_time, end_time, weekdays)?;
        if let Some(pid) = preset_id {
            // Ensure the referenced preset exists for a clear error message.
            let conn = self.lock();
            let exists: Option<String> = conn
                .query_row("SELECT id FROM presets WHERE id = ?", params![pid], |r| {
                    r.get(0)
                })
                .optional()?;
            if exists.is_none() {
                return Err(AppError::invalid("The selected preset does not exist."));
            }
        }
        let id = uuid::Uuid::new_v4().to_string();
        let conn = self.lock();
        conn.execute(
            "INSERT INTO schedules (id, name, preset_id, start_time, end_time, weekdays, enabled, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            params![
                id,
                name.trim(),
                preset_id,
                start_time,
                end_time,
                weekdays_to_string(weekdays),
                enabled as i32,
                now()
            ],
        )?;
        drop(conn);
        self.get_schedule(&id)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn update_schedule(
        &self,
        id: &str,
        name: &str,
        preset_id: Option<&str>,
        start_time: &str,
        end_time: &str,
        weekdays: &[u8],
        enabled: bool,
    ) -> AppResult<Schedule> {
        validate(name, start_time, end_time, weekdays)?;
        self.get_schedule(id)?;
        {
            let conn = self.lock();
            conn.execute(
                "UPDATE schedules SET name = ?, preset_id = ?, start_time = ?, end_time = ?, weekdays = ?, enabled = ?
                 WHERE id = ?",
                params![
                    name.trim(),
                    preset_id,
                    start_time,
                    end_time,
                    weekdays_to_string(weekdays),
                    enabled as i32,
                    id
                ],
            )?;
        }
        self.get_schedule(id)
    }

    pub fn delete_schedule(&self, id: &str) -> AppResult<()> {
        let conn = self.lock();
        conn.execute("DELETE FROM schedules WHERE id = ?", params![id])?;
        Ok(())
    }
}
