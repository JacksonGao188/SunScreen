use tauri::State;

use crate::error::AppResult;
use crate::models::Schedule;
use crate::state::AppState;

#[tauri::command]
pub fn list_schedules(state: State<'_, AppState>) -> AppResult<Vec<Schedule>> {
    state.db.list_schedules()
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn create_schedule(
    state: State<'_, AppState>,
    name: String,
    preset_id: Option<String>,
    start_time: String,
    end_time: String,
    weekdays: Vec<u8>,
    enabled: bool,
) -> AppResult<Schedule> {
    state.db.create_schedule(
        &name,
        preset_id.as_deref(),
        &start_time,
        &end_time,
        &weekdays,
        enabled,
    )
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn update_schedule(
    state: State<'_, AppState>,
    id: String,
    name: String,
    preset_id: Option<String>,
    start_time: String,
    end_time: String,
    weekdays: Vec<u8>,
    enabled: bool,
) -> AppResult<Schedule> {
    state.db.update_schedule(
        &id,
        &name,
        preset_id.as_deref(),
        &start_time,
        &end_time,
        &weekdays,
        enabled,
    )
}

#[tauri::command]
pub fn delete_schedule(state: State<'_, AppState>, id: String) -> AppResult<()> {
    state.db.delete_schedule(&id)
}
