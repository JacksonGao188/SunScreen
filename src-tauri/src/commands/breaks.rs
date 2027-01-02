//! Fullscreen break reminder windows.
//!
//! When the fullscreen break reminder is enabled, one fullscreen window is
//! created per connected monitor so the reminder covers every screen the user
//! is looking at. On macOS the windows enter native fullscreen, which switches
//! each display away from any other app's fullscreen Space. The main window
//! keeps the reminder state; overlay windows receive snapshots through Tauri
//! events and send user actions back.

use tauri::{AppHandle, Manager};

use crate::error::{AppError, AppResult};

const OVERLAY_LABEL_PREFIX: &str = "break-overlay-";

#[cfg(desktop)]
fn overlay_labels(app: &AppHandle) -> Vec<String> {
    app.webview_windows()
        .into_keys()
        .filter(|label| label.starts_with(OVERLAY_LABEL_PREFIX))
        .collect()
}

#[cfg(desktop)]
fn position_on_monitor(window: &tauri::WebviewWindow, monitor: &tauri::Monitor) {
    #[cfg(target_os = "macos")]
    {
        // macOS window coordinates are points; monitor positions and sizes are
        // already expressed in the monitor's own backing scale.
        let scale = monitor.scale_factor();
        let position = monitor.position();
        let size = monitor.size();
        let _ = window.set_position(tauri::LogicalPosition::new(
            position.x as f64 / scale,
            position.y as f64 / scale,
        ));
        let _ = window.set_size(tauri::LogicalSize::new(
            size.width as f64 / scale,
            size.height as f64 / scale,
        ));
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window.set_position(*monitor.position());
        let _ = window.set_size(*monitor.size());
    }
}

#[cfg(desktop)]
fn destroy_overlays(app: &AppHandle) {
    let windows = app.webview_windows();
    for (label, window) in windows {
        if !label.starts_with(OVERLAY_LABEL_PREFIX) {
            continue;
        }
        let _ = window.close();
    }
}

#[tauri::command(async)]
pub fn open_break_overlay_windows(
    app: AppHandle,
    remaining: u32,
    break_seconds: u32,
) -> AppResult<usize> {
    #[cfg(desktop)]
    {
        let existing = overlay_labels(&app);
        if !existing.is_empty() {
            return Ok(existing.len());
        }

        let monitors = app.available_monitors().map_err(|err| {
            AppError::system(format!("Failed to enumerate monitors: {err}"))
        })?;
        let monitors = if monitors.is_empty() {
            app.primary_monitor()
                .ok()
                .flatten()
                .into_iter()
                .collect::<Vec<_>>()
        } else {
            monitors
        };
        if monitors.is_empty() {
            return Err(AppError::system(
                "No display is available for the break reminder.",
            ));
        }

        // A borderless fullscreen window from an accessory app may not become
        // key or show above other apps reliably on macOS.
        #[cfg(target_os = "macos")]
        crate::tray::set_tray_only(&app, false);

        let remaining = remaining.max(1);
        let break_seconds = break_seconds.max(20);
        let mut created = 0usize;

        for (index, monitor) in monitors.iter().enumerate() {
            let label = format!("{OVERLAY_LABEL_PREFIX}{index}");
            let url = format!(
                "index.html?break-overlay=1&remaining={remaining}&breakSeconds={break_seconds}"
            );
            let builder = tauri::WebviewWindowBuilder::new(
                &app,
                &label,
                tauri::WebviewUrl::App(url.into()),
            )
            .title("SunScreen")
            .decorations(false)
            .resizable(false)
            .maximizable(false)
            .minimizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .visible(false);

            let window = match builder.build() {
                Ok(window) => window,
                Err(err) => {
                    eprintln!("[sunscreen] failed to create break overlay {label}: {err}");
                    continue;
                }
            };

            #[cfg(target_os = "macos")]
            {
                // AppKit window setup must run on the main thread.
                let ui = window.clone();
                let monitor = monitor.clone();
                let focus = index == 0;
                if app
                    .run_on_main_thread(move || {
                        position_on_monitor(&ui, &monitor);
                        let _ = ui.show();
                        if focus {
                            let _ = ui.set_focus();
                        }
                        // Native fullscreen enters its own Space on this
                        // display, which switches away from any fullscreen app
                        // that was running there.
                        let _ = ui.set_fullscreen(true);
                    })
                    .is_err()
                {
                    continue;
                }
            }

            #[cfg(target_os = "windows")]
            {
                position_on_monitor(&window, monitor);
                let _ = window.show();
                let _ = window.set_fullscreen(true);
                if index == 0 {
                    let _ = window.set_focus();
                }
            }
            #[cfg(not(any(target_os = "macos", target_os = "windows")))]
            {
                position_on_monitor(&window, monitor);
                let _ = window.show();
                if index == 0 {
                    let _ = window.set_focus();
                }
            }
            created += 1;
        }

        if created == 0 {
            return Err(AppError::system(
                "Failed to open the fullscreen break reminder.",
            ));
        }
        Ok(created)
    }
    #[cfg(mobile)]
    {
        let _ = (app, remaining, break_seconds);
        Err(AppError::unsupported(
            "Fullscreen break overlays are not available on this platform.",
        ))
    }
}

#[tauri::command]
pub fn close_break_overlay_windows(app: AppHandle) -> AppResult<()> {
    #[cfg(desktop)]
    {
        let had_overlays = !overlay_labels(&app).is_empty();
        destroy_overlays(&app);

        #[cfg(target_os = "macos")]
        if had_overlays {
            // Return to a tray-only (accessory) app if the main window is
            // hidden, matching the state before the reminder appeared.
            let main_visible = app
                .get_webview_window("main")
                .and_then(|window| window.is_visible().ok())
                .unwrap_or(true);
            if !main_visible {
                crate::tray::set_tray_only(&app, true);
            }
        }
        let _ = had_overlays;
    }
    #[cfg(mobile)]
    {
        let _ = app;
    }
    Ok(())
}
