use serde::{Deserialize, Serialize};

pub const DEFAULT_TEMPERATURE: u32 = 6500;
pub const MIN_TEMPERATURE: u32 = 1800;
pub const MAX_TEMPERATURE: u32 = 10000;

fn default_brightness() -> f64 {
    100.0
}
fn default_temperature() -> u32 {
    DEFAULT_TEMPERATURE
}
fn default_channel() -> f64 {
    100.0
}
fn default_gamma() -> f64 {
    2.2
}
fn default_saturation() -> f64 {
    100.0
}
fn default_contrast() -> f64 {
    1.0
}

/// The complete set of color / comfort parameters applied to a display.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ColorConfig {
    #[serde(default = "default_brightness")]
    pub brightness: f64,
    #[serde(default = "default_temperature")]
    pub color_temperature: u32,
    #[serde(default = "default_channel")]
    pub red: f64,
    #[serde(default = "default_channel")]
    pub green: f64,
    #[serde(default = "default_channel")]
    pub blue: f64,
    #[serde(default = "default_gamma")]
    pub gamma: f64,
    #[serde(default = "default_saturation")]
    pub saturation: f64,
    #[serde(default = "default_contrast")]
    pub contrast: f64,
}

impl Default for ColorConfig {
    fn default() -> Self {
        Self {
            brightness: 100.0,
            color_temperature: DEFAULT_TEMPERATURE,
            red: 100.0,
            green: 100.0,
            blue: 100.0,
            gamma: 2.2,
            saturation: 100.0,
            contrast: 1.0,
        }
    }
}

impl ColorConfig {
    /// Clamp every field to its supported range, returning a sanitized copy.
    pub fn clamped(&self) -> Self {
        Self {
            brightness: self.brightness.clamp(0.0, 100.0),
            color_temperature: self.color_temperature.clamp(MIN_TEMPERATURE, MAX_TEMPERATURE),
            red: self.red.clamp(0.0, 100.0),
            green: self.green.clamp(0.0, 100.0),
            blue: self.blue.clamp(0.0, 100.0),
            gamma: self.gamma.clamp(0.5, 3.0),
            saturation: self.saturation.clamp(0.0, 200.0),
            contrast: self.contrast.clamp(0.5, 2.0),
        }
    }

}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Resolution {
    pub width: u32,
    pub height: u32,
}

/// What the platform can actually do. The UI uses these flags to show or
/// disable controls, and to label software filters honestly.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DisplayCapabilities {
    pub hardware_brightness: bool,
    pub software_brightness: bool,
    pub color_temperature: bool,
    pub rgb: bool,
    pub gamma: bool,
    pub saturation: bool,
    pub contrast: bool,
    pub external_display_control: bool,
    pub multi_display: bool,
    pub background_run: bool,
    /// false on iPadOS: effects apply only inside the app, never system-wide.
    pub system_wide: bool,
    /// true when the visible effect is produced by a software color transform.
    pub software_only: bool,
    /// Human readable notes about platform limits (English, for diagnostics).
    #[serde(default)]
    pub notes: Vec<String>,
}

impl DisplayCapabilities {
    pub fn desktop_software() -> Self {
        Self {
            hardware_brightness: false,
            software_brightness: true,
            color_temperature: true,
            rgb: true,
            gamma: true,
            saturation: true,
            contrast: true,
            external_display_control: true,
            multi_display: true,
            background_run: true,
            system_wide: true,
            software_only: true,
            notes: Vec::new(),
        }
    }

    #[allow(dead_code)]
    pub fn app_only() -> Self {
        Self {
            hardware_brightness: false,
            software_brightness: true,
            color_temperature: true,
            rgb: true,
            gamma: false,
            saturation: true,
            contrast: true,
            external_display_control: false,
            multi_display: false,
            background_run: false,
            system_wide: false,
            software_only: true,
            notes: vec![
                "iPadOS does not allow third-party apps to apply system-wide color filters."
                    .into(),
            ],
        }
    }
}

/// Aggregate light/dark statistics for a display capture.
///
/// Ratios are in `0..=1`; no pixel data is retained after sampling.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScreenSample {
    /// Weighted white / light-area ratio.
    pub white_ratio: f64,
    /// Weighted black / dark-area ratio.
    pub black_ratio: f64,
    /// Mean perceptual luminance, 0..=1.
    pub mean_luminance: f64,
    /// Fraction of pixels at or above highlight luminance.
    pub highlight_ratio: f64,
    /// RMS contrast normalised to 0..=1 (std-dev × 2).
    pub contrast: f64,
    pub sample_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    pub id: String,
    pub platform_id: String,
    pub name: String,
    pub model: String,
    pub display_type: String,
    pub is_primary: bool,
    pub resolution: Resolution,
    pub refresh_rate: f64,
    pub scale_factor: f64,
    pub capabilities: DisplayCapabilities,
    #[serde(default = "default_true")]
    pub connected: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplaySettings {
    pub display_id: String,
    pub brightness: f64,
    pub color_temperature: u32,
    pub red: f64,
    pub green: f64,
    pub blue: f64,
    pub gamma: f64,
    pub saturation: f64,
    pub contrast: f64,
    pub updated_at: String,
}

impl DisplaySettings {
    pub fn config(&self) -> ColorConfig {
        ColorConfig {
            brightness: self.brightness,
            color_temperature: self.color_temperature,
            red: self.red,
            green: self.green,
            blue: self.blue,
            gamma: self.gamma,
            saturation: self.saturation,
            contrast: self.contrast,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub id: String,
    pub name: String,
    pub description: String,
    pub icon: String,
    pub config: ColorConfig,
    pub is_system: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub id: String,
    pub name: String,
    pub preset_id: Option<String>,
    pub start_time: String,
    pub end_time: String,
    /// ISO weekdays: 1 = Monday ... 7 = Sunday.
    pub weekdays: Vec<u8>,
    pub enabled: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageLog {
    pub id: String,
    pub mode: String,
    pub started_at: String,
    pub ended_at: String,
    pub duration: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryState {
    pub id: String,
    pub display_id: String,
    pub original_state: String,
    pub applied_state: String,
    pub is_active: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutDef {
    pub action: String,
    pub accelerator: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutResult {
    pub action: String,
    pub accelerator: String,
    pub success: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub bundle_id: String,
    pub platform: String,
    pub arch: String,
    pub database_path: String,
    pub local_only: bool,
    /// True when the current build can request a system location.
    pub supports_location: bool,
    /// True when the platform can sample screen luminance for smart brightness.
    pub supports_screen_sampling: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupBundle {
    pub format: String,
    pub version: u32,
    pub exported_at: String,
    pub settings: Vec<(String, String)>,
    pub presets: Vec<Preset>,
    pub schedules: Vec<Schedule>,
    pub display_settings: Vec<DisplaySettings>,
}
