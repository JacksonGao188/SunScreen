mod color;
mod commands;
mod display;
mod error;
mod i18n;
mod menu;
mod models;
mod platform;
#[cfg(target_os = "macos")]
mod screen;
mod state;
mod storage;
mod tray;

use tauri::{Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_global_shortcut::ShortcutState;

use state::AppState;
use storage::Database;

/// Keeps App Nap from suspending the process when the main window is hidden
/// to the tray. Without this, macOS may stop JavaScript timers (schedules,
/// break reminders and tray action handlers) while the app still looks alive.
#[cfg(target_os = "macos")]
fn prevent_app_nap() {
    use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};

    let info = NSProcessInfo::processInfo();
    let options = NSActivityOptions::UserInitiatedAllowingIdleSystemSleep
        | NSActivityOptions::AutomaticTerminationDisabled;
    let reason =
        NSString::from_str("SunScreen keeps eye-care automation running in the background.");
    let activity = info.beginActivityWithOptions_reason(options, &reason);
    // The activity must live for the whole process. Leaking the retained
    // object is intentional: there is no point at which it should end.
    std::mem::forget(activity);
}

/// Set when the user closes a fullscreen window. The actual hide happens in
/// the `NSWindowDidExitFullScreenNotification` observer below, i.e. only after
/// macOS has left the fullscreen Space. Hiding earlier leaves a black Space.
#[cfg(target_os = "macos")]
static HIDE_AFTER_FULLSCREEN_EXIT: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// Reads the native fullscreen bit straight from `NSWindow.styleMask`.
/// Tauri's `is_fullscreen()` is updated at the start of the transition, which
/// is too early to decide whether the window is still inside a fullscreen
/// Space.
#[cfg(target_os = "macos")]
fn is_native_fullscreen(window: &tauri::WebviewWindow) -> bool {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;

    let Ok(ns_window) = window.ns_window() else {
        return false;
    };
    unsafe {
        let mask: u64 = msg_send![ns_window as *mut AnyObject, styleMask];
        mask & (1 << 14) != 0
    }
}

/// Observes the main window leaving native fullscreen. `is_fullscreen()` on
/// the Tauri window flips as soon as the transition starts, so it cannot tell
/// us when it is safe to hide the window.
#[cfg(target_os = "macos")]
fn install_fullscreen_exit_observer(window: &tauri::WebviewWindow) {
    use block2::RcBlock;
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject};

    let Ok(ns_window) = window.ns_window() else {
        return;
    };
    let window = window.clone();

    unsafe {
        let Some(center_class) = AnyClass::get(c"NSNotificationCenter") else {
            return;
        };
        let center: *mut AnyObject = msg_send![center_class, defaultCenter];
        let Some(name_class) = AnyClass::get(c"NSString") else {
            return;
        };
        let name: *mut AnyObject = msg_send![
            name_class,
            stringWithUTF8String: c"NSWindowDidExitFullScreenNotification".as_ptr()
        ];

        let block = RcBlock::new(move |_notification: *mut AnyObject| {
            if HIDE_AFTER_FULLSCREEN_EXIT.swap(false, std::sync::atomic::Ordering::SeqCst) {
                let _ = window.hide();
                crate::tray::set_tray_only(window.app_handle(), true);
            }
        });
        let observer: *mut AnyObject = msg_send![
            center,
            addObserverForName: name,
            object: ns_window as *mut AnyObject,
            queue: std::ptr::null_mut::<AnyObject>(),
            usingBlock: &*block
        ];
        // The notification center and this observer live for the process.
        if let Some(observer) = objc2::rc::Retained::retain(observer) {
            std::mem::forget(observer);
        }
        std::mem::forget(block);
    }
}

/// Restore every display this process has modified. Safe to call repeatedly.
pub fn restore_displays(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        let restored = match state.adapter.restore_all() {
            Ok(()) => true,
            Err(err) => {
                eprintln!("[sunscreen] restore failed: {err}; trying emergency reset");
                // Last resort: reset the system's color tables so a failed
                // restore never leaves the user with a tinted screen.
                state.adapter.emergency_restore().is_ok()
            }
        };
        if restored {
            let _ = state.db.mark_all_recoveries_restored();
        }
    }
}

pub fn restore_and_exit(app: &tauri::AppHandle) {
    restore_displays(app);
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(
            |app, _args, _cwd| {
                // Bring the existing window forward instead of starting a
                // second instance that would fight over display state.
                tray::show_main(app);
            },
        ));
    }
    let builder = builder
        .on_menu_event(|app, event| {
            if event.id().as_ref() == "app:settings" {
                tray::show_main(app);
                let _ = app.emit("app-menu-action", "settings");
            }
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        let _ = app.emit("shortcut-action", shortcut.into_string());
                    }
                })
                .build(),
        )
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let db = Database::open(&data_dir)?;
            let adapter = platform::create_adapter();

            // Crash recovery: if a previous run left active recovery records,
            // the screen may still carry our transfer tables. Reset to the
            // system's ColorSync defaults only when the user allows it.
            let pending = !db.list_active_recoveries()?.is_empty();
            if pending {
                let auto_restore = db
                    .get_setting("auto_restore")?
                    .map(|value| value != "false")
                    .unwrap_or(true);
                if auto_restore {
                    let _ = adapter.emergency_restore();
                }
                db.mark_all_recoveries_restored()?;
            }

            if let Err(err) = db.auto_backup(&data_dir) {
                eprintln!("[sunscreen] automatic backup skipped: {err}");
            }

            let language = db
                .get_setting("language")?
                .unwrap_or_else(|| "zh-CN".to_string());
            match menu::build_app_menu(app.handle(), &language) {
                Ok(menu) => {
                    if let Err(err) = app.set_menu(menu) {
                        eprintln!("[sunscreen] failed to install app menu: {err}");
                    }
                }
                Err(err) => eprintln!("[sunscreen] failed to build app menu: {err}"),
            }

            adapter.install_watcher(app.handle());

            if let Err(err) =
                tray::setup_tray(app.handle(), &db, adapter.screen_capture_supported())
            {
                eprintln!("[sunscreen] failed to create tray icon: {err}");
            }

            app.manage(AppState { db, adapter });

            #[cfg(target_os = "macos")]
            prevent_app_nap();

            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "macos")]
                install_fullscreen_exit_observer(&window);

                let handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        let minimize = handle
                            .try_state::<AppState>()
                            .and_then(|state| {
                                state
                                    .db
                                    .get_setting("minimize_to_tray")
                                    .ok()
                                    .flatten()
                            })
                            .map(|value| value == "true")
                            .unwrap_or(true);
                        if minimize {
                            api.prevent_close();
                            if let Some(window) = handle.get_webview_window("main") {
                                // Hiding a native-fullscreen window leaves an
                                // empty black Space behind on macOS. Request
                                // the fullscreen exit now and let the
                                // NSWindowDidExitFullScreen observer hide the
                                // window only after the Space is gone.
                                #[cfg(target_os = "macos")]
                                if is_native_fullscreen(&window)
                                    || window.is_fullscreen().unwrap_or(false)
                                {
                                    HIDE_AFTER_FULLSCREEN_EXIT
                                        .store(true, std::sync::atomic::Ordering::SeqCst);
                                    if window.set_fullscreen(false).is_ok() {
                                        let fallback = window.clone();
                                        std::thread::spawn(move || {
                                            std::thread::sleep(std::time::Duration::from_millis(
                                                1_500,
                                            ));
                                            if HIDE_AFTER_FULLSCREEN_EXIT
                                                .swap(false, std::sync::atomic::Ordering::SeqCst)
                                            {
                                                let _ = fallback.hide();
                                                crate::tray::set_tray_only(
                                                    fallback.app_handle(),
                                                    true,
                                                );
                                            }
                                        });
                                        return;
                                    }
                                    HIDE_AFTER_FULLSCREEN_EXIT
                                        .store(false, std::sync::atomic::Ordering::SeqCst);
                                }
                                let _ = window.hide();
                                #[cfg(target_os = "macos")]
                                crate::tray::set_tray_only(&handle, true);
                            }
                        } else {
                            api.prevent_close();
                            restore_and_exit(&handle);
                        }
                    }
                });
            }

            let state = app.state::<AppState>();
            commands::shortcuts::register_startup_shortcuts(app.handle(), &state.db);

            if std::env::args().any(|arg| arg == "--minimized") {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                    #[cfg(target_os = "macos")]
                    tray::set_tray_only(app.handle(), true);
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::display::get_displays,
            commands::display::get_display_capabilities,
            commands::display::apply_display_state,
            commands::display::preview_display_state,
            commands::display::reset_display,
            commands::display::restore_all_displays,
            commands::display::reset_all_displays,
            commands::display::get_display_settings,
            commands::display::get_recovery_states,
            commands::display::check_screen_capture_permission,
            commands::display::request_screen_capture_permission,
            commands::display::open_screen_capture_settings,
            commands::display::sample_screen,
            commands::display::apply_display_brightness,
            commands::breaks::open_break_overlay_windows,
            commands::breaks::close_break_overlay_windows,
            commands::presets::list_presets,
            commands::presets::create_preset,
            commands::presets::update_preset,
            commands::presets::delete_preset,
            commands::presets::duplicate_preset,
            commands::schedules::list_schedules,
            commands::schedules::create_schedule,
            commands::schedules::update_schedule,
            commands::schedules::delete_schedule,
            commands::settings::get_settings,
            commands::settings::set_setting,
            commands::settings::get_app_info,
            commands::settings::update_tray_status,
            commands::settings::refresh_tray,
            commands::settings::refresh_menus,
            commands::location::get_system_location,
            commands::location::open_location_settings,
            commands::usage::log_usage,
            commands::usage::list_usage_logs,
            commands::usage::clear_usage_logs,
            commands::backup::export_backup,
            commands::backup::import_backup,
            commands::backup::reset_all_data,
            commands::shortcuts::register_shortcuts,
            commands::updates::check_update,
            commands::updates::install_update,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build SunScreen");

    builder.run(|app, event| match event {
        RunEvent::ExitRequested { .. } | RunEvent::Exit => restore_displays(app),
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => tray::show_main(app),
        _ => {}
    });
}
