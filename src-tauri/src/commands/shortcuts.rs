use std::collections::HashMap;
use std::str::FromStr;

use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

use crate::models::{ShortcutDef, ShortcutResult};
use crate::storage::Database;

fn register_all(app: &AppHandle, shortcuts: &[ShortcutDef]) -> Vec<ShortcutResult> {
    let manager = app.global_shortcut();
    let _ = manager.unregister_all();

    let mut results = Vec::with_capacity(shortcuts.len());
    // Keyed by the parsed hotkey id so equivalent accelerators (for example
    // `Cmd+Shift+E` and `CmdOrCtrl+Shift+E` on macOS, or `Ctrl` and
    // `CmdOrCtrl` on Windows) are recognized as the same shortcut.
    let mut seen: HashMap<u32, String> = HashMap::new();

    for def in shortcuts {
        let accelerator = def.accelerator.trim().to_string();
        if !def.enabled || accelerator.is_empty() {
            results.push(ShortcutResult {
                action: def.action.clone(),
                accelerator,
                success: true,
                error: None,
            });
            continue;
        }

        let shortcut = match Shortcut::from_str(&accelerator) {
            Ok(shortcut) => shortcut,
            Err(err) => {
                results.push(ShortcutResult {
                    action: def.action.clone(),
                    accelerator,
                    success: false,
                    error: Some(format!("Invalid shortcut: {err}")),
                });
                continue;
            }
        };

        if let Some(existing) = seen.get(&shortcut.id()) {
            results.push(ShortcutResult {
                action: def.action.clone(),
                accelerator,
                success: false,
                error: Some(format!("Conflicts with another action ({existing}).")),
            });
            continue;
        }
        seen.insert(shortcut.id(), def.action.clone());

        let result = match manager.register(shortcut) {
            Ok(()) => ShortcutResult {
                action: def.action.clone(),
                accelerator,
                success: true,
                error: None,
            },
            Err(err) => ShortcutResult {
                action: def.action.clone(),
                accelerator,
                success: false,
                error: Some(format!(
                    "The system rejected this shortcut (it may be used by another app): {err}"
                )),
            },
        };
        results.push(result);
    }

    results
}

#[tauri::command]
pub fn register_shortcuts(app: AppHandle, shortcuts: Vec<ShortcutDef>) -> Vec<ShortcutResult> {
    register_all(&app, &shortcuts)
}

pub fn register_startup_shortcuts(app: &AppHandle, db: &Database) {
    let defs = db
        .get_setting("shortcuts")
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<ShortcutDef>>(&raw).ok())
        .unwrap_or_default();
    if defs.is_empty() {
        return;
    }
    for result in register_all(app, &defs) {
        if !result.success {
            eprintln!(
                "[sunscreen] shortcut {} ({}) not registered: {:?}",
                result.action, result.accelerator, result.error
            );
        }
    }
}
