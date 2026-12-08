use serde::Serialize;
use tauri::AppHandle;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemLocation {
    pub latitude: f64,
    pub longitude: f64,
    pub accuracy: f64,
}

/// One-shot location lookup. The UI must only call this after an explicit
/// user action; macOS then shows its own Location Services permission prompt.
///
/// This is `async` on purpose: a synchronous command would run on the main
/// thread, while CoreLocation's request must also run there (it needs that
/// thread's run loop). The blocking wait for the result therefore has to happen
/// on a worker thread, or the request can never be dispatched and every call
/// ends in a timeout.
#[tauri::command]
pub async fn get_system_location(app: AppHandle) -> AppResult<SystemLocation> {
    #[cfg(target_os = "macos")]
    {
        let location = tauri::async_runtime::spawn_blocking(move || {
            crate::platform::location::get_location(&app)
        })
        .await
        .map_err(|err| AppError::system(format!("Location request task failed: {err}")))??;

        Ok(SystemLocation {
            latitude: location.latitude,
            longitude: location.longitude,
            accuracy: location.accuracy,
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Err(AppError::unsupported(
            "System location is not supported on this platform yet. Enter coordinates manually.",
        ))
    }
}

/// Opens System Settings → Privacy & Security → Location Services.
///
/// macOS only shows its permission prompt once. If the user denies it, the app
/// cannot ask again, so the UI offers this shortcut to the exact pane instead of
/// telling the user to find it themselves.
#[tauri::command]
pub fn open_location_settings() -> AppResult<()> {
    #[cfg(target_os = "macos")]
    {
        crate::platform::macos::open_url(
            "x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices",
        )
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err(AppError::unsupported(
            "Location settings are only available on macOS.",
        ))
    }
}
