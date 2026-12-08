//! Placeholder adapter for platforms without native support yet.

use crate::color::ColorConfig;
use crate::display::DisplayAdapter;
use crate::error::{AppError, AppResult};
use crate::models::{DisplayCapabilities, DisplayInfo};

pub struct FallbackAdapter;

impl FallbackAdapter {
    pub fn new() -> Self {
        Self
    }

    fn capabilities_for(&self) -> DisplayCapabilities {
        DisplayCapabilities {
            hardware_brightness: false,
            software_brightness: false,
            color_temperature: false,
            rgb: false,
            gamma: false,
            saturation: false,
            contrast: false,
            external_display_control: false,
            multi_display: false,
            background_run: true,
            system_wide: false,
            software_only: true,
            notes: vec!["This platform does not yet have a native display adapter.".into()],
        }
    }
}

impl DisplayAdapter for FallbackAdapter {
    fn platform(&self) -> &'static str {
        "unsupported"
    }

    fn get_displays(&self) -> AppResult<Vec<DisplayInfo>> {
        Ok(Vec::new())
    }

    fn capabilities(&self) -> DisplayCapabilities {
        self.capabilities_for()
    }

    fn apply(&self, _platform_id: &str, _config: &ColorConfig) -> AppResult<()> {
        Err(AppError::unsupported(
            "Display control is not implemented on this platform.",
        ))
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
