//! macOS adapter built on Quartz Display Services.
//!
//! Public macOS APIs do not expose laptop backlight control, so brightness is
//! applied as a software transfer-table transform. Color temperature, RGB,
//! gamma and contrast are all implemented by pushing per-channel LUTs through
//! `CGSetDisplayTransferByTable`. Original tables are captured before
//! the first change so every adjustment can be undone exactly.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::mpsc;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use block2::RcBlock;
use objc2::encode::{Encode, Encoding};
use objc2::msg_send;
use objc2::runtime::{AnyClass, AnyObject};
use tauri::{AppHandle, Emitter};

use crate::color::build_transfer_tables;
use crate::display::DisplayAdapter;
use crate::error::{AppError, AppResult};
use crate::models::{
    ColorConfig, DisplayCapabilities, DisplayInfo, Resolution, ScreenSample,
};
use crate::screen::analyze_bgra8;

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
        pub fn CGPreflightScreenCaptureAccess() -> bool;
        pub fn CGRequestScreenCaptureAccess() -> bool;
        pub fn CGImageGetWidth(image: *mut c_void) -> usize;
        pub fn CGImageGetHeight(image: *mut c_void) -> usize;
        pub fn CGImageGetBytesPerRow(image: *mut c_void) -> usize;
        pub fn CGImageGetBitsPerPixel(image: *mut c_void) -> usize;
        pub fn CGImageGetDataProvider(image: *mut c_void) -> *mut c_void;
        pub fn CGDataProviderCopyData(provider: *mut c_void) -> *mut c_void;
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
        pub fn CFDataGetLength(data: *const c_void) -> isize;
        pub fn CFDataGetBytePtr(data: *const c_void) -> *const u8;
    }

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        pub fn LSOpenCFURLRef(url: CFURLRef, launched_url: *mut CFURLRef) -> i32;
    }

    // Loaded lazily so the app still starts on macOS versions that predate
    // ScreenCaptureKit (the framework is not strongly linked).
    extern "C" {
        pub fn dlopen(path: *const std::os::raw::c_char, mode: i32) -> *mut c_void;
    }
}

/// kCFStringEncodingUTF8 from CFStringEncodingExt.h.
const CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;

/// Opens a URL with the system handler through Launch Services.
///
/// Unlike spawning `/usr/bin/open`, this stays inside the App Sandbox and is
/// therefore safe for sandboxed builds as well.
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

/// A raw Objective-C/CF object pointer that can be passed through blocks.
///
/// A transparent wrapper is needed because `objc2` 0.6 no longer implements
/// `Encode` for raw pointers.
#[repr(transparent)]
#[derive(Clone, Copy)]
struct ObjPtr(*mut c_void);

// SAFETY: transparent over a pointer, encoded as a generic C pointer.
unsafe impl Encode for ObjPtr {
    const ENCODING: Encoding = Encoding::Object;
}

/// A CoreFoundation / raw C pointer (for example a `CGImageRef`).
///
/// Kept separate from [`ObjPtr`] so blocks advertise the correct signature.
#[repr(transparent)]
#[derive(Clone, Copy)]
struct CFPtr(*mut c_void);

// SAFETY: transparent over a pointer, encoded as a generic C pointer.
unsafe impl Encode for CFPtr {
    const ENCODING: Encoding = Encoding::Pointer(&Encoding::Void);
}

fn obj_arg<T>(ptr: *const T) -> ObjPtr {
    ObjPtr(ptr as *mut c_void)
}

/// Size of the downscaled capture, in pixels. Large enough to keep layout
/// information, small enough to stay cheap.
const SAMPLE_WIDTH: usize = 160;
const SAMPLE_HEIGHT: usize = 100;
const SAMPLE_TIMEOUT: Duration = Duration::from_secs(5);

fn screen_capture_permission() -> bool {
    unsafe { ffi::CGPreflightScreenCaptureAccess() }
}

fn request_screen_capture_permission() -> AppResult<bool> {
    // Shows the macOS Screen Recording prompt when access has not been granted.
    Ok(unsafe { ffi::CGRequestScreenCaptureAccess() })
}

/// Loads ScreenCaptureKit on demand.
///
/// The framework only exists on macOS 12.3+ and `SCScreenshotManager` only on
/// macOS 14+, so it is loaded at runtime instead of being strongly linked: a
/// strong link would prevent SunScreen from launching on older systems.
fn ensure_screen_capture_kit() -> bool {
    static LOADED: OnceLock<bool> = OnceLock::new();
    *LOADED.get_or_init(|| unsafe {
        let path = c"/System/Library/Frameworks/ScreenCaptureKit.framework/ScreenCaptureKit";
        // RTLD_LAZY
        !ffi::dlopen(path.as_ptr(), 0x1).is_null()
    })
}

fn screen_capture_available() -> bool {
    ensure_screen_capture_kit()
        && AnyClass::get(c"SCShareableContent").is_some()
        && AnyClass::get(c"SCScreenshotManager").is_some()
}

fn screen_capture_class(name: &std::ffi::CStr) -> AppResult<&'static AnyClass> {
    AnyClass::get(name).ok_or_else(|| {
        AppError::unsupported("ScreenCaptureKit is not available on this version of macOS.")
    })
}

/// Samples a downscaled capture of one display through ScreenCaptureKit.
///
/// The capture is analyzed immediately inside the completion handler; only the
/// aggregate [`ScreenSample`] leaves the block.
fn sample_screen(display_id: u32) -> AppResult<ScreenSample> {
    if !ensure_screen_capture_kit() {
        return Err(AppError::unsupported(
            "Smart brightness requires macOS 12.3 or later (ScreenCaptureKit).",
        ));
    }
    if !screen_capture_permission() {
        return Err(AppError::permission_denied(
            "Screen Recording permission is required to sample screen brightness.",
        ));
    }

    objc2::rc::autoreleasepool(|_| unsafe {
        let content_class = screen_capture_class(c"SCShareableContent")?;

        // 1. Resolve the SCDisplay for this CGDirectDisplayID. The completion
        //    block hands back autoreleased objects, so retain the display and
        //    pass a +1 pointer out through the channel.
        let (tx, rx) = mpsc::channel::<Result<usize, String>>();
        let block = RcBlock::new(move |content: ObjPtr, error: ObjPtr| {
            let result = (|| -> Result<usize, String> {
                if content.0.is_null() {
                    let detail = if error.0.is_null() {
                        String::new()
                    } else {
                        error_description(error)
                    };
                    return Err(if detail.is_empty() {
                        "ScreenCaptureKit returned no content.".to_string()
                    } else {
                        format!("ScreenCaptureKit returned no content: {detail}")
                    });
                }
                let content = &*(content.0 as *const AnyObject);
                let displays: ObjPtr = msg_send![content, displays];
                if displays.0.is_null() {
                    return Err("No displays are available for capture.".to_string());
                }
                let displays = &*(displays.0 as *const AnyObject);
                let count: usize = msg_send![displays, count];
                for index in 0..count {
                    let display: ObjPtr = msg_send![displays, objectAtIndex: index];
                    if display.0.is_null() {
                        continue;
                    }
                    let display_ref = &*(display.0 as *const AnyObject);
                    let found_id: u32 = msg_send![display_ref, displayID];
                    if found_id == display_id {
                        let retained = objc2::rc::Retained::retain(display_ref as *const _ as *mut AnyObject)
                            .ok_or_else(|| "Failed to retain the display object.".to_string())?;
                        return Ok(objc2::rc::Retained::into_raw(retained) as usize);
                    }
                }
                Err("The selected display is not available for capture.".to_string())
            })();
            let _ = tx.send(result);
        });
        let _: () = msg_send![content_class, getShareableContentWithCompletionHandler: &*block];

        let raw_display = rx
            .recv_timeout(SAMPLE_TIMEOUT)
            .map_err(|_| AppError::system("Timed out while reading the display list."))?
            .map_err(AppError::system)?;
        let display = objc2::rc::Retained::from_raw(raw_display as *mut AnyObject)
            .ok_or_else(|| AppError::system("Could not retain the display object."))?;

        // 2. Build a filter that captures the whole display.
        let filter_class = screen_capture_class(c"SCContentFilter")?;
        let array_class = screen_capture_class(c"NSArray")?;
        let empty: ObjPtr = msg_send![array_class, array];
        let allocated: ObjPtr = msg_send![filter_class, alloc];
        let filter_ptr: ObjPtr = msg_send![
            &*(allocated.0 as *const AnyObject),
            initWithDisplay: obj_arg(objc2::rc::Retained::as_ptr(&display)),
            excludingWindows: empty
        ];
        let filter = objc2::rc::Retained::from_raw(filter_ptr.0 as *mut AnyObject)
            .ok_or_else(|| AppError::system("Could not create a display content filter."))?;

        // 3. Ask for a small, cursor-free frame.
        let config_class = screen_capture_class(c"SCStreamConfiguration")?;
        let config_ptr: ObjPtr = msg_send![config_class, new];
        let config = objc2::rc::Retained::from_raw(config_ptr.0 as *mut AnyObject)
            .ok_or_else(|| AppError::system("Could not create a capture configuration."))?;
        let config_ref = &*(objc2::rc::Retained::as_ptr(&config));
        let _: () = msg_send![config_ref, setWidth: SAMPLE_WIDTH];
        let _: () = msg_send![config_ref, setHeight: SAMPLE_HEIGHT];
        let _: () = msg_send![config_ref, setShowsCursor: objc2::runtime::Bool::new(false)];
        // Stretch to the sample size so no letterbox bars skew the ratios.
        let _: () = msg_send![
            config_ref,
            setPreservesAspectRatio: objc2::runtime::Bool::new(false)
        ];

        // 4. Take one screenshot and reduce it to ratios.
        let (tx, rx) = mpsc::channel::<AppResult<ScreenSample>>();
        let block = RcBlock::new(move |image: CFPtr, error: ObjPtr| {
            let sample = if image.0.is_null() {
                let detail = if error.0.is_null() {
                    String::new()
                } else {
                    error_description(error)
                };
                Err(AppError::system(if detail.is_empty() {
                    "Screen capture returned no image.".to_string()
                } else {
                    detail
                }))
            } else {
                analyze_cg_image(image)
            };
            let _ = tx.send(sample);
        });
        let screenshot_class = screen_capture_class(c"SCScreenshotManager")?;
        let _: () = msg_send![
            screenshot_class,
            captureImageWithFilter: obj_arg(objc2::rc::Retained::as_ptr(&filter)),
            configuration: obj_arg(objc2::rc::Retained::as_ptr(&config)),
            completionHandler: &*block
        ];

        rx.recv_timeout(SAMPLE_TIMEOUT)
            .map_err(|_| AppError::system("Screen sampling timed out."))?
    })
}

unsafe fn error_description(error: ObjPtr) -> String {
    if error.0.is_null() {
        return String::new();
    }
    let error = &*(error.0 as *const AnyObject);
    let description: ObjPtr = msg_send![error, localizedDescription];
    if description.0.is_null() {
        return String::new();
    }
    let utf8: *const std::os::raw::c_char =
        msg_send![&*(description.0 as *const AnyObject), UTF8String];
    if utf8.is_null() {
        String::new()
    } else {
        std::ffi::CStr::from_ptr(utf8)
            .to_string_lossy()
            .into_owned()
    }
}

unsafe fn analyze_cg_image(image: CFPtr) -> AppResult<ScreenSample> {
    let image = image.0;
    let width = ffi::CGImageGetWidth(image);
    let height = ffi::CGImageGetHeight(image);
    let bytes_per_row = ffi::CGImageGetBytesPerRow(image);
    let bits_per_pixel = ffi::CGImageGetBitsPerPixel(image);
    if width == 0 || height == 0 {
        return Err(AppError::system("Screen capture returned an empty image."));
    }
    if bits_per_pixel != 32 {
        return Err(AppError::system(
            "Screen capture did not return an 8-bit BGRA image.",
        ));
    }

    let provider = ffi::CGImageGetDataProvider(image);
    if provider.is_null() {
        return Err(AppError::system("Screen capture produced no pixel data."));
    }
    let data = ffi::CGDataProviderCopyData(provider);
    if data.is_null() {
        return Err(AppError::system("Could not copy the captured pixel data."));
    }
    let length = ffi::CFDataGetLength(data);
    let bytes = ffi::CFDataGetBytePtr(data);
    if length <= 0 || bytes.is_null() {
        ffi::CFRelease(data);
        return Err(AppError::system("The captured pixel data was empty."));
    }

    let slice = std::slice::from_raw_parts(bytes, length as usize);
    let sample = analyze_bgra8(slice, width, height, bytes_per_row);
    ffi::CFRelease(data);
    Ok(sample)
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

    fn screen_capture_supported(&self) -> bool {
        screen_capture_available()
    }

    fn has_screen_capture_permission(&self) -> bool {
        screen_capture_permission()
    }

    fn request_screen_capture_permission(&self) -> AppResult<bool> {
        request_screen_capture_permission()
    }

    fn sample_screen(&self, platform_id: &str) -> AppResult<ScreenSample> {
        let display: u32 = platform_id
            .parse()
            .map_err(|_| AppError::invalid("Invalid platform display identifier."))?;
        sample_screen(display)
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

    #[test]
    fn objective_c_block_receives_object_argument() {
        use block2::RcBlock;
        use std::sync::mpsc;

        unsafe {
            objc2::rc::autoreleasepool(|_| {
                let center_class = AnyClass::get(c"NSNotificationCenter").unwrap();
                let center: ObjPtr = msg_send![center_class, defaultCenter];
                let string_class = AnyClass::get(c"NSString").unwrap();
                let name: ObjPtr = msg_send![
                    string_class,
                    stringWithUTF8String: c"sunscreen-block-test".as_ptr()
                ];

                let (tx, rx) = mpsc::channel::<usize>();
                let block = RcBlock::new(move |notification: ObjPtr| {
                    let _ = tx.send(notification.0 as usize);
                });
                let null = ObjPtr(std::ptr::null_mut());
                let token: ObjPtr = msg_send![
                    &*(center.0 as *const AnyObject),
                    addObserverForName: name,
                    object: null,
                    queue: null,
                    usingBlock: &*block
                ];
                let _: () = msg_send![
                    &*(center.0 as *const AnyObject),
                    postNotificationName: name,
                    object: null
                ];

                let received = rx.recv_timeout(Duration::from_secs(2));
                let _: () = msg_send![
                    &*(center.0 as *const AnyObject),
                    removeObserver: token
                ];
                assert!(
                    matches!(received, Ok(pointer) if pointer != 0),
                    "block did not receive an object argument: {received:?}"
                );
            });
        }
    }

    #[test]
    fn screen_capture_kit_can_be_loaded() {
        assert!(
            screen_capture_available(),
            "ScreenCaptureKit / SCScreenshotManager could not be loaded"
        );
    }

    /// Manual integration test: samples the real screen. Requires Screen
    /// Recording permission and macOS 14+, so it is opt-in.
    #[test]
    #[ignore = "requires Screen Recording permission; run explicitly"]
    fn samples_real_screen_ratios() {
        let adapter = MacDisplayAdapter::new();
        if !adapter.screen_capture_supported() {
            eprintln!("skipped: ScreenCaptureKit is unavailable on this macOS version");
            return;
        }
        if !adapter.has_screen_capture_permission() {
            eprintln!("skipped: Screen Recording permission has not been granted");
            return;
        }
        let displays = adapter.get_displays().expect("enumerate displays");
        let display = displays.first().expect("at least one display");
        let sample = adapter
            .sample_screen(&display.platform_id)
            .expect("sample screen");
        eprintln!(
            "sample: white={:.3} black={:.3} mean={:.3} pixels={}",
            sample.white_ratio, sample.black_ratio, sample.mean_luminance, sample.sample_count
        );
        assert!(sample.sample_count > 0);
        assert!((0.0..=1.0).contains(&sample.white_ratio));
        assert!((0.0..=1.0).contains(&sample.black_ratio));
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
