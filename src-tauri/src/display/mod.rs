//! Platform-neutral display control contract.
//!
//! Every platform adapter implements the same trait, so the command layer and
//! the UI never touch OS APIs directly.

use crate::error::AppResult;
use crate::models::{ColorConfig, DisplayCapabilities, DisplayInfo};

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
}
