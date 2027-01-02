## Summary

<!-- What does this PR change and why? -->

## Type of change

- [ ] Bug fix
- [ ] Feature
- [ ] Refactor / performance
- [ ] Documentation / localization
- [ ] Build / CI

## Affected platforms

- [ ] macOS
- [ ] Windows (needs verification on Windows)
- [ ] iPadOS
- [ ] All / shared code

## Testing

<!-- Commands run and manual verification steps. -->

- [ ] `pnpm build`
- [ ] `pnpm test`
- [ ] `cd src-tauri && cargo test` (if Rust changed)
- [ ] `pnpm validate:locales` (if copy changed)
- [ ] Manually verified in browser preview / desktop app (describe below)

## Checklist

- [ ] Display state restoration (`restore_displays` / emergency restore) is preserved
- [ ] Tauri commands are synced with frontend services, types and `mockBackend`
- [ ] New user-facing strings exist in all 22 locale files
- [ ] No telemetry, remote storage or screenshot saving added; updates only come from the signed GitHub Releases flow
- [ ] README / docs updated if behavior or screenshots changed
