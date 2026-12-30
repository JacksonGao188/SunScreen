---
name: github-releases-distribution
description: 通过 GitHub Releases 开源分发 macOS/Windows；应用内用 tauri-plugin-updater 读取 latest.json、校验签名后下载安装
metadata:
  type: project
---

截至 2026-12-30，SunScreen 不再发布 Mac App Store，改为在 GitHub 开源并通过 **GitHub Releases** 分发。每个 Release（`.github/workflows/release.yml`）同时提供 macOS（Apple Silicon DMG，ad-hoc 签名、未公证）与 Windows（x64，未签名）安装包，版本号取自 `src-tauri/tauri.conf.json`。

应用内更新：

- 使用 `tauri-plugin-updater`，端点为 `https://github.com/JacksonGao188/SunScreen/releases/latest/download/latest.json`；Rust 命令 `check_update` / `install_update` 位于 `src-tauri/src/commands/updates.rs`。
- 更新包必须通过 Tauri 更新签名校验；公钥在 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey`。私钥在本机 `~/.tauri/sunscreen.key`（无密码），同时需配置为 GitHub Secrets：`TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。私钥绝不能入库。
- 发布产物除安装包外还包括：Windows `*.exe.sig`、macOS 在 ad-hoc 签名后重新打包并签名的 `*.app.tar.gz` + `.sig`，以及由发布 job 生成的 `latest.json`（`darwin-aarch64` / `windows-x86_64`）。macOS 的更新归档必须在 `codesign` 之后生成，否则签名校验会失败或包含未签名应用。
- 启动后每天最多自动检查一次，设置页可手动检查；发现新版本时在应用内下载、校验、安装并重启。安装前调用 `restore_displays` 恢复屏幕。仅 macOS / Windows 支持，iPadOS 不支持应用内更新。
- `src-tauri/entitlements.plist` 留有 App Sandbox 配置，但发布工作流的 `codesign --force --deep --sign -` 不带 entitlements，实际 DMG 构建未启用沙盒，应用内更新才能替换 `/Applications` 里的 `.app`。不要再给发布构建启用沙盒。
- 检查更新只需访问 GitHub 公开端点，不上传任何用户数据；核心功能仍完全离线可用。

[[run-codegraph-index-after-changes]] [[commit-directly-on-master]]
