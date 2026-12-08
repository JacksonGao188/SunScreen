//! iPadOS adapter.
//!
//! iPadOS does not allow third-party apps to apply system-wide color filters,
//! so SunScreen only offers in-app eye comfort. The frontend applies a CSS
//! filter to the app surface; this adapter reports honest capabilities and
//! performs no system-level changes.

use crate::color::ColorConfig;
use crate::display::DisplayAdapter;
use crate::error::AppResult;
use crate::models::{DisplayCapabilities, DisplayInfo, Resolution};

pub struct IpadDisplayAdapter {
    capabilities: DisplayCapabilities,
}

impl IpadDisplayAdapter {
    pub fn new() -> Self {
        Self {
            capabilities: DisplayCapabilities::app_only(),
        }
    }
}

impl DisplayAdapter for IpadDisplayAdapter {
    fn platform(&self) -> &'static str {
        "ipados"
    }

    fn get_displays(&self) -> AppResult<Vec<DisplayInfo>> {
        Ok(vec![DisplayInfo {
            id: "ipados-main".to_string(),
            platform_id: "main".to_string(),
            name: "iPad Display".to_string(),
            model: "iPad".to_string(),
            display_type: "builtin".to_string(),
            is_primary: true,
            resolution: Resolution {
                width: 0,
                height: 0,
            },
            refresh_rate: 60.0,
            scale_factor: 1.0,
            capabilities: self.capabilities.clone(),
            connected: true,
        }])
    }

    fn capabilities(&self) -> DisplayCapabilities {
        self.capabilities.clone()
    }

    fn apply(&self, _platform_id: &str, _config: &ColorConfig) -> AppResult<()> {
        // In-app only: the UI applies the filter locally.
        Ok(())
    }

    fn restore(&self, _platform_id: &str) -> AppResult<()> {
        Ok(())
    }

    fn restore_all(&self) -> AppResult<()> {
        Ok(())
    }

    fn emergency_restore(&self) -> AppResult<()> {
        Ok(())
    }
}
