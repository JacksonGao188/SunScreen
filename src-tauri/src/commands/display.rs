use chrono::Utc;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::{
    ColorConfig, DisplayCapabilities, DisplayInfo, DisplaySettings, RecoveryState,
};
use crate::state::AppState;

#[tauri::command]
pub fn get_displays(state: State<'_, AppState>) -> AppResult<Vec<DisplayInfo>> {
    let displays = state.adapter.get_displays()?;
    for display in &displays {
        state.db.upsert_display(display)?;
    }
    Ok(displays)
}

#[tauri::command]
pub fn get_display_capabilities(
    state: State<'_, AppState>,
    display_id: String,
) -> AppResult<DisplayCapabilities> {
    let displays = state.adapter.get_displays()?;
    displays
        .into_iter()
        .find(|d| d.id == display_id)
        .map(|d| d.capabilities)
        .ok_or_else(|| AppError::device_not_found("The selected display is not connected."))
}

#[tauri::command]
pub fn apply_display_state(
    state: State<'_, AppState>,
    display_id: String,
    platform_id: String,
    config: ColorConfig,
    enabled: bool,
) -> AppResult<()> {
    let config = config.clamped();
    if enabled {
        state.adapter.apply(&platform_id, &config)?;
        state.db.save_display_settings(&display_id, &config)?;
        let original_state = serde_json::json!({
            "platform": state.adapter.platform(),
            "captured": true,
            "note": "Original display transfer tables are held in memory and restored on exit.",
            "capturedAt": Utc::now().to_rfc3339(),
        })
        .to_string();
        let applied_state = serde_json::to_string(&config)?;
        state
            .db
            .upsert_recovery(&display_id, &original_state, &applied_state)?;
    } else {
        state.adapter.restore(&platform_id)?;
        state.db.mark_recovery_restored(&display_id)?;
    }
    Ok(())
}

/// Applies a temporary preview without overwriting the saved display settings.
/// Recovery metadata is still recorded so a crash during preview is safe.
#[tauri::command]
pub fn preview_display_state(
    state: State<'_, AppState>,
    display_id: String,
    platform_id: String,
    config: ColorConfig,
) -> AppResult<()> {
    let config = config.clamped();
    state.adapter.apply(&platform_id, &config)?;
    let original_state = serde_json::json!({
        "platform": state.adapter.platform(),
        "captured": true,
        "note": "Temporary preset preview; captured for crash-safe restore.",
        "capturedAt": Utc::now().to_rfc3339(),
    })
    .to_string();
    let applied_state = serde_json::to_string(&config)?;
    state
        .db
        .upsert_recovery(&display_id, &original_state, &applied_state)?;
    Ok(())
}

#[tauri::command]
pub fn reset_display(
    state: State<'_, AppState>,
    display_id: String,
    platform_id: String,
) -> AppResult<()> {
    state.adapter.restore(&platform_id)?;
    state.db.reset_display_settings(&display_id)?;
    state.db.mark_recovery_restored(&display_id)?;
    Ok(())
}

#[tauri::command]
pub fn restore_all_displays(state: State<'_, AppState>) -> AppResult<()> {
    state.adapter.restore_all()?;
    state.db.mark_all_recoveries_restored()?;
    Ok(())
}

/// Restore every display and delete all saved per-display preferences.
#[tauri::command]
pub fn reset_all_displays(state: State<'_, AppState>) -> AppResult<()> {
    state.adapter.restore_all()?;
    state.db.clear_display_settings()?;
    state.db.mark_all_recoveries_restored()?;
    Ok(())
}

#[tauri::command]
pub fn get_display_settings(state: State<'_, AppState>) -> AppResult<Vec<DisplaySettings>> {
    state.db.list_display_settings()
}

#[tauri::command]
pub fn get_recovery_states(state: State<'_, AppState>) -> AppResult<Vec<RecoveryState>> {
    state.db.list_active_recoveries()
}
