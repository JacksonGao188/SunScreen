//! Update-related commands.
//!
//! Releases are published on GitHub. Each release ships a `latest.json`
//! manifest and signed updater artifacts; the Tauri updater plugin compares
//! the manifest version with the running app, verifies the signature of the
//! download and installs it in place.

use serde::Serialize;
use tauri::AppHandle;

use crate::error::{AppError, AppResult};
#[cfg(desktop)]
use tauri_plugin_updater::UpdaterExt;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub version: String,
    pub notes: Option<String>,
}

#[cfg(desktop)]
fn updater_error(err: tauri_plugin_updater::Error) -> AppError {
    AppError::system(format!("Update failed: {err}"))
}

/// Returns the available update, or `None` when the app is up to date (or the
/// latest release is not newer than the running version).
#[tauri::command]
pub async fn check_update(app: AppHandle) -> AppResult<Option<UpdateInfo>> {
    #[cfg(desktop)]
    {
        let updater = app.updater().map_err(updater_error)?;
        let update = updater.check().await.map_err(updater_error)?;
        Ok(update.map(|update| UpdateInfo {
            current_version: update.current_version,
            version: update.version,
            notes: update.body,
        }))
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Err(AppError::unsupported(
            "In-app updates are not supported on this platform.",
        ))
    }
}

/// Downloads the available update, verifies its signature and installs it.
///
/// On Windows the installer is launched and exits the current process; on
/// macOS the app bundle is replaced and the app restarts. Display color tables
/// are restored before the installer takes over so a crash during the swap can
/// never leave the screen tinted.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> AppResult<()> {
    #[cfg(desktop)]
    {
        let updater = app.updater().map_err(updater_error)?;
        let Some(update) = updater.check().await.map_err(updater_error)? else {
            return Ok(());
        };
        let bytes = update
            .download(|_, _| {}, || {})
            .await
            .map_err(updater_error)?;
        crate::restore_displays(&app);
        update.install(&bytes).map_err(updater_error)?;
        // Windows exits inside `install`; macOS keeps running the old bundle
        // until restarted.
        app.restart()
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Err(AppError::unsupported(
            "In-app updates are not supported on this platform.",
        ))
    }
}
