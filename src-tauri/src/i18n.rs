//! Minimal runtime access to the same locale JSON files used by the frontend.
//! Native app / tray menus need translated labels in Rust; sharing the files
//! keeps both layers in sync without duplicating translation tables.

use std::collections::HashMap;
use std::sync::OnceLock;

use serde_json::Value;

const LOCALES: &[(&str, &str)] = &[
    ("en-US", include_str!("../../src/locales/en-US.json")),
    ("zh-CN", include_str!("../../src/locales/zh-CN.json")),
    ("hi-IN", include_str!("../../src/locales/hi-IN.json")),
    ("es-ES", include_str!("../../src/locales/es-ES.json")),
    ("ar-SA", include_str!("../../src/locales/ar-SA.json")),
    ("fr-FR", include_str!("../../src/locales/fr-FR.json")),
    ("bn-BD", include_str!("../../src/locales/bn-BD.json")),
    ("pt-BR", include_str!("../../src/locales/pt-BR.json")),
    ("id-ID", include_str!("../../src/locales/id-ID.json")),
    ("ur-PK", include_str!("../../src/locales/ur-PK.json")),
    ("ru-RU", include_str!("../../src/locales/ru-RU.json")),
    ("de-DE", include_str!("../../src/locales/de-DE.json")),
    ("ja-JP", include_str!("../../src/locales/ja-JP.json")),
    ("pcm-NG", include_str!("../../src/locales/pcm-NG.json")),
    ("ar-EG", include_str!("../../src/locales/ar-EG.json")),
    ("mr-IN", include_str!("../../src/locales/mr-IN.json")),
    ("vi-VN", include_str!("../../src/locales/vi-VN.json")),
    ("te-IN", include_str!("../../src/locales/te-IN.json")),
    ("sw-KE", include_str!("../../src/locales/sw-KE.json")),
    ("ha-NG", include_str!("../../src/locales/ha-NG.json")),
    ("ko-KR", include_str!("../../src/locales/ko-KR.json")),
    ("zh-TW", include_str!("../../src/locales/zh-TW.json")),
];

static LOCALE_CACHE: OnceLock<HashMap<&'static str, Value>> = OnceLock::new();

fn locales() -> &'static HashMap<&'static str, Value> {
    LOCALE_CACHE.get_or_init(|| {
        LOCALES
            .iter()
            .filter_map(|(code, raw)| {
                serde_json::from_str::<Value>(raw)
                    .ok()
                    .map(|value| (*code, value))
            })
            .collect()
    })
}

fn lookup(language: &str, key: &str) -> Option<String> {
    let mut value = locales().get(language)?;
    for part in key.split('.') {
        value = value.get(part)?;
    }
    value.as_str().map(ToOwned::to_owned)
}

/// Looks up a translation, falling back to English and then to the supplied
/// default. Missing keys never break native menu creation.
pub fn tr(language: &str, key: &str, fallback: &str) -> String {
    lookup(language, key)
        .or_else(|| lookup("en-US", key))
        .unwrap_or_else(|| fallback.to_string())
}
