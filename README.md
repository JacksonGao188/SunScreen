# SunScreen

> Making every screen a little more comfortable.

A lightweight, local-first screen comfort and color management app built with **Tauri 2 + React 19 + TypeScript + Rust + SQLite**. No sign-up, no login, no network required — no telemetry, no remote database.

English | [简体中文](./README.zh-CN.md) | [Website](https://jacksongao188.github.io/SunScreen/)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Contributions Welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg)](./CONTRIBUTING.en.md)

![Dashboard](./docs/screenshots/en/dashboard-dark.png)

## Features

- **Dashboard**: master eye-care switch, current mode, real-time brightness / color temperature adjustment, live preview, quick modes, automation status
- **Multi-display management**: each display stores its own brightness, color temperature, RGB, gamma, contrast and saturation; optional sync across all displays
- **Eye-care modes & presets**: 8 built-in modes (Day / Warm / Night / Reading / Coding / Design / Movie / Sleep), plus create, edit, duplicate and delete custom presets; edits apply live and revert automatically on cancel/close
- **Smart brightness**: measures on-screen luminance locally via ScreenCaptureKit, computes a comfort score and dials brightness down from the current mode's level; adjustable strength (0–10), off by default, requires Screen Recording permission on macOS 14+; sampling stays in memory and is never saved or uploaded
- **Automation**: switch presets by day of week and time window; manual latitude/longitude or system location for sunrise/sunset with smooth daytime/night preset blending during the transition
- **Break reminders**: 20-20-20 timer with configurable work (1–120 min) and break (20 s, 40 s, or 1–20 min; 60 s and above are shown in minutes) durations, desktop notifications and sound alert; the optional full-screen reminder covers every display (on macOS it switches each display away from other apps' full-screen Spaces), counts down the break duration, closes automatically and restarts the work timer; “remind in 5 minutes” sets a 5-minute work countdown and updates the work duration to 5 minutes
- **Usage statistics**: local eye-care duration and mode distribution for the last 7 days, clearable
- **System integration**: system tray, quick presets, global shortcuts (including "Reset all displays" with conflict detection), launch at login, stay in tray when window is closed, light/dark/system themes with a custom accent color
- **Built-in updates**: checks the latest GitHub Release once a day (or on demand in Settings), downloads and verifies the signed update, installs it in-app and restarts (macOS and Windows; not available on iPadOS)
- **Fully offline**: local SQLite database, JSON backup import/export, daily automatic local backup (last 7 kept)

## Screenshots

| Displays | Eye Care | Automation |
| --- | --- | --- |
| ![Displays](./docs/screenshots/en/displays-dark.png) | ![Eye Care](./docs/screenshots/en/eye-care-dark.png) | ![Automation](./docs/screenshots/en/automation-dark.png) |

| Breaks | Statistics | Settings |
| --- | --- | --- |
| ![Breaks](./docs/screenshots/en/breaks-dark.png) | ![Statistics](./docs/screenshots/en/statistics-populated-dark.png) | ![Settings](./docs/screenshots/en/settings-dark.png) |

Light/dark and multilingual / RTL screenshots are available in [`docs/screenshots/`](./docs/screenshots/).

## Platform support

SunScreen is open source on GitHub; every [GitHub Release](https://github.com/JacksonGao188/SunScreen/releases) ships both **macOS (Apple Silicon DMG, ad-hoc signed)** and **Windows (x64, unsigned)** installers, with built-in signed updates.

| Capability | macOS | Windows | iPadOS |
| --- | --- | --- | --- |
| System-level color adjustment | ✅ Gamma transfer table | ✅ Gamma ramp | ❌ In-app only |
| Color temperature / RGB / gamma / contrast | ✅ Software LUT | ✅ Software LUT | ✅ In-app |
| Hardware brightness | ❌ No public API | ✅ DDC/CI (when supported) | ❌ |
| Software brightness | ✅ | ✅ | ✅ In-app |
| Saturation | ⚠️ Per-channel approximation | ⚠️ Per-channel approximation | ✅ In-app |
| System location (sunrise/sunset) | ✅ Packaged build + system permission | ❌ Manual lat/lon | ❌ Manual lat/lon |
| Smart brightness (luminance sampling) | ✅ macOS 14+, Screen Recording permission | ❌ Not in this version | ❌ |
| Multi-display | ✅ | ✅ | — |
| Display hot-plug | ✅ CG callbacks | ⚠️ Foreground refresh fallback | — |
| Tray / global shortcuts / launch at login | ✅ | ✅ | ❌ Not allowed by OS |

Notes:

- **macOS** saves the original 1024-entry gamma table before the first change and restores it precisely on quit, when eye care is turned off, or on reset. Sidecar / AirPlay virtual displays are filtered out automatically.
- **iPadOS** provides in-app filters only; the UI clearly labels them "in-app only" and hides desktop-only features such as shortcuts and tray settings.
- Grayscale / monochrome modes cannot be implemented honestly with gamma tables and are therefore not offered.

## Tech stack

| Layer | Technology | Notes |
| --- | --- | --- |
| UI | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui-style components, Radix UI, Lucide, sonner | Frontend |
| State | Zustand | Client state (`src/stores/`) |
| Routing / i18n | React Router, i18next | 22 languages (incl. RTL) |
| Desktop | Tauri 2, Rust | Shell and native capabilities |
| Database | SQLite (rusqlite bundled, WAL, foreign keys, versioned migrations) | Local persistence |
| Native | Quartz Display Services (macOS), DDC/CI + Gamma Ramp (Windows), in-app filters (iPadOS) | Platform adapter layer |

## Languages

简体中文, 繁體中文, English, हिन्दी, Español, العربية, Français, বাংলা, Português (Brasil), Bahasa Indonesia, اردو, Русский, Deutsch, 日本語, Naijá (Nigerian Pidgin), العربية المصرية, मराठी, Tiếng Việt, తెలుగు, Kiswahili, Hausa, 한국어.

Arabic, Egyptian Arabic and Urdu use RTL layout. Native application menus and tray menus switch instantly with the language.

## Getting started

### Requirements

- Node.js 20.19+ (developed on 22.x)
- Rust 1.94+ (built on 1.100)
- Xcode Command Line Tools for macOS builds
- Package manager: pnpm

### Development

```bash
pnpm install
pnpm dev                  # browser preview (uses the mock backend, never touches real displays)
pnpm tauri dev            # run the desktop app
```

### Build & test

```bash
pnpm build                # tsc --noEmit + vite build
pnpm test                 # Vitest
cd src-tauri && cargo test   # Rust unit tests
pnpm validate:locales     # verify key parity across all 22 locale files
```

### Packaging

```bash
pnpm tauri build              # build current-platform bundles (macOS: .app + .dmg)
pnpm tauri build --bundles app        # .app only
pnpm tauri build --debug --no-bundle  # binary only
```

See [`AGENTS.md`](./AGENTS.md) for signing, DMG creation, Windows packaging and GitHub Release details.

### Helper scripts

Start `pnpm dev` or `pnpm preview` first:

- `node scripts/screenshot.mjs [baseUrl]` — capture light/dark screenshots of all pages to `/tmp/sunscreen-shots`
- `node scripts/smoke.mjs [baseUrl]` — UI interaction smoke test against the browser preview + mock backend
- `node scripts/i18n-shots.mjs` — multilingual / RTL screenshots
- `node scripts/generate-icon.mjs` — generate app icons

### Crate mirror

`src-tauri/.cargo/config.toml` pins the USTC sparse crate mirror to work around machine-level git mirrors that are unreachable on some networks. If you can reach crates.io directly, delete the file or point it at the official registry.

## Project structure

```text
sun-screen/
├── src/                          # Frontend (React + TS)
│   ├── components/
│   │   ├── common/ controls/ display/ layout/ presets/ schedule/ ui/
│   ├── hooks/                    # useNow / useUsageTracking / useSmartBrightness / useEffectiveBrightness
│   ├── lib/                      # Pure logic (display / solar / shortcut / smartBrightness / theme / utils) + Vitest
│   ├── locales/                  # 22 language JSON files + index.ts registration
│   ├── pages/                    # Dashboard / Displays / EyeCare / Automation / Breaks / Statistics / Settings
│   ├── services/                 # Service layer calling Rust via backend.call(); includes browser mock backend
│   ├── stores/                   # Zustand stores
│   ├── types/index.ts            # Shared types
│   └── App.tsx / main.tsx / index.css
├── src-tauri/                    # Rust core
│   ├── src/
│   │   ├── commands/             # #[tauri::command] entry points
│   │   ├── platform/             # macos / windows / ios / fallback adapters
│   │   ├── display/              # DisplayAdapter abstraction and state restoration
│   │   ├── screen/               # macOS luminance sampling (smart brightness)
│   │   ├── color/                # Color temperature and transfer-table algorithms
│   │   ├── storage/              # SQLite migrations, presets, schedules, stats, backups
│   │   └── i18n.rs menu.rs tray.rs state.rs models.rs error.rs lib.rs / main.rs
│   ├── tauri.conf.json
│   └── entitlements.plist        # App Sandbox entitlements
├── scripts/                      # validate-locales / screenshot / smoke / i18n-shots / generate-icon
├── docs/screenshots/             # Light/dark and multilingual / RTL screenshots
└── CLAUDE.md / AGENTS.md
```

## Architecture highlights

- **Frontend/backend bridge**: all Rust calls go through `call()` in [`src/services/backend.ts`](src/services/backend.ts); in a regular browser it switches to `mockBackend`, so the UI can be developed standalone with `pnpm dev`.
- **Platform adapters**: platform differences live in `src-tauri/src/platform/` behind the unified `DisplayAdapter` interface.
- **Safe restore**: original display state is restored on quit, crash, or preset-switch failure; see `restore_displays` in `src-tauri/src/lib.rs` and the restore state in `display/` and `storage/`.
- **Local data**: the SQLite file `sunscreen.db` lives in the app data directory (macOS: `~/Library/Application Support/com.sunscreen.app/sunscreen.db`). On the first launch each day the app writes a JSON backup to `.../com.sunscreen.app/backups/` and keeps the latest 7; manual exports go wherever the user chooses.
- **Internationalization**: all user-facing strings come from `src/locales/*.json`; new keys must be added to all 22 locale files.

## Privacy

- Smart brightness is off by default; when enabled, it generates a low-resolution sample in memory and only computes luminance ratios — no screenshots or pixel data are saved or uploaded
- Apart from that optional feature, the app never captures screen content
- Usage data, settings and display info are never uploaded
- No remote database, no accounts, no background telemetry
- Core functionality works entirely offline

## Distribution & updates

- Distributed through GitHub Releases; every release includes both macOS (Apple Silicon DMG) and Windows (x64) installers
- Built-in updates: the app checks the latest GitHub Release once a day (and on demand in Settings), downloads and verifies the signed package, then installs it and restarts
- Scheduled tasks run only while the app is running; they do not run after a full quit

## Contributing

Issues and pull requests are welcome! Before you start, please read the [Contributing Guide](./CONTRIBUTING.en.md) ([简体中文](./CONTRIBUTING.md)), [Code of Conduct](./CODE_OF_CONDUCT.md) and [Security Policy](./SECURITY.md). For security vulnerabilities, use GitHub's private vulnerability reporting instead of a public issue.

This project is licensed under the [MIT License](./LICENSE).

## Documentation

| File | Purpose |
| --- | --- |
| [`CLAUDE.md`](./CLAUDE.md) | Full project knowledge base (Chinese): features, stack, structure, commands, architecture, platform support, privacy |
| [`AGENTS.md`](./AGENTS.md) | Agent handbook (Chinese): coding conventions, workflow, packaging/release, definition of done |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) / [`CONTRIBUTING.en.md`](./CONTRIBUTING.en.md) | Contributing guide (Chinese / English) |
| [`SECURITY.md`](./SECURITY.md) | Security policy and vulnerability reporting |
| [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) | Community code of conduct |
| [`LICENSE`](./LICENSE) | MIT license |
| [`CHANGELOG.md`](./CHANGELOG.md) | Version history: features and fixes for each release |
| [`docs/screenshots/`](./docs/screenshots/) | Light/dark and multilingual / RTL screenshots |
| [`scripts/`](./scripts/) | Locale validation, screenshots, smoke test, icon generation |
