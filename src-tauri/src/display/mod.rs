//! Platform-neutral display control contract.
//!
//! Every platform adapter implements the same trait, so the command layer and
//! the UI never touch OS APIs directly.

use crate::error::{AppError, AppResult};
use crate::models::{ColorConfig, DisplayCapabilities, DisplayInfo, ScreenSample};

pub trait DisplayAdapter: Send + Sync {
    /// Stable platform identifier, e.g. `macos`, `windows`, `ipados`.
    fn platform(&self) -> &'static str;

    /// Enumerate currently connected displays.
    fn get_displays(&self) -> AppResult<Vec<DisplayInfo>>;

    /// Capabilities shared by displays of this platform.
    #[allow(dead_code)]
    fn capabilities(&self) -> DisplayCapabilities;

    /// Apply a color configuration to one display.
    fn apply(&self, platform_id: &str, config: &ColorConfig) -> AppResult<()>;

    /// Restore the display's captured original state.
    fn restore(&self, platform_id: &str) -> AppResult<()>;

    /// Restore every display this adapter has touched.
    fn restore_all(&self) -> AppResult<()>;

    /// Last-resort cleanup after an unclean shutdown, when in-memory originals
    /// are gone. Implementations should only be called when the database
    /// reports unfinished recovery records.
    fn emergency_restore(&self) -> AppResult<()> {
        self.restore_all()
    }

    /// Optional: listen for hot-plug / resolution changes and emit events.
    fn install_watcher(&self, _app: &tauri::AppHandle) {}

    /// True when this platform can sample screen luminance at all.
    fn screen_capture_supported(&self) -> bool {
        false
    }

    /// Whether the OS already lets this process read screen content.
    fn has_screen_capture_permission(&self) -> bool {
        false
    }

    /// Ask the OS for screen capture access. May show a system prompt.
    fn request_screen_capture_permission(&self) -> AppResult<bool> {
        Err(AppError::unsupported(
            "Screen capture permission is not available on this platform.",
        ))
    }

    /// Sample a downscaled capture of `platform_id` and return aggregate
    /// light/dark ratios. Implementations must never persist pixel data.
    fn sample_screen(&self, _platform_id: &str) -> AppResult<ScreenSample> {
        Err(AppError::unsupported(
            "Screen brightness analysis is not supported on this platform.",
        ))
    }
}
