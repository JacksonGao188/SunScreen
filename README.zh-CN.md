# SunScreen（晴幕）

> 让每一块屏幕，都更舒适。

轻量、本地优先的屏幕护眼与色彩管理软件。基于 **Tauri 2 + React 19 + TypeScript + Rust + SQLite** 构建，无需注册、登录或联网，无遥测、无远端数据库。

[English](./README.md) | 简体中文 | [官方网站](https://jacksongao188.github.io/SunScreen/zh/)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Contributions Welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg)](./CONTRIBUTING.md)

![首页控制台](./docs/screenshots/dashboard-dark.png)

## 功能特性

- **首页控制台**：护眼总开关、当前模式、亮度 / 色温实时调节、效果预览、快捷模式、自动调节状态
- **多显示器管理**：每台显示器独立保存亮度、色温、RGB、Gamma、对比度、饱和度；支持同步所有显示器
- **护眼模式与预设**：8 个内置模式（日间 / 暖光 / 夜间 / 阅读 / 编程 / 设计 / 观影 / 睡前），支持创建、编辑、复制、删除自定义预设；编辑预设时参数实时应用到屏幕，取消 / 关闭自动恢复原状态
- **智能亮度**：通过本机屏幕明暗采样（ScreenCaptureKit）计算综合舒适度，在该模式亮度基础上向下微调；力度 0–10 可调，默认关闭，macOS 14+ 需要“屏幕录制”权限；采样仅在内存中统计，不保存、不上传画面
- **自动调节**：按星期与时间段切换预设；支持手动经纬度或系统定位计算日出日落，并在过渡时间内平滑混合日间 / 夜间预设
- **休息提醒**：20-20-20 计时，工作时长 1–120 分钟、休息时长 20 秒、40 秒或 1–20 分钟（整分钟，60 秒及以上自动按分钟显示）可调；支持桌面通知、提示音与可选的沉浸式全屏休息提醒——提醒页面会覆盖所有显示器（macOS 上会从其他程序的全屏空间切换过来），按休息时长倒计时后自动关闭并重新开始工作计时；「5 分钟后提醒」会将工作时长设为 5 分钟并开始 5 分钟倒计时
- **使用统计**：本地记录护眼时长与模式分布（近 7 天），可清除
- **系统集成**：系统托盘、快速预设、全局快捷键（含“重置所有显示器”与冲突检测）、开机启动、关闭窗口驻留托盘、深浅色 / 跟随系统主题与自定义主题色
- **应用内更新**：每天自动检查最新 GitHub Release（设置页也可手动检查），在应用内下载、校验签名并安装更新后自动重启（macOS 与 Windows，iPadOS 不提供）
- **完整离线**：SQLite 本地数据库，JSON 备份导入 / 导出，每日自动本地备份（保留最近 7 份）

## 界面截图

| 显示器管理 | 护眼模式 | 自动调节 |
| --- | --- | --- |
| ![Displays](./docs/screenshots/displays-dark.png) | ![Eye Care](./docs/screenshots/eye-care-dark.png) | ![Automation](./docs/screenshots/automation-dark.png) |

| 休息提醒 | 使用统计 | 设置 |
| --- | --- | --- |
| ![Breaks](./docs/screenshots/breaks-dark.png) | ![Statistics](./docs/screenshots/statistics-populated-dark.png) | ![Settings](./docs/screenshots/settings-dark.png) |

更多深浅色与多语言 / RTL 截图见 [`docs/screenshots/`](./docs/screenshots/)。

## 支持平台

SunScreen 已在 GitHub 开源；每个 [GitHub Release](https://github.com/JacksonGao188/SunScreen/releases) 同时提供 **macOS（Apple Silicon DMG，ad-hoc 签名）** 与 **Windows（x64，未签名）** 安装包，并支持应用内签名更新。

| 能力 | macOS | Windows | iPadOS |
| --- | --- | --- | --- |
| 系统级色彩调整 | ✅ Gamma 传输表 | ✅ Gamma Ramp | ❌ 仅应用内 |
| 色温 / RGB / Gamma / 对比度 | ✅ 软件 LUT | ✅ 软件 LUT | ✅ 应用内 |
| 硬件亮度 | ❌ 无公开 API | ✅ DDC/CI（显示器支持时） | ❌ |
| 软件亮度 | ✅ | ✅ | ✅ 应用内 |
| 饱和度 | ⚠️ 每通道近似 | ⚠️ 每通道近似 | ✅ 应用内 |
| 系统定位（日出日落） | ✅ 打包版 + 系统授权 | ❌ 手动经纬度 | ❌ 手动经纬度 |
| 智能亮度（画面明暗采样） | ✅ macOS 14+，需屏幕录制权限 | ❌ 当前版本 | ❌ |
| 多显示器 | ✅ | ✅ | — |
| 显示器热插拔 | ✅ CG 回调 | ⚠️ 前台刷新兜底 | — |
| 托盘 / 全局快捷键 / 开机启动 | ✅ | ✅ | ❌ 系统不允许 |

说明：

- **macOS** 首次修改前会读取并保存原始 1024 级 Gamma 传输表，退出、关闭护眼或重置时精确恢复；Sidecar / AirPlay 等虚拟显示器会被自动过滤。
- **iPadOS** 仅提供应用内滤镜，界面会明确标注“仅应用内”，且不显示桌面级快捷键 / 托盘设置。
- 灰度 / 黑白模式无法通过 Gamma 表真实实现，因此不提供该功能。

## 技术栈

| 层 | 技术 | 说明 |
| --- | --- | --- |
| UI | React 19、TypeScript、Vite、Tailwind CSS、shadcn/ui 风格组件、Radix UI、Lucide、sonner | 前端界面 |
| 状态 | Zustand | 客户端状态（`src/stores/`） |
| 路由 / 国际化 | React Router、i18next | 22 种语言（含 RTL） |
| 桌面 | Tauri 2、Rust | 桌面壳与原生能力 |
| 数据库 | SQLite（rusqlite bundled，WAL、外键、版本化迁移） | 本地持久化 |
| 原生能力 | Quartz Display Services（macOS）、DDC/CI + Gamma Ramp（Windows）、应用内滤镜（iPadOS） | 平台适配层 |

## 支持语言

简体中文、繁體中文、English、हिन्दी、Español、العربية、Français、বাংলা、Português (Brasil)、Bahasa Indonesia、اردو、Русский、Deutsch、日本語、Naijá (Nigerian Pidgin)、العربية المصرية、मराठी、Tiếng Việt、తెలుగు、Kiswahili、Hausa、한국어。

阿拉伯语、埃及阿拉伯语和乌尔都语启用 RTL 布局；原生应用菜单与托盘菜单会随语言即时切换。

## 快速开始

### 环境要求

- Node.js 20.19+（本项目在 22.x 上开发）
- Rust 1.94+（本项目在 1.100 上构建）
- macOS 构建需要 Xcode Command Line Tools
- 包管理器：pnpm

### 开发

```bash
pnpm install
pnpm dev                  # 浏览器预览（自动使用 mock 后端，不操作真实显示器）
pnpm tauri dev            # 启动桌面应用
```

### 构建与测试

```bash
pnpm build                # tsc --noEmit + vite build
pnpm test                 # Vitest
cd src-tauri && cargo test   # Rust 单元测试
pnpm validate:locales     # 校验 22 个语言文件键一致性
```

### 打包

```bash
pnpm tauri build              # 生成当前平台安装包（macOS 为 .app + .dmg）
pnpm tauri build --bundles app        # 只生成 .app
pnpm tauri build --debug --no-bundle  # 仅生成可执行文件
```

详细的签名、DMG 制作、Windows 打包与 GitHub Release 发布流程见 [`AGENTS.md`](./AGENTS.md)。

### 辅助脚本

以下脚本需先启动 `pnpm dev` 或 `pnpm preview`：

- `node scripts/screenshot.mjs [baseUrl]` — 生成全部页面深浅色截图到 `/tmp/sunscreen-shots`
- `node scripts/smoke.mjs [baseUrl]` — 浏览器预览 + mock 后端的 UI 交互冒烟测试
- `node scripts/i18n-shots.mjs` — 多语言 / RTL 截图
- `node scripts/generate-icon.mjs` — 生成应用图标

### Crate 镜像

本项目的 `src-tauri/.cargo/config.toml` 固定使用 USTC 稀疏 crate 镜像，用于绕过部分网络下不可用的机器级 git 镜像。如果你的网络可直连 crates.io，可删除该文件或改为官方源。

## 目录结构

```text
sun-screen/
├── src/                          # 前端（React + TS）
│   ├── components/
│   │   ├── common/ controls/ display/ layout/ presets/ schedule/ ui/
│   ├── hooks/                    # useNow / useUsageTracking / useSmartBrightness / useEffectiveBrightness
│   ├── lib/                      # 纯逻辑（display / solar / shortcut / smartBrightness / theme / utils）+ Vitest
│   ├── locales/                  # 22 个语言 JSON + index.ts 注册
│   ├── pages/                    # Dashboard / Displays / EyeCare / Automation / Breaks / Statistics / Settings
│   ├── services/                 # 前端 Service 层，统一经 backend.call() 调用 Rust；含浏览器 mock 后端
│   ├── stores/                   # Zustand stores
│   ├── types/index.ts            # 共享类型
│   └── App.tsx / main.tsx / index.css
├── src-tauri/                    # Rust 核心
│   ├── src/
│   │   ├── commands/             # #[tauri::command] 入口
│   │   ├── platform/             # macos / windows / ios / fallback 适配器
│   │   ├── display/              # DisplayAdapter 抽象与状态恢复逻辑
│   │   ├── screen/               # macOS 屏幕明暗采样（智能亮度）
│   │   ├── color/                # 色温与传输表算法
│   │   ├── storage/              # SQLite 迁移、预设、任务、统计、备份
│   │   └── i18n.rs menu.rs tray.rs state.rs models.rs error.rs lib.rs / main.rs
│   ├── tauri.conf.json
│   └── entitlements.plist        # App Sandbox 权限
├── scripts/                      # validate-locales / screenshot / smoke / i18n-shots / generate-icon
├── docs/screenshots/             # 深浅色与多语言 / RTL 截图
└── CLAUDE.md / AGENTS.md
```

## 架构要点

- **前后端桥接**：前端所有 Rust 调用统一走 [`src/services/backend.ts`](src/services/backend.ts) 的 `call()`；在普通浏览器中自动切换到 `mockBackend`，因此可在 `pnpm dev` 下独立调试。
- **平台适配**：能力差异集中在 `src-tauri/src/platform/`，通过统一的 `DisplayAdapter` 接口对外暴露。
- **安全恢复**：退出、崩溃或切换预设失败时必须恢复原始显示器状态；相关逻辑在 `src-tauri/src/lib.rs` 的 `restore_displays` 以及 `display/`、`storage/` 的恢复状态中。
- **本地数据**：SQLite 文件 `sunscreen.db` 位于应用数据目录（macOS 为 `~/Library/Application Support/com.sunscreen.app/sunscreen.db`）。应用每天首次启动自动生成 JSON 备份到 `.../com.sunscreen.app/backups/`，仅保留最近 7 份；手动导出的备份保存在用户选择的位置。
- **国际化**：文案只能来自 `src/locales/*.json`，新增 key 需同步全部 22 个语言文件。

## 隐私

- 智能亮度默认关闭；开启后仅在内存中生成低分辨率临时采样并统计明暗比例，不保存、不上传任何截图或像素数据
- 除此可选项外，不采集屏幕截图或屏幕内容
- 不上传使用数据、配置或显示器信息
- 无远端数据库、无账号、无后台遥测
- 核心功能完全离线可用

## 分发与更新

- 通过 GitHub Releases 分发；每个版本同时提供 macOS（Apple Silicon DMG）与 Windows（x64）安装包
- 应用内更新：每天自动检查最新 GitHub Release（设置页也可手动检查），在应用内下载并校验签名后安装、自动重启
- 自动任务仅在应用运行期间执行，完全退出后不会继续

## 参与贡献

欢迎提交 Issue 与 Pull Request！开始前请阅读 [贡献指南](./CONTRIBUTING.md)（[English](./CONTRIBUTING.en.md)）、[行为准则](./CODE_OF_CONDUCT.md) 与 [安全策略](./SECURITY.md)。安全漏洞请通过 GitHub 私密漏洞报告功能提交，勿公开 Issue。

本项目基于 [MIT License](./LICENSE) 开源。

## 文档

| 文件 | 用途 |
| --- | --- |
| [`CLAUDE.md`](./CLAUDE.md) | 完整项目知识库：功能、技术栈、结构、命令、架构、平台能力、隐私 |
| [`AGENTS.md`](./AGENTS.md) | Agent 操作手册：编码规范、工作流程、打包发布、DoD |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) / [`CONTRIBUTING.en.md`](./CONTRIBUTING.en.md) | 贡献指南（中文 / English） |
| [`SECURITY.md`](./SECURITY.md) | 安全策略与漏洞报告方式 |
| [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) | 社区行为准则 |
| [`LICENSE`](./LICENSE) | MIT 开源许可证 |
| [`CHANGELOG.md`](./CHANGELOG.md) | 版本更新日志：各版本新增功能与问题修复 |
| [`docs/screenshots/`](./docs/screenshots/) | 深浅色主题与多语言 / RTL 界面截图 |
| [`scripts/`](./scripts/) | 语言校验、截图、冒烟测试、图标生成 |
