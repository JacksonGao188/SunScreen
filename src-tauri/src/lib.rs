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

            if let Some(window) = app.get_webview_window("main") {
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
                                let _ = window.hide();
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
            commands::updates::open_update_page,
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
