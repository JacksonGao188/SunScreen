//! Native platform adapters.

use crate::display::DisplayAdapter;

#[cfg(target_os = "macos")]
pub mod location;
#[cfg(target_os = "macos")]
pub mod macos;
#[cfg(target_os = "windows")]
pub mod windows;
#[cfg(target_os = "ios")]
pub mod ios;
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "ios")))]
pub mod fallback;

pub fn create_adapter() -> Box<dyn DisplayAdapter> {
    #[cfg(target_os = "macos")]
    {
        Box::new(macos::MacDisplayAdapter::new())
    }
    #[cfg(target_os = "windows")]
    {
        Box::new(windows::WindowsDisplayAdapter::new())
    }
    #[cfg(target_os = "ios")]
    {
        Box::new(ios::IpadDisplayAdapter::new())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "ios")))]
    {
        Box::new(fallback::FallbackAdapter::new())
    }
}
