//! Windows adapter: DDC/CI hardware brightness where available, plus gamma
//! ramp control for color temperature, RGB, gamma and contrast.
//!
//! This module is only compiled on Windows. It mirrors the macOS recovery
//! rules: capture the original gamma ramp (and brightness) before the first
//! change, and restore it on exit.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::Mutex;

use windows::core::PCWSTR;
use windows::Win32::Devices::Display::{
    DestroyPhysicalMonitor, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
    GetPhysicalMonitorsFromHMONITOR, SetMonitorBrightness, PHYSICAL_MONITOR,
};
use windows::Win32::Foundation::{BOOL, LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{
    CreateDCW, DeleteDC, EnumDisplayMonitors, EnumDisplaySettingsW, GetMonitorInfoW, HDC,
    HMONITOR, MONITORINFOEXW, DEVMODEW, ENUM_CURRENT_SETTINGS,
};
use windows::Win32::UI::ColorSystem::{GetDeviceGammaRamp, SetDeviceGammaRamp};

use crate::color::{build_transfer_tables, identity_table};
use crate::display::DisplayAdapter;
use crate::error::{AppError, AppResult};
use crate::models::{ColorConfig, DisplayCapabilities, DisplayInfo, Resolution};

const MONITORINFOF_PRIMARY: u32 = 1;
const GAMMA_RAMP_LEN: usize = 256;
const GAMMA_RAMP_BYTES: usize = GAMMA_RAMP_LEN * 3;

#[derive(Clone)]
struct OriginalState {
    ramp: [u16; GAMMA_RAMP_BYTES],
    brightness: Option<u32>,
}

struct MonitorEntry {
    hmonitor: HMONITOR,
    device_name: String,
    description: String,
    primary: bool,
    width: u32,
    height: u32,
    refresh_rate: f64,
}

pub struct WindowsDisplayAdapter {
    originals: Mutex<HashMap<String, OriginalState>>,
}

impl WindowsDisplayAdapter {
    pub fn new() -> Self {
        Self {
            originals: Mutex::new(HashMap::new()),
        }
    }

    fn capabilities_for(&self, hardware_brightness: bool) -> DisplayCapabilities {
        let mut caps = DisplayCapabilities::desktop_software();
        caps.hardware_brightness = hardware_brightness;
        caps.notes = vec![
            "Hardware brightness uses DDC/CI when the monitor supports it; otherwise brightness is applied in software.".into(),
            "Color temperature, RGB, gamma and contrast are applied through the Windows gamma ramp.".into(),
        ];
        caps
    }

    fn lock_originals(&self) -> std::sync::MutexGuard<'_, HashMap<String, OriginalState>> {
        self.originals
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

unsafe extern "system" fn enum_monitor_callback(
    hmonitor: HMONITOR,
    _hdc: HDC,
    _rect: *mut RECT,
    data: LPARAM,
) -> BOOL {
    let list = &mut *(data.0 as *mut Vec<HMONITOR>);
    list.push(hmonitor);
    BOOL(1)
}

fn wide_to_string(buffer: &[u16]) -> String {
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end])
}

fn string_to_wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn enumerate_monitors() -> Vec<MonitorEntry> {
    let mut handles: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            HDC(std::ptr::null_mut()),
            None,
            Some(enum_monitor_callback),
            LPARAM(&mut handles as *mut Vec<HMONITOR> as isize),
        );
    }

    let mut entries = Vec::with_capacity(handles.len());
    for hmonitor in handles {
        let mut info = MONITORINFOEXW::default();
        info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        let ok = unsafe { GetMonitorInfoW(hmonitor, &mut info.monitorInfo) };
        if !ok.as_bool() {
            continue;
        }
        let device_name = wide_to_string(&info.szDevice);
        let primary = info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0;
        let width = (info.monitorInfo.rcMonitor.right - info.monitorInfo.rcMonitor.left)
            .max(0) as u32;
        let height = (info.monitorInfo.rcMonitor.bottom - info.monitorInfo.rcMonitor.top)
            .max(0) as u32;

        let mut refresh_rate = 60.0;
        let wide_device = string_to_wide(&device_name);
        let mut devmode = DEVMODEW::default();
        devmode.dmSize = std::mem::size_of::<DEVMODEW>() as u16;
        let mode_ok = unsafe {
            EnumDisplaySettingsW(
                PCWSTR(wide_device.as_ptr()),
                ENUM_CURRENT_SETTINGS,
                &mut devmode,
            )
        };
        if mode_ok.as_bool() && devmode.dmDisplayFrequency > 1 {
            refresh_rate = devmode.dmDisplayFrequency as f64;
        }

        let description = physical_monitor_description(hmonitor).unwrap_or_default();

        entries.push(MonitorEntry {
            hmonitor,
            device_name,
            description,
            primary,
            width,
            height,
            refresh_rate,
        });
    }
    entries.sort_by_key(|entry| !entry.primary);
    entries
}

fn open_physical_monitors(hmonitor: HMONITOR) -> Option<Vec<PHYSICAL_MONITOR>> {
    let mut count: u32 = 0;
    unsafe {
        GetNumberOfPhysicalMonitorsFromHMONITOR(hmonitor, &mut count).ok()?;
    }
    if count == 0 || count > 8 {
        return None;
    }
    let mut monitors = vec![PHYSICAL_MONITOR::default(); count as usize];
    if unsafe { GetPhysicalMonitorsFromHMONITOR(hmonitor, &mut monitors) }.is_err() {
        return None;
    }
    Some(monitors)
}

fn close_physical_monitors(monitors: &[PHYSICAL_MONITOR]) {
    unsafe {
        for monitor in monitors {
            let _ = DestroyPhysicalMonitor(monitor.hPhysicalMonitor);
        }
    }
}

fn physical_monitor_description(hmonitor: HMONITOR) -> Option<String> {
    let monitors = open_physical_monitors(hmonitor)?;
    let description = monitors
        .first()
        .map(|m| {
            // PHYSICAL_MONITOR is a packed struct, so its array field must be
            // copied out before taking a reference to it.
            let raw = m.szPhysicalMonitorDescription;
            wide_to_string(&raw)
        })
        .filter(|s| !s.trim().is_empty());
    close_physical_monitors(&monitors);
    description
}

fn brightness_range(hmonitor: HMONITOR) -> Option<(u32, u32, u32)> {
    let monitors = open_physical_monitors(hmonitor)?;
    let mut result = None;
    let mut min = 0u32;
    let mut current = 0u32;
    let mut max = 0u32;
    for monitor in &monitors {
        let ok = unsafe {
            GetMonitorBrightness(monitor.hPhysicalMonitor, &mut min, &mut current, &mut max)
        };
        if ok != 0 && max > min {
            result = Some((min, current, max));
            break;
        }
    }
    close_physical_monitors(&monitors);
    result
}

fn set_hardware_brightness_percent(hmonitor: HMONITOR, value: f64) -> AppResult<()> {
    let Some((min, _, max)) = brightness_range(hmonitor) else {
        return Err(AppError::unsupported(
            "This monitor does not expose DDC/CI brightness.",
        ));
    };
    let target = min + ((max - min) as f64 * value.clamp(0.0, 100.0) / 100.0).round() as u32;
    set_hardware_brightness_absolute(hmonitor, target)
}

fn set_hardware_brightness_absolute(hmonitor: HMONITOR, target: u32) -> AppResult<()> {
    let monitors = open_physical_monitors(hmonitor)
        .ok_or_else(|| AppError::system("Unable to open the physical monitor."))?;
    let mut first_error = None;
    for monitor in &monitors {
        let ok = unsafe { SetMonitorBrightness(monitor.hPhysicalMonitor, target) };
        if ok == 0 && first_error.is_none() {
            first_error = Some(AppError::system("The monitor rejected the brightness change."));
        }
    }
    close_physical_monitors(&monitors);
    match first_error {
        Some(err) => Err(err),
        None => Ok(()),
    }
}

fn with_display_dc<T>(device_name: &str, f: impl FnOnce(HDC) -> T) -> Option<T> {
    let wide = string_to_wide(device_name);
    let dc = unsafe { CreateDCW(PCWSTR::null(), PCWSTR(wide.as_ptr()), PCWSTR::null(), None) };
    if dc.is_invalid() {
        return None;
    }
    let result = f(dc);
    unsafe {
        let _ = DeleteDC(dc);
    }
    Some(result)
}

fn read_gamma_ramp(dc: HDC) -> Option<[u16; GAMMA_RAMP_BYTES]> {
    let mut ramp = [0u16; GAMMA_RAMP_BYTES];
    let ok = unsafe { GetDeviceGammaRamp(dc, ramp.as_mut_ptr() as *mut c_void) };
    if ok.as_bool() {
        Some(ramp)
    } else {
        None
    }
}

fn write_gamma_ramp(dc: HDC, ramp: &[u16; GAMMA_RAMP_BYTES]) -> AppResult<()> {
    let ok = unsafe { SetDeviceGammaRamp(dc, ramp.as_ptr() as *const c_void) };
    if ok.as_bool() {
        Ok(())
    } else {
        Err(AppError::system(
            "Windows rejected the gamma ramp (some HDR or driver configurations disallow it).",
        ))
    }
}

fn ramp_from_config(
    config: &ColorConfig,
    override_brightness: Option<f64>,
) -> [u16; GAMMA_RAMP_BYTES] {
    let mut effective = config.clamped();
    if let Some(brightness) = override_brightness {
        effective.brightness = brightness;
    }
    let (red, green, blue) = build_transfer_tables(&effective);
    let mut ramp = [0u16; GAMMA_RAMP_BYTES];
    for i in 0..GAMMA_RAMP_LEN {
        ramp[i] = (red[i].clamp(0.0, 1.0) * 65535.0).round() as u16;
        ramp[GAMMA_RAMP_LEN + i] = (green[i].clamp(0.0, 1.0) * 65535.0).round() as u16;
        ramp[GAMMA_RAMP_LEN * 2 + i] = (blue[i].clamp(0.0, 1.0) * 65535.0).round() as u16;
    }
    ramp
}

fn identity_ramp() -> [u16; GAMMA_RAMP_BYTES] {
    let identity = identity_table();
    let mut ramp = [0u16; GAMMA_RAMP_BYTES];
    for i in 0..GAMMA_RAMP_LEN {
        let value = (identity[i] * 65535.0).round() as u16;
        ramp[i] = value;
        ramp[GAMMA_RAMP_LEN + i] = value;
        ramp[GAMMA_RAMP_LEN * 2 + i] = value;
    }
    ramp
}

impl DisplayAdapter for WindowsDisplayAdapter {
    fn platform(&self) -> &'static str {
        "windows"
    }

    fn get_displays(&self) -> AppResult<Vec<DisplayInfo>> {
        let monitors = enumerate_monitors();
        let mut displays = Vec::with_capacity(monitors.len());
        for (index, monitor) in monitors.iter().enumerate() {
            let hardware_brightness = brightness_range(monitor.hmonitor).is_some();
            let caps = self.capabilities_for(hardware_brightness);
            let safe_id = monitor
                .device_name
                .trim_start_matches("\\\\.\\")
                .replace('\\', "-");
            let name = if monitor.description.trim().is_empty() {
                format!("Display {index}")
            } else {
                monitor.description.clone()
            };
            displays.push(DisplayInfo {
                id: format!("win-{safe_id}"),
                platform_id: monitor.device_name.clone(),
                name,
                model: monitor.device_name.clone(),
                display_type: "external".to_string(),
                is_primary: monitor.primary,
                resolution: Resolution {
                    width: monitor.width,
                    height: monitor.height,
                },
                refresh_rate: monitor.refresh_rate,
                scale_factor: 1.0,
                capabilities: caps,
                connected: true,
            });
        }
        Ok(displays)
    }

    fn capabilities(&self) -> DisplayCapabilities {
        self.capabilities_for(false)
    }

    fn apply(&self, platform_id: &str, config: &ColorConfig) -> AppResult<()> {
        let monitors = enumerate_monitors();
        let monitor = monitors
            .iter()
            .find(|entry| entry.device_name == platform_id)
            .ok_or_else(|| AppError::device_not_found("This display is no longer connected."))?;

        let hardware = brightness_range(monitor.hmonitor);

        let applied = with_display_dc(&monitor.device_name, |dc| {
            let already_captured = self.lock_originals().contains_key(platform_id);
            if !already_captured {
                let Some(ramp) = read_gamma_ramp(dc) else {
                    return Err(AppError::system(
                        "Could not read the original gamma ramp; refusing to modify this display.",
                    ));
                };
                let brightness = hardware.map(|(_, current, _)| current);
                self.lock_originals().insert(
                    platform_id.to_string(),
                    OriginalState { ramp, brightness },
                );
            }

            if hardware.is_some() {
                set_hardware_brightness_percent(monitor.hmonitor, config.brightness)?;
            }

            let ramp = ramp_from_config(
                config,
                if hardware.is_some() {
                    Some(100.0)
                } else {
                    Some(config.brightness)
                },
            );
            write_gamma_ramp(dc, &ramp)
        });

        match applied {
            Some(result) => result,
            None => Err(AppError::system(
                "Unable to open the display device context.",
            )),
        }
    }

    fn restore(&self, platform_id: &str) -> AppResult<()> {
        let original = self.lock_originals().remove(platform_id);
        let Some(original) = original else {
            return Ok(());
        };
        let monitor = enumerate_monitors()
            .into_iter()
            .find(|entry| entry.device_name == platform_id);
        if let Some(monitor) = &monitor {
            if let Some(result) =
                with_display_dc(&monitor.device_name, |dc| write_gamma_ramp(dc, &original.ramp))
            {
                result.map_err(|e| AppError::restore(e.message))?;
            }
            if let Some(brightness) = original.brightness {
                let _ = set_hardware_brightness_absolute(monitor.hmonitor, brightness);
            }
        }
        Ok(())
    }

    fn restore_all(&self) -> AppResult<()> {
        let originals: Vec<(String, OriginalState)> = {
            let mut guard = self.lock_originals();
            guard.drain().collect()
        };
        let monitors = enumerate_monitors();
        let mut first_error = None;
        for (device_name, original) in originals {
            if let Some(monitor) = monitors.iter().find(|entry| entry.device_name == device_name) {
                if let Some(result) =
                    with_display_dc(&device_name, |dc| write_gamma_ramp(dc, &original.ramp))
                {
                    if let Err(err) = result {
                        if first_error.is_none() {
                            first_error = Some(AppError::restore(err.message));
                        }
                    }
                }
                if let Some(brightness) = original.brightness {
                    let _ = set_hardware_brightness_absolute(monitor.hmonitor, brightness);
                }
            }
        }
        match first_error {
            Some(err) => Err(err),
            None => Ok(()),
        }
    }

    fn emergency_restore(&self) -> AppResult<()> {
        for monitor in enumerate_monitors() {
            if let Some(result) =
                with_display_dc(&monitor.device_name, |dc| write_gamma_ramp(dc, &identity_ramp()))
            {
                let _ = result;
            }
        }
        self.lock_originals().clear();
        Ok(())
    }
}
