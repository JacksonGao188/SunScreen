---
name: app-store-only-distribution
description: macOS/iPad 仅通过 Apple App Store 分发，Windows 通过 GitHub Releases 分发，不做应用内自更新
metadata:
  type: project
---

截至 2026-12-23，macOS + iPad 仍**只上架 Apple App Store**；Windows 安装包改为通过 **GitHub Releases** 发布（`.github/workflows/release-windows.yml`，未签名构建，产物为 NSIS/MSI/便携 ZIP）。不再把 Windows 视为非发布目标。

由此带来的约束：

- 更新由 App Store 负责，应用**不得自更新**（Apple 2.5.2 + 沙盒要求）。不要集成 `tauri-plugin-updater`；应用内“检查更新”最多只能比较版本并跳转到 App Store 更新页。
- macOS 构建必须启用沙盒、只使用公开 API。显示器着色使用公开 CoreGraphics `CGSetDisplayTransferByTable`（软件 LUT），符合 App Store 要求。
- iPadOS 无法做系统级色彩滤镜，`IpadDisplayAdapter` 只作用于应用内画面（CSS filter）；定时与提醒是前端计时器，仅在 iPad 应用处于前台时运行。
- 同一套代码通过同一 bundle ID（`com.sunscreen.app`）产出 macOS 与 iPadOS 构建，以支持通用购买。
- 每次发版同步更新 `src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 和 `package.json` 中的版本号；推送 `v<version>` 标签会自动在 Windows runner 上打包并上传到同名 GitHub Release。
- Windows 构建当前未签名，SmartScreen 会提示未知发布者；不引入自更新器，用户从 GitHub Releases 手动下载更新。
