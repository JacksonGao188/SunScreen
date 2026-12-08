use tauri::State;

use crate::error::AppResult;
use crate::models::UsageLog;
use crate::state::AppState;

#[tauri::command]
pub fn log_usage(
    state: State<'_, AppState>,
    mode: String,
    started_at: String,
    ended_at: String,
    duration: i64,
) -> AppResult<UsageLog> {
    state.db.log_usage(&mode, &started_at, &ended_at, duration)
}

#[tauri::command]
pub fn list_usage_logs(state: State<'_, AppState>, limit: u32) -> AppResult<Vec<UsageLog>> {
    state.db.list_usage_logs(limit)
}

#[tauri::command]
pub fn clear_usage_logs(state: State<'_, AppState>) -> AppResult<()> {
    state.db.clear_usage_logs()
}
