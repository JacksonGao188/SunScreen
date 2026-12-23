# Security Policy / 安全策略

## Supported versions / 支持版本

Only the latest release and the `master` branch are maintained. / 仅维护最新发布版本与 `master` 分支。

## Reporting a vulnerability / 报告漏洞

**Please do not report security vulnerabilities through public GitHub issues.**
**请勿通过公开的 GitHub Issue 报告安全漏洞。**

Use GitHub's private vulnerability reporting: open the repository's **Security** tab → **Report a vulnerability**.
请使用 GitHub 的私密漏洞报告功能：进入仓库的 **Security** 标签页 → **Report a vulnerability**。

Please include / 请尽量包含：

- Affected version and platform (macOS / iPadOS / Windows) / 受影响的版本与平台
- Steps to reproduce and potential impact / 复现步骤与潜在影响
- Any relevant logs (make sure they contain no personal data or screen content) / 相关日志（请先确认不含个人数据或屏幕画面）

We will acknowledge the report as soon as possible and coordinate disclosure with you. / 我们会尽快确认收到，并与你协调披露时间。

## Scope / 范围

In scope / 范围内：

- Application source code in this repository / 本仓库中的应用源码
- Display state save/restore logic and failure recovery / 显示器状态保存、恢复与异常兜底逻辑
- Backup import/export and local SQLite storage / 备份导入导出与本地 SQLite 存储
- Permission handling, screen sampling and update-check logic / 权限处理、屏幕采样与更新检查逻辑

Out of scope / 范围外：

- Vulnerabilities in macOS, iPadOS, Windows or third-party dependencies (report them upstream) / 操作系统或第三方依赖自身的漏洞（请上报给相应上游）
- Attacks requiring physical access to an unlocked device / 需要物理接触已解锁设备的攻击
- Issues in builds not produced from this repository / 非本仓库构建产物的问题

## Security and privacy design / 安全与隐私设计

- Local-first: no accounts, no telemetry, no remote database, no upload of settings, display info or usage data. / 本地优先：无账号、无遥测、无远端数据库，不上传配置、显示器信息或使用数据。
- Smart brightness is off by default; samples are analyzed in memory only and are never saved or uploaded. Error logs contain no screen content. / 智能亮度默认关闭；采样仅在内存中统计，不保存、不上传画面，错误日志不含画面内容。
- Original display state is restored on quit, crash recovery, disabling eye care or resetting displays. / 退出、异常恢复、关闭护眼或重置显示器时会恢复原始显示状态。
- The app never downloads or executes updates; updates are delivered only through the App Store. / 应用不下载或执行更新代码，更新仅通过 App Store 分发。
- macOS builds run in the App Sandbox with the entitlements in `src-tauri/entitlements.plist`. / macOS 构建启用了 App Sandbox，权限声明见 `src-tauri/entitlements.plist`。
