use crate::display::DisplayAdapter;
use crate::storage::Database;

/// Shared application state managed by Tauri.
pub struct AppState {
    pub db: Database,
    pub adapter: Box<dyn DisplayAdapter>,
}
