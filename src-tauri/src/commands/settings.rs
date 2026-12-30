use std::collections::HashMap;

use tauri::{AppHandle, Manager, State};

use crate::error::{AppError, AppResult};
use crate::models::AppInfo;
use crate::state::AppState;

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<HashMap<String, String>> {
    state.db.get_settings()
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, key: String, value: String) -> AppResult<()> {
    let key = key.trim();
    if key.is_empty()
        || key.len() > 64
        || !key
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
    {
        return Err(AppError::invalid("Invalid setting key."));
    }
    if value.len() > 100_000 {
        return Err(AppError::invalid("Setting value is too large."));
    }
    if key == "start_at_login" {
        // Persisted here, applied through the autostart plugin by the UI.
        let normalized = if value == "true" { "true" } else { "false" };
        state.db.set_setting(key, normalized)?;
        return Ok(());
    }
    state.db.set_setting(key, &value)
}

#[tauri::command]
pub fn get_app_info(app: AppHandle, state: State<'_, AppState>) -> AppResult<AppInfo> {
    Ok(AppInfo {
        name: "SunScreen".to_string(),
        // Use the bundle version (tauri.conf.json -> version) so the value the
        // UI compares against the GitHub Release manifest matches the shipped bundle.
        version: app.package_info().version.to_string(),
        bundle_id: app.config().identifier.clone(),
        platform: state.adapter.platform().to_string(),
        arch: std::env::consts::ARCH.to_string(),
        database_path: state.db.path().to_string_lossy().to_string(),
        local_only: true,
        supports_location: {
            #[cfg(target_os = "macos")]
            {
                crate::platform::location::is_supported()
            }
            #[cfg(not(target_os = "macos"))]
            {
                false
            }
        },
        supports_screen_sampling: state.adapter.screen_capture_supported(),
    })
}


#[tauri::command]
pub fn update_tray_status(app: AppHandle, enabled: bool) -> AppResult<()> {
    let state = app.state::<AppState>();
    state
        .db
        .set_setting("eye_care_enabled", if enabled { "true" } else { "false" })?;
    crate::tray::refresh_tray(&app, &state.db).map_err(|err| {
        eprintln!("[sunscreen] failed to refresh tray menu: {err}");
        AppError::system(format!("Failed to update tray: {err}"))
    })?;
    Ok(())
}

/// Rebuilds the tray menu from persisted settings (smart brightness, active
/// preset highlight, preset list). Called after the UI changes any of them.
#[tauri::command]
pub fn refresh_tray(app: AppHandle) -> AppResult<()> {
    let state = app.state::<AppState>();
    crate::tray::refresh_tray(&app, &state.db).map_err(|err| {
        eprintln!("[sunscreen] failed to refresh tray menu: {err}");
        AppError::system(format!("Failed to refresh tray: {err}"))
    })
}

/// Rebuilds the native application menu and tray menu after a language change
/// (or when the preset list changes).
#[tauri::command]
pub fn refresh_menus(app: AppHandle, language: Option<String>) -> AppResult<()> {
    let state = app.state::<AppState>();
    let language = match language {
        Some(language) if !language.trim().is_empty() => language,
        _ => state
            .db
            .get_setting("language")?
            .unwrap_or_else(|| "zh-CN".to_string()),
    };
    let menu = crate::menu::build_app_menu(&app, &language).map_err(|err| {
        eprintln!("[sunscreen] failed to build app menu: {err}");
        AppError::system(format!("Failed to build app menu: {err}"))
    })?;
    app.set_menu(menu).map_err(|err| {
        eprintln!("[sunscreen] failed to set app menu: {err}");
        AppError::system(format!("Failed to set app menu: {err}"))
    })?;
    crate::tray::refresh_tray_for_language(&app, &state.db, &language).map_err(|err| {
        eprintln!("[sunscreen] failed to refresh tray menu: {err}");
        AppError::system(format!("Failed to refresh tray: {err}"))
    })?;
    Ok(())
}
