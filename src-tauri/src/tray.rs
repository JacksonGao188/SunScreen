use serde_json::json;
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::models::{ColorConfig, Preset};
use crate::state::AppState;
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

fn smart_brightness_enabled(db: &Database) -> bool {
    db.get_setting("smart_brightness")
        .ok()
        .flatten()
        .as_deref()
        == Some("true")
}

fn tray_labels(language: &str) -> (String, String, String, String, String) {
    (
        tr(language, "nativeMenu.tray.open", "Open SunScreen"),
        tr(language, "nativeMenu.tray.toggle", "Toggle Eye Care"),
        tr(language, "nativeMenu.tray.presets", "Quick Presets"),
        tr(
            language,
            "nativeMenu.tray.smartBrightness",
            "Smart Brightness",
        ),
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

/// Two configs are considered the same preset when every parameter matches.
/// SQLite stores values as REAL, so a tiny tolerance absorbs round-trips.
fn config_matches(a: &ColorConfig, b: &ColorConfig) -> bool {
    const EPSILON: f64 = 0.05;
    a.color_temperature == b.color_temperature
        && (a.brightness - b.brightness).abs() <= EPSILON
        && (a.red - b.red).abs() <= EPSILON
        && (a.green - b.green).abs() <= EPSILON
        && (a.blue - b.blue).abs() <= EPSILON
        && (a.gamma - b.gamma).abs() <= EPSILON
        && (a.saturation - b.saturation).abs() <= EPSILON
        && (a.contrast - b.contrast).abs() <= EPSILON
}

/// Finds the preset that matches what is currently applied to the active
/// display, so the tray can show a checkmark next to it. Manual slider edits
/// no longer match any preset and therefore leave every entry unchecked.
fn active_preset_id(db: &Database, presets: &[Preset]) -> Option<String> {
    if !enabled_of(db) {
        return None;
    }
    let settings = db.list_display_settings().ok()?;
    let active_display = db
        .get_setting("active_display")
        .ok()
        .flatten()
        .filter(|id| !id.is_empty());
    let current = active_display
        .and_then(|id| settings.iter().find(|item| item.display_id == id).cloned())
        .or_else(|| settings.first().cloned())?;
    let config = current.config();
    let preferred = db.get_setting("active_preset_id").ok().flatten();

    let mut fallback = None;
    for preset in presets {
        if config_matches(&preset.config, &config) {
            if preferred.as_deref() == Some(preset.id.as_str()) {
                return Some(preset.id.clone());
            }
            if fallback.is_none() {
                fallback = Some(preset.id.clone());
            }
        }
    }
    fallback
}

pub fn show_main(app: &AppHandle) {
    // Restore the Dock icon and the app menu before ordering the window front.
    // An accessory app cannot reliably become key, so switch first.
    #[cfg(target_os = "macos")]
    set_tray_only(app, false);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Builds the tray menu with labels for the current language and status.
pub fn build_tray_menu(
    app: &AppHandle,
    db: &Database,
    smart_supported: bool,
) -> tauri::Result<Menu<Wry>> {
    let language = language_of(db);
    build_tray_menu_for_language(app, db, &language, smart_supported)
}

fn build_tray_menu_for_language(
    app: &AppHandle,
    db: &Database,
    language: &str,
    smart_supported: bool,
) -> tauri::Result<Menu<Wry>> {
    let enabled = enabled_of(db);
    let (show_text, toggle_text, presets_text, smart_text, quit_text) =
        tray_labels(language);

    let status_item = MenuItem::with_id(
        app,
        "status",
        status_label(language, enabled),
        false,
        None::<&str>,
    )?;
    let show_item = MenuItem::with_id(app, "show", show_text, true, None::<&str>)?;
    let toggle_item = MenuItem::with_id(app, "toggle", toggle_text, true, None::<&str>)?;
    let smart_item = if smart_supported {
        Some(CheckMenuItem::with_id(
            app,
            "smart-brightness",
            smart_text,
            true,
            smart_brightness_enabled(db),
            None::<&str>,
        )?)
    } else {
        None
    };

    let presets = db.list_presets().unwrap_or_default();
    let active_id = active_preset_id(db, &presets);
    // Custom presets follow the built-in ones, separated by a divider so the
    // user's own modes are easy to spot. Nothing is rendered for empty groups.
    let custom_start = presets
        .iter()
        .position(|preset| !preset.is_system)
        .unwrap_or(presets.len());

    let mut preset_items: Vec<CheckMenuItem<Wry>> = Vec::new();
    for preset in &presets {
        let id = format!("preset:{}", preset.id);
        let label = preset_label(&preset.id, &preset.name, language);
        let checked = active_id.as_deref() == Some(preset.id.as_str());
        preset_items.push(CheckMenuItem::with_id(
            app,
            id,
            label,
            true,
            checked,
            None::<&str>,
        )?);
    }

    let custom_separator = if custom_start > 0 && custom_start < presets.len() {
        Some(PredefinedMenuItem::separator(app)?)
    } else {
        None
    };

    let mut preset_refs: Vec<&dyn IsMenuItem<Wry>> = Vec::new();
    for (index, item) in preset_items.iter().enumerate() {
        if index == custom_start {
            if let Some(separator) = &custom_separator {
                preset_refs.push(separator);
            }
        }
        preset_refs.push(item);
    }

    let preset_menu = if preset_items.is_empty() {
        None
    } else {
        Some(Submenu::with_items(
            app,
            presets_text,
            true,
            &preset_refs,
        )?)
    };

    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", quit_text, true, None::<&str>)?;

    let mut items: Vec<&dyn IsMenuItem<Wry>> = vec![&status_item, &show_item, &toggle_item];
    if let Some(item) = &smart_item {
        items.push(item);
    }
    if let Some(menu) = &preset_menu {
        items.push(menu);
    }
    items.push(&separator);
    items.push(&quit_item);

    Menu::with_items(app, &items)
}

#[cfg(target_os = "macos")]
fn tray_icon() -> tauri::Result<Image<'static>> {
    // Template image: macOS tints it to match the menu bar (white on dark).
    Image::from_bytes(include_bytes!("../icons/tray-template.png"))
}

#[cfg(not(target_os = "macos"))]
fn tray_icon() -> tauri::Result<Image<'static>> {
    Image::from_bytes(include_bytes!("../icons/tray.png"))
}

/// Switches between a normal Dock app and a menu-bar-only (accessory) app.
///
/// macOS refuses to open a regular app's status item menu over another app's
/// fullscreen Space: the menu flashes and closes, and its tracking loop leaves
/// the system menu bar unresponsive. Accessory apps are allowed to show their
/// menu there, so the app becomes accessory while its main window is hidden in
/// the tray and returns to regular as soon as the window is shown again.
#[cfg(target_os = "macos")]
pub fn set_tray_only(app: &AppHandle, tray_only: bool) {
    let policy = if tray_only {
        tauri::ActivationPolicy::Accessory
    } else {
        tauri::ActivationPolicy::Regular
    };
    if let Err(err) = app.set_activation_policy(policy) {
        eprintln!("[sunscreen] failed to set activation policy: {err}");
    }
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
    let smart_supported = app
        .try_state::<AppState>()
        .map(|state| state.adapter.screen_capture_supported())
        .unwrap_or(false);
    let menu = build_tray_menu_for_language(app, db, language, smart_supported)?;
    if let Some(tray) = app.tray_by_id("main-tray") {
        tray.set_menu(Some(menu))?;
        tray.set_tooltip(Some(tooltip(language, enabled_of(db))))?;
    }
    Ok(())
}

pub fn setup_tray(
    app: &AppHandle,
    db: &Database,
    smart_supported: bool,
) -> tauri::Result<()> {
    let menu = build_tray_menu(app, db, smart_supported)?;
    let language = language_of(db);
    let enabled = enabled_of(db);

    let builder = TrayIconBuilder::with_id("main-tray")
        .tooltip(tooltip(&language, enabled))
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"));

    #[cfg(target_os = "macos")]
    let builder = builder.icon_templated(tray_icon()?);
    #[cfg(not(target_os = "macos"))]
    let builder = builder.icon(tray_icon()?);

    let _tray = builder
        .on_menu_event(|app, event| {
            let id = event.id().as_ref().to_string();
            match id.as_str() {
                // Only the explicit "open" item brings the window back.
                // Other actions run in the background so a window the user
                // closed to the tray stays hidden.
                "show" => show_main(app),
                "toggle" => {
                    let _ = app.emit("tray-action", json!({ "action": "toggle-eye-care" }));
                }
                "smart-brightness" => {
                    let _ = app.emit(
                        "tray-action",
                        json!({ "action": "toggle-smart-brightness" }),
                    );
                }
                "quit" => crate::restore_and_exit(app),
                other if other.starts_with("preset:") => {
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
