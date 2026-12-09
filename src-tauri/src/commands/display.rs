use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;

use chrono::Utc;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::{
    ColorConfig, DisplayCapabilities, DisplayInfo, DisplaySettings, RecoveryState, ScreenSample,
};
use crate::state::AppState;

/// Appends smart-brightness diagnostics to the app data directory. The file
/// stays local and is only used to explain sampling failures to the user.
fn log_smart_brightness(db_path: &Path, message: &str) {
    let dir = db_path.parent().unwrap_or_else(|| Path::new("."));
    let path = dir.join("smart-brightness.log");
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{} {}", Utc::now().to_rfc3339(), message);
    }
}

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

/// True while the OS lets this process read screen content.
#[tauri::command]
pub fn check_screen_capture_permission(state: State<'_, AppState>) -> bool {
    state.adapter.has_screen_capture_permission()
}

/// Asks the OS for screen capture permission. May display a system prompt.
#[tauri::command]
pub fn request_screen_capture_permission(state: State<'_, AppState>) -> AppResult<bool> {
    state.adapter.request_screen_capture_permission()
}

/// Opens the macOS Screen Recording privacy pane.
#[tauri::command]
pub fn open_screen_capture_settings() -> AppResult<()> {
    #[cfg(target_os = "macos")]
    {
        crate::platform::macos::open_url(
            "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
        )
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err(AppError::unsupported(
            "Screen capture settings are not available on this platform.",
        ))
    }
}

/// Samples aggregate light/dark ratios for one display.
///
/// Runs off the main thread because ScreenCaptureKit completion handlers are
/// asynchronous, and the main thread must stay responsive.
#[tauri::command(async)]
pub fn sample_screen(
    state: State<'_, AppState>,
    platform_id: String,
) -> AppResult<ScreenSample> {
    match state.adapter.sample_screen(&platform_id) {
        Ok(sample) => Ok(sample),
        Err(err) => {
            log_smart_brightness(
                state.db.path(),
                &format!("sample error display={platform_id}: {err}"),
            );
            Err(err)
        }
    }
}

/// Applies a brightness override for smart brightness transitions.
///
/// Unlike `preview_display_state` this neither saves display settings nor
/// writes recovery rows: the transition may update several times per second,
/// and the active recovery record created when eye care was enabled is already
/// sufficient for crash-safe restore.
#[tauri::command]
pub fn apply_display_brightness(
    state: State<'_, AppState>,
    platform_id: String,
    config: ColorConfig,
) -> AppResult<()> {
    match state.adapter.apply(&platform_id, &config.clamped()) {
        Ok(()) => Ok(()),
        Err(err) => {
            log_smart_brightness(
                state.db.path(),
                &format!("apply error display={platform_id}: {err}"),
            );
            Err(err)
        }
    }
}
