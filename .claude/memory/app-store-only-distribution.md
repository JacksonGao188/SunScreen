---
name: app-store-only-distribution
description: SunScreen 仅通过 Apple App Store 分发 macOS 与 iPad，不使用 DMG 渠道、不做应用内自更新
metadata:
  type: project
---

截至 2026-12-09，SunScreen 的发版计划是**只上架 Apple App Store**，目标平台为 **macOS + iPad**（不做 Windows 公开发行，也不走独立 DMG 分发渠道）。

由此带来的约束：

- 更新由 App Store 负责，应用**不得自更新**（Apple 2.5.2 + 沙盒要求）。不要集成 `tauri-plugin-updater`；应用内“检查更新”最多只能比较版本并跳转到 App Store 更新页。
- macOS 构建必须启用沙盒、只使用公开 API。显示器着色使用公开 CoreGraphics `CGSetDisplayTransferByTable`（软件 LUT），符合 App Store 要求。
- iPadOS 无法做系统级色彩滤镜，`IpadDisplayAdapter` 只作用于应用内画面（CSS filter）；定时与提醒是前端计时器，仅在 iPad 应用处于前台时运行。
- 同一套代码通过同一 bundle ID（`com.sunscreen.app`）产出 macOS 与 iPadOS 构建，以支持通用购买。
- 每次发版同步更新 `src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 和 `package.json` 中的版本号。
