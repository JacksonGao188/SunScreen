use std::path::PathBuf;

use crate::models::{
    ColorConfig, DisplayCapabilities, DisplayInfo, Resolution,
};

use super::Database;

struct TestDb {
    db: Database,
    dir: PathBuf,
}

impl TestDb {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!(
            "sunscreen-test-{}",
            uuid::Uuid::new_v4()
        ));
        let db = Database::open(&dir).expect("open test database");
        Self { db, dir }
    }
}

impl Drop for TestDb {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn sample_display() -> DisplayInfo {
    DisplayInfo {
        id: "test-display".into(),
        platform_id: "1".into(),
        name: "Test Display".into(),
        model: "TEST:0001".into(),
        display_type: "external".into(),
        is_primary: true,
        resolution: Resolution {
            width: 1920,
            height: 1080,
        },
        refresh_rate: 60.0,
        scale_factor: 1.0,
        capabilities: DisplayCapabilities::desktop_software(),
        connected: true,
    }
}

#[test]
fn seeds_system_presets_and_defaults() {
    let test = TestDb::new();
    let presets = test.db.list_presets().unwrap();
    assert_eq!(presets.len(), 8);
    assert!(presets.iter().all(|preset| preset.is_system));
    assert_eq!(presets[0].id, "sys-day");

    let settings = test.db.get_settings().unwrap();
    assert_eq!(settings.get("theme").map(String::as_str), Some("dark"));
    assert_eq!(
        settings.get("language").map(String::as_str),
        Some("zh-CN")
    );
    assert!(settings.get("shortcuts").unwrap().contains("toggle_eye_care"));
}

#[test]
fn custom_preset_crud_and_system_protection() {
    let test = TestDb::new();
    let config = ColorConfig {
        brightness: 80.0,
        color_temperature: 4200,
        ..Default::default()
    };
    let created = test
        .db
        .create_preset("Test preset", "desc", "moon", &config)
        .unwrap();
    assert!(!created.is_system);
    assert_eq!(created.config.color_temperature, 4200);

    let updated = test
        .db
        .update_preset(
            &created.id,
            "Renamed",
            "new desc",
            "sun",
            &ColorConfig::default(),
        )
        .unwrap();
    assert_eq!(updated.name, "Renamed");

    let duplicate = test
        .db
        .duplicate_preset(&created.id, Some("Copy"))
        .unwrap();
    assert_eq!(duplicate.name, "Copy");
    assert!(!duplicate.is_system);

    assert!(test.db.delete_preset("sys-day").is_err());
    assert!(test
        .db
        .update_preset(
            "sys-day",
            "Nope",
            "",
            "sun",
            &ColorConfig::default()
        )
        .is_err());

    test.db.delete_preset(&created.id).unwrap();
    assert!(test.db.get_preset(&created.id).is_err());
}

#[test]
fn schedule_crud_and_validation() {
    let test = TestDb::new();
    let schedule = test
        .db
        .create_schedule(
            "Morning",
            Some("sys-day"),
            "09:00",
            "12:00",
            &[1, 2, 3, 4, 5],
            true,
        )
        .unwrap();
    assert_eq!(schedule.weekdays, vec![1, 2, 3, 4, 5]);
    assert!(schedule.enabled);

    let updated = test
        .db
        .update_schedule(
            &schedule.id,
            "Evening",
            Some("sys-night"),
            "20:00",
            "23:00",
            &[6, 7],
            false,
        )
        .unwrap();
    assert_eq!(updated.name, "Evening");
    assert_eq!(updated.weekdays, vec![6, 7]);
    assert!(!updated.enabled);

    assert!(test
        .db
        .create_schedule("Bad time", None, "25:00", "10:00", &[1], true)
        .is_err());
    assert!(test
        .db
        .create_schedule("No days", None, "09:00", "10:00", &[], true)
        .is_err());

    test.db.delete_schedule(&schedule.id).unwrap();
    assert!(test.db.list_schedules().unwrap().is_empty());
}

#[test]
fn migration_enables_automation_when_a_schedule_is_enabled() {
    let test = TestDb::new();
    test.db.set_setting("auto_enabled", "false").unwrap();
    test.db
        .create_schedule("Morning", Some("sys-day"), "09:00", "12:00", &[1], true)
        .unwrap();
    // Simulate a database created before the v2 repair migration.
    test.db
        .lock()
        .execute_batch("PRAGMA user_version = 1;")
        .unwrap();
    test.db.migrate().unwrap();
    assert_eq!(
        test.db.get_setting("auto_enabled").unwrap().as_deref(),
        Some("true")
    );

    let other = TestDb::new();
    other.db.set_setting("auto_enabled", "false").unwrap();
    other
        .db
        .create_schedule("Off", Some("sys-day"), "09:00", "12:00", &[1], false)
        .unwrap();
    other
        .db
        .lock()
        .execute_batch("PRAGMA user_version = 1;")
        .unwrap();
    other.db.migrate().unwrap();
    assert_eq!(
        other.db.get_setting("auto_enabled").unwrap().as_deref(),
        Some("false")
    );
}

#[test]
fn display_settings_and_recovery_are_persisted() {
    let test = TestDb::new();
    let display = sample_display();
    test.db.upsert_display(&display).unwrap();
    let config = ColorConfig {
        brightness: 66.0,
        color_temperature: 3800,
        ..Default::default()
    };
    test.db.save_display_settings(&display.id, &config).unwrap();

    let saved = test.db.list_display_settings().unwrap();
    assert_eq!(saved.len(), 1);
    assert_eq!(saved[0].brightness, 66.0);
    assert_eq!(saved[0].color_temperature, 3800);

    test.db
        .upsert_recovery(&display.id, "{\"a\":1}", "{\"b\":2}")
        .unwrap();
    test.db
        .upsert_recovery(&display.id, "{\"a\":1}", "{\"b\":3}")
        .unwrap();
    let active = test.db.list_active_recoveries().unwrap();
    assert_eq!(active.len(), 1);
    // The original captured state must not be overwritten while active.
    assert_eq!(active[0].original_state, "{\"a\":1}");
    assert_eq!(active[0].applied_state, "{\"b\":3}");

    test.db.mark_recovery_restored(&display.id).unwrap();
    assert!(test.db.list_active_recoveries().unwrap().is_empty());
}

#[test]
fn backup_roundtrip_restores_user_data() {
    let source = TestDb::new();
    let display = sample_display();
    source.db.upsert_display(&display).unwrap();
    source
        .db
        .save_display_settings(
            &display.id,
            &ColorConfig {
                brightness: 55.0,
                color_temperature: 3200,
                ..Default::default()
            },
        )
        .unwrap();
    source
        .db
        .create_preset("Backup preset", "", "leaf", &ColorConfig::default())
        .unwrap();
    source
        .db
        .create_schedule("Backup task", Some("sys-night"), "21:00", "23:00", &[1], true)
        .unwrap();
    source.db.set_setting("theme", "light").unwrap();

    let path = source.dir.join("backup.json");
    source.db.export_to_path(&path).unwrap();
    assert!(path.exists());

    let target = TestDb::new();
    target.db.upsert_display(&display).unwrap();
    let summary = target.db.import_from_path(&path).unwrap();
    assert!(summary.presets_imported >= 1);
    assert!(summary.schedules_imported >= 1);
    assert!(summary.settings_imported >= 1);

    let presets = target.db.list_presets().unwrap();
    assert!(presets
        .iter()
        .any(|preset| preset.name == "Backup preset" && !preset.is_system));
    assert_eq!(target.db.list_schedules().unwrap().len(), 1);
    assert_eq!(
        target.db.get_setting("theme").unwrap().as_deref(),
        Some("light")
    );
    let settings = target.db.list_display_settings().unwrap();
    assert_eq!(settings.len(), 1);
    assert_eq!(settings[0].brightness, 55.0);
}

#[test]
fn invalid_backup_is_rejected() {
    let test = TestDb::new();
    let path = test.dir.join("bad.json");
    std::fs::write(&path, "{\"format\":\"other\"}").unwrap();
    assert!(test.db.import_from_path(&path).is_err());

    let invalid = test.dir.join("garbage.json");
    std::fs::write(&invalid, "not json").unwrap();
    assert!(test.db.import_from_path(&invalid).is_err());
}

#[test]
fn automatic_backup_runs_once_per_day() {
    let test = TestDb::new();
    let first = test.db.auto_backup(&test.dir).unwrap();
    assert!(first.is_some());
    assert!(first.unwrap().exists());
    let second = test.db.auto_backup(&test.dir).unwrap();
    assert!(second.is_none());
}
