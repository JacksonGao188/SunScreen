//! Localized application menu (the top system menu bar on macOS, the window
//! menu on Windows). Rebuilt whenever the UI language changes.

use tauri::menu::{
    AboutMetadata, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu,
};
use tauri::{AppHandle, Wry};

use crate::i18n::tr;

fn about_metadata(app: &AppHandle) -> AboutMetadata<'_> {
    AboutMetadata {
        name: Some("SunScreen".to_string()),
        version: Some(app.package_info().version.to_string()),
        copyright: Some("© 2026 SunScreen".to_string()),
        ..Default::default()
    }
}

pub fn build_app_menu(app: &AppHandle, language: &str) -> tauri::Result<Menu<Wry>> {
    let file = tr(language, "nativeMenu.file", "File");
    let edit = tr(language, "nativeMenu.edit", "Edit");
    let view = tr(language, "nativeMenu.view", "View");
    let window = tr(language, "nativeMenu.window", "Window");
    let help = tr(language, "nativeMenu.help", "Help");
    let undo = tr(language, "nativeMenu.undo", "Undo");
    let redo = tr(language, "nativeMenu.redo", "Redo");
    let cut = tr(language, "nativeMenu.cut", "Cut");
    let copy = tr(language, "nativeMenu.copy", "Copy");
    let paste = tr(language, "nativeMenu.paste", "Paste");
    let select_all = tr(language, "nativeMenu.selectAll", "Select All");
    let fullscreen = tr(language, "nativeMenu.fullscreen", "Enter Full Screen");
    let minimize = tr(language, "nativeMenu.minimize", "Minimize");
    let maximize = if cfg!(target_os = "macos") {
        tr(language, "nativeMenu.zoom", "Zoom")
    } else {
        tr(language, "nativeMenu.maximize", "Maximize")
    };
    let close_window = tr(language, "nativeMenu.closeWindow", "Close Window");
    let about_app = tr(language, "nativeMenu.aboutApp", "About SunScreen");
    #[cfg(target_os = "macos")]
    let services = tr(language, "nativeMenu.services", "Services");
    #[cfg(target_os = "macos")]
    let hide_app = tr(language, "nativeMenu.hideApp", "Hide SunScreen");
    #[cfg(target_os = "macos")]
    let hide_others = tr(language, "nativeMenu.hideOthers", "Hide Others");
    #[cfg(target_os = "macos")]
    let show_all = tr(language, "nativeMenu.showAll", "Show All");
    let quit = tr(language, "nativeMenu.quit", "Quit SunScreen");
    let open_settings = tr(language, "nativeMenu.openSettings", "Open Settings…");

    #[cfg(target_os = "macos")]
    let app_menu = Submenu::with_items(
        app,
        "SunScreen",
        true,
        &[
            &PredefinedMenuItem::about(app, Some(&about_app), Some(about_metadata(app)))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, Some(&services))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some(&hide_app))?,
            &PredefinedMenuItem::hide_others(app, Some(&hide_others))?,
            &PredefinedMenuItem::show_all(app, Some(&show_all))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some(&quit))?,
        ],
    )?;

    #[cfg(target_os = "macos")]
    let file_menu = Submenu::with_items(
        app,
        &file,
        true,
        &[&PredefinedMenuItem::close_window(
            app,
            Some(&close_window),
        )?],
    )?;
    #[cfg(not(target_os = "macos"))]
    let file_menu = Submenu::with_items(
        app,
        &file,
        true,
        &[
            &PredefinedMenuItem::close_window(app, Some(&close_window))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some(&quit))?,
        ],
    )?;

    let edit_menu = Submenu::with_items(
        app,
        &edit,
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(&undo))?,
            &PredefinedMenuItem::redo(app, Some(&redo))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some(&cut))?,
            &PredefinedMenuItem::copy(app, Some(&copy))?,
            &PredefinedMenuItem::paste(app, Some(&paste))?,
            &PredefinedMenuItem::select_all(app, Some(&select_all))?,
        ],
    )?;

    let view_menu = Submenu::with_items(
        app,
        &view,
        true,
        &[&PredefinedMenuItem::fullscreen(app, Some(&fullscreen))?],
    )?;

    let window_menu = Submenu::with_items(
        app,
        &window,
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(&minimize))?,
            &PredefinedMenuItem::maximize(app, Some(&maximize))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some(&close_window))?,
        ],
    )?;

    let settings_item = MenuItem::with_id(
        app,
        "app:settings",
        &open_settings,
        true,
        None::<&str>,
    )?;

    #[cfg(target_os = "macos")]
    let help_menu = Submenu::with_items(app, &help, true, &[&settings_item])?;
    #[cfg(not(target_os = "macos"))]
    let help_menu = Submenu::with_items(
        app,
        &help,
        true,
        &[
            &PredefinedMenuItem::about(
                app,
                Some(&about_app),
                Some(about_metadata(app)),
            )?,
            &settings_item,
        ],
    )?;

    #[cfg(target_os = "macos")]
    let items: Vec<&dyn IsMenuItem<Wry>> = vec![
        &app_menu,
        &file_menu,
        &edit_menu,
        &view_menu,
        &window_menu,
        &help_menu,
    ];
    #[cfg(not(target_os = "macos"))]
    let items: Vec<&dyn IsMenuItem<Wry>> = vec![
        &file_menu,
        &edit_menu,
        &view_menu,
        &window_menu,
        &help_menu,
    ];

    Menu::with_items(app, &items)
}
