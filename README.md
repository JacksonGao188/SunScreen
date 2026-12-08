# SunScreen · 晴幕

轻量、本地优先的屏幕护眼与色彩管理软件。基于 **Tauri 2 + React 19 + TypeScript + Rust + SQLite** 构建，无需注册、登录或联网。

> 让每一块屏幕，都更舒适。

## 功能

- 首页控制台：护眼总开关、当前模式、亮度 / 色温实时调节、效果预览、快捷模式、自动调节状态
- 多显示器管理：每台显示器独立保存亮度、色温、RGB、Gamma、对比度、饱和度；支持同步所有显示器
- 护眼模式与预设：8 个内置模式（日间 / 暖光 / 夜间 / 阅读 / 编程 / 设计 / 观影 / 睡前），支持创建、编辑、复制、删除自定义预设；编辑预设时参数会实时应用到屏幕，取消/关闭自动恢复原状态，保存后默认应用
- 自动调节：按星期与时间段切换预设；手动经纬度或 macOS 系统定位计算日出日落，并在过渡时间内平滑混合日间 / 夜间预设
- 休息提醒：20-20-20 计时、桌面通知、提示音、全屏休息提醒
- 使用统计：本地记录护眼时长与模式分布（近 7 天），可清除
- 系统集成：系统托盘、快速预设、全局快捷键（含“重置所有显示器”与冲突检测）、开机启动、关闭窗口驻留托盘；切换语言时系统菜单与托盘菜单即时同步
- 完整离线：SQLite 本地数据库，JSON 备份导入 / 导出；无遥测、无远端数据库

## 技术栈

| 层 | 技术 |
| --- | --- |
| UI | React 19、TypeScript、Vite、Tailwind CSS、shadcn/ui 风格组件、Radix UI、Lucide、sonner |
| 状态 | Zustand |
| 路由 / 国际化 | React Router、i18next（22 种语言，含 RTL） |
| 桌面 | Tauri 2、Rust |
| 数据库 | SQLite（rusqlite bundled，WAL、外键、版本化迁移） |
| 原生能力 | Quartz Display Services（macOS）、DDC/CI + Gamma Ramp（Windows）、应用内滤镜（iPadOS） |

## 开发

```bash
pnpm install
pnpm dev              # 浏览器预览（使用内置 mock，不操作真实显示器）
pnpm tauri dev        # 启动桌面应用
pnpm build            # 前端类型检查 + 生产构建
pnpm test             # Vitest
cd src-tauri && cargo test   # Rust 单元测试
```

打包：

```bash
pnpm tauri build              # 生成当前平台安装包
pnpm tauri build --debug --no-bundle   # 仅生成可执行文件，便于本地验证
```

macOS 本地测试定位权限时，建议对 `.app` 做临时 ad-hoc 签名（正式发布请使用 Developer ID）：

```bash
codesign --force --deep --sign - "src-tauri/target/debug/bundle/macos/SunScreen.app"
```

### Mac App Store 与更新

- 构建已启用 App Sandbox，权限见 `src-tauri/entitlements.plist`（沙盒、网络客户端、用户选择文件、定位）。提交前需使用 3rd Party Mac Developer Application 证书签名并打包 `.pkg`。
- 更新由 App Store 分发，应用**不会**自行下载或安装更新。启动后每天最多检查一次 App Store 线上版本；发现新版本时提示用户，并打开 App Store 的“更新”页面。
- 检查更新只需访问 `https://itunes.apple.com/lookup`，不会上传任何用户数据。设置页也提供手动“检查更新”。
- 每次发布请同步更新 `src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 和 `package.json` 中的版本号。

### 环境要求

- Node.js 20.19+（本项目在 22.x 上开发）
- Rust 1.94+（当前 Tauri 2 / 插件要求；本项目在 1.100 上构建）
- macOS 构建需要 Xcode Command Line Tools

本项目的 `src-tauri/.cargo/config.toml` 固定使用 USTC 稀疏 crate 镜像，用于绕过部分网络下不可用的机器级 git 镜像。如果你的网络可直连 crates.io，可删除该文件或改为官方源。

## 支持语言

简体中文、繁體中文、English、हिन्दी、Español、العربية、Français、বাংলা、Português (Brasil)、Bahasa Indonesia、اردو、Русский、Deutsch、日本語、Naijá (Nigerian Pidgin)、العربية المصرية、मराठी、Tiếng Việt、తెలుగు、Kiswahili、Hausa、한국어。

- 原生应用菜单与托盘菜单会随语言即时切换，并由同一份语言文件驱动。
- 阿拉伯语、埃及阿拉伯语和乌尔都语启用 RTL 布局（侧边栏、滑杆、图标方向、对话框关闭按钮等）。
- 时长/统计数字使用 `Intl.NumberFormat` 按语言格式化。

## 平台能力与限制

SunScreen 坚持“能力透明”：不把软件滤镜伪装成硬件控制。

| 能力 | macOS | Windows | iPadOS |
| --- | --- | --- | --- |
| 系统级色彩调整 | ✅ Gamma 传输表 | ✅ Gamma Ramp | ❌ 仅应用内 |
| 色温 / RGB / Gamma / 对比度 | ✅ 软件 LUT | ✅ 软件 LUT | ✅ 应用内 |
| 硬件亮度 | ❌ 无公开 API | ✅ DDC/CI（显示器支持时） | ❌ |
| 软件亮度 | ✅ | ✅ | ✅ 应用内 |
| 饱和度 | ⚠️ 每通道近似 | ⚠️ 每通道近似 | ✅ 应用内 |
| 系统定位（日出日落） | ✅ 打包版 + 系统授权 | ❌ 手动经纬度 | ❌ 手动经纬度 |
| 多显示器 | ✅ | ✅ | — |
| 显示器热插拔 | ✅ CG 回调 | ⚠️ 前台刷新兜底 | — |
| 托盘 / 全局快捷键 / 开机启动 | ✅ | ✅ | ❌ 系统不允许 |

说明：

- **macOS** 亮度通过 Gamma 传输表模拟（公开 API 不提供背光控制）。首次修改前会读取并保存原始 1024 级传输表，退出、关闭护眼或重置时精确恢复；异常退出后下次启动会检测未完成记录并恢复 ColorSync 默认值。
- **Windows** 优先使用 DDC/CI 控制背光，不支持时回退到 Gamma。该模块需要在 Windows 上实际构建与验证（当前开发环境为 macOS）。
- **iPadOS** 不允许第三方应用施加系统级滤镜，UI 会明确标记“仅应用内”，且该平台不显示桌面级快捷键 / 托盘设置。
- 灰度 / 黑白模式需要操作系统级画面合成，无法通过 Gamma 表真实实现，因此当前版本不提供，避免误导。
- **Sidecar / AirPlay 虚拟显示器**：macOS 不会对这类虚拟显示器应用 Gamma 表，因此 SunScreen 自动将其从显示器列表中过滤，不显示、不参与预设与同步。
- **macOS 系统定位**：打包后的 `SunScreen.app` 可点击自动化页面中的“使用当前位置”，首次使用会请求 macOS 定位权限；位置仅用于本机计算日出日落，不会上传或写入日志。开发模式直接运行 raw 二进制时系统无法弹出权限说明，按钮会自动隐藏。
- 若拒绝了定位权限，可在 macOS「系统设置 → 隐私与安全性 → 定位服务」中重新开启；拒绝或系统不支持时仍可手动输入经纬度。
- 自动任务仅在应用运行期间执行；完全退出后不会继续。
- **更新**：Mac App Store 版只能由 App Store 安装更新；应用内检查只做版本提示并跳转到 App Store，不下载可执行代码。
- 饱和度受系统色彩表（逐通道）限制，为软件近似效果，UI 中会标注。

## 项目结构

```
src/                     前端
  components/            UI、控件、显示器卡片、预设、布局
  pages/                 首页 / 显示器 / 护眼模式 / 自动调节 / 休息提醒 / 统计 / 设置
  services/              统一 Service 层 + 浏览器 mock 后端
  stores/                Zustand 状态
  locales/               中文 / English
src-tauri/
  src/color/             色温与传输表算法（含单元测试）
  src/platform/          macOS / Windows / iPadOS 适配器
  src/display/           DisplayAdapter 抽象
  src/storage/           SQLite 迁移、预设、任务、统计、备份
  src/commands/          Tauri 命令
  src/tray.rs            系统托盘
  migrations 由 storage 模块内嵌执行
```

### 数据位置

数据库文件 `sunscreen.db` 位于 Tauri 应用数据目录（macOS 通常为
`~/Library/Application Support/com.sunscreen.app/sunscreen.db`）。应用每天首次启动时会自动生成一份 JSON 备份到
`.../com.sunscreen.app/backups/`，仅保留最近 7 份；手动导出的备份保存在你选择的位置。所有备份都不会上传。

## 截图

界面截图位于 `docs/screenshots/`（深色与浅色主题），多语言与 RTL 截图位于 `docs/screenshots/i18n/`。`scripts/screenshot.mjs` 会在浏览器预览模式下用本机 Chrome 生成全部页面的深浅色截图到 `/tmp/sunscreen-shots`。`scripts/smoke.mjs` 执行 UI 交互冒烟测试（应用预设、调节、增删预设与任务、主题切换、计时器）。

## 隐私

- 不采集屏幕截图或屏幕内容
- 不上传使用数据、配置或显示器信息
- 无远端数据库、无账号、无后台遥测
- 核心功能完全离线可用
