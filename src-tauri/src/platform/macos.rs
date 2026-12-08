//! macOS adapter built on Quartz Display Services.
//!
//! Public macOS APIs do not expose laptop backlight control, so brightness is
//! applied as a software transfer-table transform. Color temperature, RGB,
//! gamma and contrast are all implemented by pushing per-channel LUTs through
//! `CGSetDisplayTransferByTable`. Original tables are captured before
//! the first change so every adjustment can be undone exactly.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::{Mutex, OnceLock};

use tauri::{AppHandle, Emitter};

use crate::color::build_transfer_tables;
use crate::display::DisplayAdapter;
use crate::error::{AppError, AppResult};
use crate::models::{
    ColorConfig, DisplayCapabilities, DisplayInfo, Resolution,
};

const SIDECAR_VENDOR: u32 = 0x6161_706C;
const SIDECAR_MODEL: u32 = 0x6950_6164;

#[allow(non_snake_case)]
mod ffi {
    use std::ffi::c_void;

    pub type CGDirectDisplayID = u32;
    pub type CGError = i32;
    pub type CGGammaValue = f32;

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct CGPoint {
        pub x: f64,
        pub y: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct CGSize {
        pub width: f64,
        pub height: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct CGRect {
        pub origin: CGPoint,
        pub size: CGSize,
    }

    pub type CGDisplayModeRef = *mut c_void;
    pub type CGReconfigCallback =
        Option<unsafe extern "C" fn(CGDirectDisplayID, u32, *mut c_void)>;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        pub fn CGGetOnlineDisplayList(
            max_displays: u32,
            online_displays: *mut CGDirectDisplayID,
            display_count: *mut u32,
        ) -> CGError;
        pub fn CGDisplayIsBuiltin(display: CGDirectDisplayID) -> i32;
        pub fn CGDisplayIsMain(display: CGDirectDisplayID) -> i32;
        pub fn CGDisplayPixelsWide(display: CGDirectDisplayID) -> usize;
        pub fn CGDisplayPixelsHigh(display: CGDirectDisplayID) -> usize;
        pub fn CGDisplayBounds(display: CGDirectDisplayID) -> CGRect;
        pub fn CGDisplayCopyDisplayMode(display: CGDirectDisplayID) -> CGDisplayModeRef;
        pub fn CGDisplayModeGetRefreshRate(mode: CGDisplayModeRef) -> f64;
        pub fn CGDisplayVendorNumber(display: CGDirectDisplayID) -> u32;
        pub fn CGDisplayModelNumber(display: CGDirectDisplayID) -> u32;
        pub fn CGDisplaySerialNumber(display: CGDirectDisplayID) -> u32;
        pub fn CGSetDisplayTransferByTable(
            display: CGDirectDisplayID,
            sample_count: u32,
            red_table: *const CGGammaValue,
            green_table: *const CGGammaValue,
            blue_table: *const CGGammaValue,
        ) -> CGError;
        pub fn CGGetDisplayTransferByTable(
            display: CGDirectDisplayID,
            capacity: u32,
            red_table: *mut CGGammaValue,
            green_table: *mut CGGammaValue,
            blue_table: *mut CGGammaValue,
            sample_count: *mut u32,
        ) -> CGError;
        pub fn CGDisplayRegisterReconfigurationCallback(
            callback: CGReconfigCallback,
            user_info: *mut c_void,
        ) -> CGError;
        pub fn CGDisplayRestoreColorSyncSettings();
    }

    pub type CFStringRef = *const c_void;
    pub type CFURLRef = *const c_void;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        pub fn CFRelease(cf: *const c_void);
        pub fn CFStringCreateWithCString(
            allocator: *const c_void,
            c_str: *const std::os::raw::c_char,
            encoding: u32,
        ) -> CFStringRef;
        pub fn CFURLCreateWithString(
            allocator: *const c_void,
            url_string: CFStringRef,
            base_url: CFURLRef,
        ) -> CFURLRef;
    }

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        pub fn LSOpenCFURLRef(url: CFURLRef, launched_url: *mut CFURLRef) -> i32;
    }
}

/// kCFStringEncodingUTF8 from CFStringEncodingExt.h.
const CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;

/// Opens a URL with the system handler through Launch Services.
///
/// Unlike spawning `/usr/bin/open`, this stays inside the App Sandbox and is
/// therefore safe for a Mac App Store build.
pub fn open_url(url: &str) -> AppResult<()> {
    let c_url = std::ffi::CString::new(url)
        .map_err(|_| AppError::invalid("The URL contains a NUL byte."))?;

    unsafe {
        let string = ffi::CFStringCreateWithCString(
            std::ptr::null(),
            c_url.as_ptr(),
            CF_STRING_ENCODING_UTF8,
        );
        if string.is_null() {
            return Err(AppError::system("Could not create the URL string."));
        }

        let cf_url = ffi::CFURLCreateWithString(std::ptr::null(), string, std::ptr::null());
        ffi::CFRelease(string);
        if cf_url.is_null() {
            return Err(AppError::system("Could not create the URL."));
        }

        let status = ffi::LSOpenCFURLRef(cf_url, std::ptr::null_mut());
        ffi::CFRelease(cf_url);
        if status != 0 {
            return Err(AppError::system(format!(
                "Launch Services could not open the URL (status {status})."
            )));
        }
    }

    Ok(())
}

struct OriginalTransfer {
    red: Vec<f32>,
    green: Vec<f32>,
    blue: Vec<f32>,
}

pub struct MacDisplayAdapter {
    originals: Mutex<HashMap<u32, OriginalTransfer>>,
}

impl MacDisplayAdapter {
    pub fn new() -> Self {
        Self {
            originals: Mutex::new(HashMap::new()),
        }
    }

    fn capabilities_for(&self) -> DisplayCapabilities {
        let mut caps = DisplayCapabilities::desktop_software();
        caps.hardware_brightness = false;
        caps.notes = vec![
            "macOS does not expose hardware backlight control through public APIs; brightness is a software transfer-table transform.".into(),
            "Saturation is approximated per-channel because macOS transfer tables cannot mix color channels.".into(),
            "Exact original gamma tables are captured before the first change and restored on exit.".into(),
        ];
        caps
    }
}

fn online_displays() -> AppResult<Vec<u32>> {
    let mut count: u32 = 0;
    let mut ids = vec![0u32; 16];
    let err = unsafe { ffi::CGGetOnlineDisplayList(ids.len() as u32, ids.as_mut_ptr(), &mut count) };
    if err != 0 {
        // Retry once with a larger buffer if the system reported more displays.
        ids = vec![0u32; 64];
        let err = unsafe {
            ffi::CGGetOnlineDisplayList(ids.len() as u32, ids.as_mut_ptr(), &mut count)
        };
        if err != 0 {
            return Err(AppError::system(format!(
                "CGGetOnlineDisplayList failed with error {err}."
            )));
        }
    }
    let count = (count as usize).min(ids.len());
    ids.truncate(count);
    Ok(ids)
}

fn refresh_rate(display: u32) -> f64 {
    unsafe {
        let mode = ffi::CGDisplayCopyDisplayMode(display);
        if mode.is_null() {
            return 60.0;
        }
        let rate = ffi::CGDisplayModeGetRefreshRate(mode);
        ffi::CFRelease(mode as *const c_void);
        if rate > 0.0 {
            rate
        } else {
            60.0
        }
    }
}

fn vendor_label(vendor: u32) -> Option<&'static str> {
    match vendor {
        0x0610 => Some("Apple"),
        0x10ac => Some("DELL"),
        0x1e6d => Some("LG"),
        0x4c2d => Some("Samsung"),
        0x09d1 => Some("BenQ"),
        0x22f0 => Some("AOC"),
        0x046d => Some("Logitech"),
        0x0955 => Some("NVIDIA"),
        0x1002 => Some("AMD"),
        0x8086 => Some("Intel"),
        0x05ac => Some("Apple"),
        _ => None,
    }
}

fn capture_transfer(display: u32) -> Option<OriginalTransfer> {
    let capacity = 1024usize;
    let mut red = vec![0f32; capacity];
    let mut green = vec![0f32; capacity];
    let mut blue = vec![0f32; capacity];
    let mut count: u32 = 0;
    let err = unsafe {
        ffi::CGGetDisplayTransferByTable(
            display,
            capacity as u32,
            red.as_mut_ptr(),
            green.as_mut_ptr(),
            blue.as_mut_ptr(),
            &mut count,
        )
    };
    if err != 0 || count == 0 {
        return None;
    }
    let count = (count as usize).min(capacity);
    red.truncate(count);
    green.truncate(count);
    blue.truncate(count);
    Some(OriginalTransfer { red, green, blue })
}

fn set_transfer(display: u32, red: &[f32], green: &[f32], blue: &[f32]) -> AppResult<()> {
    if red.is_empty() || red.len() != green.len() || red.len() != blue.len() {
        return Err(AppError::system("Invalid display transfer table dimensions."));
    }
    let err = unsafe {
        ffi::CGSetDisplayTransferByTable(
            display,
            red.len() as u32,
            red.as_ptr(),
            green.as_ptr(),
            blue.as_ptr(),
        )
    };
    if err != 0 {
        return Err(AppError::system(format!(
            "CGSetDisplayTransferByTable failed with error {err}."
        )));
    }
    Ok(())
}

impl DisplayAdapter for MacDisplayAdapter {
    fn platform(&self) -> &'static str {
        "macos"
    }

    fn get_displays(&self) -> AppResult<Vec<DisplayInfo>> {
        let ids = online_displays()?;
        let caps = self.capabilities_for();
        let mut displays = Vec::with_capacity(ids.len());

        for (index, display) in ids.iter().copied().enumerate() {
            let vendor = unsafe { ffi::CGDisplayVendorNumber(display) };
            let model = unsafe { ffi::CGDisplayModelNumber(display) };
            if is_sidecar(vendor, model) {
                // Sidecar/AirPlay virtual displays do not honor macOS gamma
                // tables, so they are intentionally kept out of the app.
                continue;
            }
            let serial = unsafe { ffi::CGDisplaySerialNumber(display) };
            let builtin = unsafe { ffi::CGDisplayIsBuiltin(display) } != 0;
            let primary = unsafe { ffi::CGDisplayIsMain(display) } != 0;

            let pixels_w = unsafe { ffi::CGDisplayPixelsWide(display) } as u32;
            let pixels_h = unsafe { ffi::CGDisplayPixelsHigh(display) } as u32;
            let bounds = unsafe { ffi::CGDisplayBounds(display) };
            let scale = if bounds.size.width > 0.0 {
                (pixels_w as f64 / bounds.size.width * 100.0).round() / 100.0
            } else {
                1.0
            };

            let label = if builtin {
                "Built-in Display".to_string()
            } else {
                match vendor_label(vendor) {
                    Some(name) => format!("{name} Display"),
                    None => format!("External Display {index}"),
                }
            };
            let model_string = format!("{vendor:04X}:{model:04X}");

            let id = if serial != 0 {
                format!("mac-{vendor:04X}-{model:04X}-{serial:08X}")
            } else {
                format!("mac-{vendor:04X}-{model:04X}-cg{display}")
            };

            displays.push(DisplayInfo {
                id,
                platform_id: display.to_string(),
                name: label,
                model: model_string,
                display_type: if builtin { "builtin" } else { "external" }.to_string(),
                is_primary: primary,
                resolution: Resolution {
                    width: pixels_w,
                    height: pixels_h,
                },
                refresh_rate: refresh_rate(display),
                scale_factor: scale,
                capabilities: caps.clone(),
                connected: true,
            });
        }

        // Keep the primary display first for a predictable UI.
        displays.sort_by_key(|d| !d.is_primary);
        Ok(displays)
    }

    fn capabilities(&self) -> DisplayCapabilities {
        self.capabilities_for()
    }

    fn apply(&self, platform_id: &str, config: &ColorConfig) -> AppResult<()> {
        let display: u32 = platform_id
            .parse()
            .map_err(|_| AppError::invalid("Invalid platform display identifier."))?;

        if !online_displays()?.contains(&display) {
            return Err(AppError::device_not_found(
                "This display is no longer connected.",
            ));
        }

        let captured = {
            let mut originals = self
                .originals
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            match originals.entry(display) {
                std::collections::hash_map::Entry::Occupied(_) => true,
                std::collections::hash_map::Entry::Vacant(entry) => {
                    match capture_transfer(display) {
                        Some(original) => {
                            entry.insert(original);
                            true
                        }
                        None => false,
                    }
                }
            }
        };
        if !captured {
            return Err(AppError::system(
                "Could not read the display's original transfer table; refusing to modify it.",
            ));
        }

        let (red, green, blue) = build_transfer_tables(&config.clamped());
        set_transfer(display, &red, &green, &blue)
    }

    fn restore(&self, platform_id: &str) -> AppResult<()> {
        let display: u32 = platform_id
            .parse()
            .map_err(|_| AppError::invalid("Invalid platform display identifier."))?;
        let original = {
            let mut originals = self
                .originals
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            originals.remove(&display)
        };
        match original {
            Some(original) => match set_transfer(
                display,
                &original.red,
                &original.green,
                &original.blue,
            ) {
                Ok(()) => Ok(()),
                Err(err) => {
                    // Retain the captured table so the next restore can retry.
                    self.originals
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner())
                        .insert(display, original);
                    Err(AppError::restore(format!(
                        "Failed to restore the display: {}",
                        err.message
                    )))
                }
            },
            // Nothing was applied by us, so leave the display untouched.
            None => Ok(()),
        }
    }

    fn restore_all(&self) -> AppResult<()> {
        let originals = {
            let mut guard = self
                .originals
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            std::mem::take(&mut *guard)
        };
        let mut first_error: Option<AppError> = None;
        let mut failed: Vec<(u32, OriginalTransfer)> = Vec::new();
        for (display, original) in originals {
            if let Err(err) = set_transfer(display, &original.red, &original.green, &original.blue) {
                if first_error.is_none() {
                    first_error = Some(AppError::restore(format!(
                        "Failed to restore display {display}: {}",
                        err.message
                    )));
                }
                failed.push((display, original));
            }
        }
        if !failed.is_empty() {
            let mut guard = self
                .originals
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            for (display, original) in failed {
                guard.insert(display, original);
            }
        }
        match first_error {
            Some(err) => Err(err),
            None => Ok(()),
        }
    }

    fn emergency_restore(&self) -> AppResult<()> {
        let mut originals = self
            .originals
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        originals.clear();
        // Restores every display's ColorSync defaults. Used only when an
        // unclean shutdown left active recovery records behind.
        unsafe { ffi::CGDisplayRestoreColorSyncSettings() };
        Ok(())
    }

    fn install_watcher(&self, app: &AppHandle) {
        static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
        static REGISTERED: OnceLock<()> = OnceLock::new();
        let _ = APP_HANDLE.set(app.clone());
        if REGISTERED.set(()).is_err() {
            return;
        }
        unsafe extern "C" fn on_display_reconfigured(
            _display: u32,
            flags: u32,
            _user_info: *mut c_void,
        ) {
            if let Some(handle) = APP_HANDLE.get() {
                let _ = handle.emit("displays-changed", flags);
            }
        }
        let err = unsafe {
            ffi::CGDisplayRegisterReconfigurationCallback(Some(on_display_reconfigured), std::ptr::null_mut())
        };
        if err != 0 {
            eprintln!("[sunscreen] failed to install display watcher: CGError {err}");
        }
    }
}

fn is_sidecar(vendor: u32, model: u32) -> bool {
    vendor == SIDECAR_VENDOR || model == SIDECAR_MODEL
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_sidecar_display_identifiers() {
        assert!(is_sidecar(SIDECAR_VENDOR, SIDECAR_MODEL));
        assert!(is_sidecar(0x0000_0610, SIDECAR_MODEL));
        assert!(!is_sidecar(0x0000_0610, 0x0000_A051));
    }

    /// Manual integration test: lists real connected displays and verifies
    /// Sidecar/AirPlay panels are filtered out.
    #[test]
    #[ignore = "reads the real connected display list"]
    fn sidecar_displays_are_excluded() {
        let adapter = MacDisplayAdapter::new();
        let displays = adapter.get_displays().expect("enumerate displays");
        for display in &displays {
            eprintln!(
                "display: name={} model={} type={}",
                display.name, display.model, display.display_type
            );
        }
        assert!(displays
            .iter()
            .all(|display| !display.model.contains("69506164")));
    }

    /// Manual integration test: exercises real Quartz calls with an identity
    /// transform, so the screen should not visibly change.
    #[test]
    #[ignore = "touches the real display gamma; run explicitly"]
    fn identity_transfer_roundtrip() {
        let adapter = MacDisplayAdapter::new();
        let displays = adapter.get_displays().expect("enumerate displays");
        let display = displays.first().expect("at least one display");
        adapter
            .apply(&display.platform_id, &ColorConfig::default())
            .expect("apply identity transfer table");
        adapter
            .restore(&display.platform_id)
            .expect("restore original transfer table");
    }
}
