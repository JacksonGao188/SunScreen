use std::path::PathBuf;

use tauri::State;

use crate::error::AppResult;
use crate::state::AppState;
use crate::storage::backup::ImportSummary;

#[tauri::command]
pub fn export_backup(state: State<'_, AppState>, path: String) -> AppResult<()> {
    state.db.export_to_path(&PathBuf::from(path))
}

#[tauri::command]
pub fn import_backup(state: State<'_, AppState>, path: String) -> AppResult<ImportSummary> {
    state.db.import_from_path(&PathBuf::from(path))
}

#[tauri::command]
pub fn reset_all_data(state: State<'_, AppState>) -> AppResult<()> {
    // Restore first so wiping the database never leaves the screen tinted.
    // If restoring fails we keep the data (and recovery records) for a retry.
    state.adapter.restore_all()?;
    state.db.wipe_user_data()?;
    state.db.clear_recoveries()?;
    Ok(())
}
