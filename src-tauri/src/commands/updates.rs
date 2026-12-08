//! Update-related commands.

use crate::error::AppResult;
#[cfg(not(target_os = "macos"))]
use crate::error::AppError;

/// Opens the Mac App Store's Updates tab so the user can install the latest
/// version. Mac App Store apps are not allowed to download and install their
/// own updates, so the store performs the actual work.
#[tauri::command]
pub fn open_update_page() -> AppResult<()> {
    #[cfg(target_os = "macos")]
    {
        crate::platform::macos::open_url("macappstore://showUpdatesPage")
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err(AppError::unsupported(
            "App Store updates are only available on macOS.",
        ))
    }
}
