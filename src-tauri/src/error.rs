use serde::Serialize;
use std::fmt;

/// Stable, machine-readable error codes shared with the frontend.
pub mod codes {
    #![allow(dead_code)]
    pub const UNSUPPORTED: &str = "UNSUPPORTED";
    pub const DEVICE_NOT_FOUND: &str = "DEVICE_NOT_FOUND";
    pub const PERMISSION_DENIED: &str = "PERMISSION_DENIED";
    pub const DEVICE_DISCONNECTED: &str = "DEVICE_DISCONNECTED";
    pub const INVALID_PARAMETER: &str = "INVALID_PARAMETER";
    pub const SYSTEM_API_ERROR: &str = "SYSTEM_API_ERROR";
    pub const RESTORE_FAILED: &str = "RESTORE_FAILED";
    pub const DATABASE_ERROR: &str = "DATABASE_ERROR";
    pub const INPUT_OUTPUT_ERROR: &str = "INPUT_OUTPUT_ERROR";
    pub const NOT_FOUND: &str = "NOT_FOUND";
    pub const CONFLICT: &str = "CONFLICT";
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl AppError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }

    pub fn unsupported(message: impl Into<String>) -> Self {
        Self::new(codes::UNSUPPORTED, message)
    }

    pub fn device_not_found(message: impl Into<String>) -> Self {
        Self::new(codes::DEVICE_NOT_FOUND, message)
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new(codes::INVALID_PARAMETER, message)
    }

    pub fn system(message: impl Into<String>) -> Self {
        Self::new(codes::SYSTEM_API_ERROR, message)
    }

    pub fn permission_denied(message: impl Into<String>) -> Self {
        Self::new(codes::PERMISSION_DENIED, message)
    }

    pub fn restore(message: impl Into<String>) -> Self {
        Self::new(codes::RESTORE_FAILED, message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(codes::NOT_FOUND, message)
    }


    pub fn io(message: impl Into<String>) -> Self {
        Self::new(codes::INPUT_OUTPUT_ERROR, message)
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for AppError {}

impl From<rusqlite::Error> for AppError {
    fn from(err: rusqlite::Error) -> Self {
        AppError::new(codes::DATABASE_ERROR, err.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(err: serde_json::Error) -> Self {
        AppError::new(codes::INVALID_PARAMETER, format!("Invalid JSON: {err}"))
    }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        AppError::io(err.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
