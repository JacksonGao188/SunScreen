use serde_json::json;
use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::storage::Database;

use crate::i18n::tr;

fn language_of(db: &Database) -> String {
    db.get_setting("language")
        .ok()
        .flatten()
        .unwrap_or_else(|| "zh-CN".to_string())
}

fn enabled_of(db: &Database) -> bool {
    db.get_setting("eye_care_enabled")
        .ok()
        .flatten()
        .as_deref()
        == Some("true")
}

fn tray_labels(language: &str) -> (String, String, String, String) {
    (
        tr(language, "nativeMenu.tray.open", "Open SunScreen"),
        tr(language, "nativeMenu.tray.toggle", "Toggle Eye Care"),
        tr(language, "nativeMenu.tray.presets", "Quick Presets"),
        tr(language, "nativeMenu.tray.quit", "Quit SunScreen"),
    )
}

fn status_label(language: &str, enabled: bool) -> String {
    if enabled {
        tr(
            language,
            "nativeMenu.tray.statusOn",
            "Status: eye care on",
        )
    } else {
        tr(
            language,
            "nativeMenu.tray.statusOff",
            "Status: eye care off",
        )
    }
}

fn tooltip(language: &str, enabled: bool) -> String {
    if enabled {
        tr(
            language,
            "nativeMenu.tray.tooltipOn",
            "SunScreen · Eye care on",
        )
    } else {
        tr(
            language,
            "nativeMenu.tray.tooltipOff",
            "SunScreen · Eye care off",
        )
    }
}

fn preset_label(id: &str, name: &str, language: &str) -> String {
    tr(language, &format!("modes.{id}.name"), name)
}

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Builds the tray menu with labels for the current language and status.
pub fn build_tray_menu(app: &AppHandle, db: &Database) -> tauri::Result<Menu<Wry>> {
    let language = language_of(db);
    build_tray_menu_for_language(app, db, &language)
}

fn build_tray_menu_for_language(
    app: &AppHandle,
    db: &Database,
    language: &str,
) -> tauri::Result<Menu<Wry>> {
    let enabled = enabled_of(db);
    let (show_text, toggle_text, presets_text, quit_text) = tray_labels(language);

    let status_item = MenuItem::with_id(
        app,
        "status",
        status_label(language, enabled),
        false,
        None::<&str>,
    )?;
    let show_item = MenuItem::with_id(app, "show", show_text, true, None::<&str>)?;
    let toggle_item = MenuItem::with_id(app, "toggle", toggle_text, true, None::<&str>)?;

    let presets = db.list_presets().unwrap_or_default();
    let mut preset_items: Vec<MenuItem<Wry>> = Vec::new();
    for preset in &presets {
        let id = format!("preset:{}", preset.id);
        let label = preset_label(&preset.id, &preset.name, language);
        preset_items.push(MenuItem::with_id(app, id, label, true, None::<&str>)?);
    }
    let preset_refs: Vec<&dyn IsMenuItem<Wry>> = preset_items
        .iter()
        .map(|item| item as &dyn IsMenuItem<Wry>)
        .collect();
    let preset_menu = Submenu::with_items(app, presets_text, true, &preset_refs)?;

    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", quit_text, true, None::<&str>)?;

    let items: [&dyn IsMenuItem<Wry>; 6] = [
        &status_item,
        &show_item,
        &toggle_item,
        &preset_menu,
        &separator,
        &quit_item,
    ];
    Menu::with_items(app, &items)
}

/// Rebuilds the tray menu and refreshes its status tooltip in place.
pub fn refresh_tray(app: &AppHandle, db: &Database) -> tauri::Result<()> {
    let language = language_of(db);
    refresh_tray_for_language(app, db, &language)
}

pub fn refresh_tray_for_language(
    app: &AppHandle,
    db: &Database,
    language: &str,
) -> tauri::Result<()> {
    let menu = build_tray_menu_for_language(app, db, language)?;
    if let Some(tray) = app.tray_by_id("main-tray") {
        tray.set_menu(Some(menu))?;
        tray.set_tooltip(Some(tooltip(language, enabled_of(db))))?;
    }
    Ok(())
}

pub fn setup_tray(app: &AppHandle, db: &Database) -> tauri::Result<()> {
    let menu = build_tray_menu(app, db)?;
    let language = language_of(db);
    let enabled = enabled_of(db);

    let _tray = TrayIconBuilder::with_id("main-tray")
        .icon(
            app.default_window_icon()
                .cloned()
                .ok_or_else(|| tauri::Error::AssetNotFound("default window icon".into()))?,
        )
        .tooltip(tooltip(&language, enabled))
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| {
            let id = event.id().as_ref().to_string();
            match id.as_str() {
                "show" => show_main(app),
                "toggle" => {
                    show_main(app);
                    let _ = app.emit("tray-action", json!({ "action": "toggle-eye-care" }));
                }
                "quit" => crate::restore_and_exit(app),
                other if other.starts_with("preset:") => {
                    show_main(app);
                    let preset_id = other.trim_start_matches("preset:").to_string();
                    let _ = app.emit(
                        "tray-action",
                        json!({ "action": "apply-preset", "presetId": preset_id }),
                    );
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if cfg!(target_os = "macos") {
                return;
            }
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}
