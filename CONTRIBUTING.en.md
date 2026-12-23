# Contributing to SunScreen

Thanks for your interest in contributing to SunScreen! [简体中文](./CONTRIBUTING.md)

## Before you start

- Search existing issues before opening a new one.
- For larger features or behavior changes, please open an issue first to discuss the approach.
- By participating you agree to follow the [Code of Conduct](./CODE_OF_CONDUCT.md). Your contributions are licensed under the [MIT License](./LICENSE).
- Please do not report security vulnerabilities in public issues; follow the [Security Policy](./SECURITY.md) instead.

## Development setup

- Node.js 20.19+ (22.x recommended)
- pnpm 10+
- Rust 1.94+ (Xcode Command Line Tools required for macOS builds)

```bash
pnpm install
pnpm dev                  # browser preview (mock backend, never touches real displays)
pnpm tauri dev            # run the desktop app
pnpm build                # type check + production build
pnpm test                 # Vitest
pnpm validate:locales     # verify key parity across all 22 locale files
cd src-tauri && cargo test   # Rust unit tests
```

See [`CLAUDE.md`](./CLAUDE.md) and [`AGENTS.md`](./AGENTS.md) for architecture and platform details (in Chinese).

## Coding conventions

- Use the `@/` path alias; shared types live in `src/types/index.ts`.
- All Rust calls go through `src/services/*` → `backend.call()`; never call `invoke()` directly from components.
- When adding or changing a `#[tauri::command]`, update the frontend service, types and `src/services/mockBackend.ts` together so `pnpm dev` keeps working.
- Put pure logic (algorithms, formatting, validation) in `src/lib/` with Vitest tests.
- Keep platform-specific code in `src-tauri/src/platform/` behind the `DisplayAdapter` interface.
- **Never weaken display restoration**: every failure, quit or crash path must restore the original display state.
- **All user-facing strings must be localized**: they live in `src/locales/*.json`. New or changed keys must be added to all 22 locale files and pass `pnpm validate:locales`.
- **Be honest about capabilities**: never present software filters as hardware control; label or hide features unsupported on a platform.
- **Local-first and privacy**: no telemetry, remote database, accounts, uploads of user data, or saved screenshots.

## Checklist before submitting

- [ ] `pnpm build` passes
- [ ] `pnpm test` passes
- [ ] `cd src-tauri && cargo test` passes when Rust code changed
- [ ] `pnpm validate:locales` passes when copy changed
- [ ] UI changes verified in the browser preview and desktop app where relevant
- [ ] No local artifacts committed (`dist/`, `release/`, `src-tauri/target/`, databases, logs)

## Commits and pull requests

- Conventional Commits style is preferred, e.g. `fix: ...`, `feat: ...`, `docs: ...`.
- Keep each PR focused on one change; explain motivation, approach and testing.
- Mention affected platforms and how you verified changes that touch platform capabilities, privacy behavior or user-visible interactions.
- Please stay responsive to review comments and CI failures.

## Docs and screenshots

- Chinese and English READMEs live in [`README.zh-CN.md`](./README.zh-CN.md) and [`README.md`](./README.md); keep both in sync.
- To refresh screenshots, run `pnpm preview --host 127.0.0.1 --port 4173`, then:

```bash
node scripts/screenshot.mjs http://127.0.0.1:4173 zh-CN /tmp/sunscreen-shots
node scripts/screenshot.mjs http://127.0.0.1:4173 en-US /tmp/sunscreen-shots-en
```

## License

Licensed under the [MIT License](./LICENSE).
