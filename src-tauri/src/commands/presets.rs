use tauri::State;

use crate::error::AppResult;
use crate::models::{ColorConfig, Preset};
use crate::state::AppState;

#[tauri::command]
pub fn list_presets(state: State<'_, AppState>) -> AppResult<Vec<Preset>> {
    state.db.list_presets()
}

#[tauri::command]
pub fn create_preset(
    state: State<'_, AppState>,
    name: String,
    description: String,
    icon: String,
    config: ColorConfig,
) -> AppResult<Preset> {
    state.db.create_preset(&name, &description, &icon, &config)
}

#[tauri::command]
pub fn update_preset(
    state: State<'_, AppState>,
    id: String,
    name: String,
    description: String,
    icon: String,
    config: ColorConfig,
) -> AppResult<Preset> {
    state
        .db
        .update_preset(&id, &name, &description, &icon, &config)
}

#[tauri::command]
pub fn delete_preset(state: State<'_, AppState>, id: String) -> AppResult<()> {
    state.db.delete_preset(&id)
}

#[tauri::command]
pub fn duplicate_preset(
    state: State<'_, AppState>,
    id: String,
    name: Option<String>,
) -> AppResult<Preset> {
    state.db.duplicate_preset(&id, name.as_deref())
}
