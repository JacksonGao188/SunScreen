use rusqlite::params;

use crate::error::AppResult;
use crate::models::UsageLog;

use super::Database;

impl Database {
    pub fn log_usage(
        &self,
        mode: &str,
        started_at: &str,
        ended_at: &str,
        duration: i64,
    ) -> AppResult<UsageLog> {
        let duration = duration.max(0);
        let id = uuid::Uuid::new_v4().to_string();
        let mode = if mode.trim().is_empty() {
            "custom"
        } else {
            mode.trim()
        };
        {
            let conn = self.lock();
            conn.execute(
                "INSERT INTO usage_logs (id, mode, started_at, ended_at, duration)
                 VALUES (?, ?, ?, ?, ?)",
                params![id, mode, started_at, ended_at, duration],
            )?;
        }
        Ok(UsageLog {
            id,
            mode: mode.to_string(),
            started_at: started_at.to_string(),
            ended_at: ended_at.to_string(),
            duration,
        })
    }

    pub fn list_usage_logs(&self, limit: u32) -> AppResult<Vec<UsageLog>> {
        let limit = limit.clamp(1, 5000);
        let conn = self.lock();
        let mut stmt = conn.prepare(
            "SELECT id, mode, started_at, ended_at, duration FROM usage_logs
             ORDER BY started_at DESC LIMIT ?",
        )?;
        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(UsageLog {
                    id: row.get(0)?,
                    mode: row.get(1)?,
                    started_at: row.get(2)?,
                    ended_at: row.get(3)?,
                    duration: row.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn clear_usage_logs(&self) -> AppResult<()> {
        let conn = self.lock();
        conn.execute("DELETE FROM usage_logs", [])?;
        Ok(())
    }
}
