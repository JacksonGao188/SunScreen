# SunScreen · 晴幕

轻量、本地优先的屏幕护眼与色彩管理软件。基于 **Tauri 2 + React 19 + TypeScript + Rust + SQLite** 构建，无需注册、登录或联网。

> 让每一块屏幕，都更舒适。

## 功能

- 首页控制台：护眼总开关、当前模式、亮度 / 色温实时调节、效果预览、快捷模式、自动调节状态
- 多显示器管理：每台显示器独立保存亮度、色温、RGB、Gamma、对比度、饱和度；支持同步所有显示器
- 护眼模式与预设：8 个内置模式（日间 / 暖光 / 夜间 / 阅读 / 编程 / 设计 / 观影 / 睡前），支持创建、编辑、复制、删除自定义预设
- 自动调节：按星期与时间段切换预设；手动经纬度计算日出日落，并在过渡时间内平滑混合日间 / 夜间预设
- 休息提醒：20-20-20 计时、桌面通知、提示音、全屏休息提醒
- 使用统计：本地记录护眼时长与模式分布（近 7 天），可清除
- 系统集成：系统托盘、快速预设、全局快捷键（含“重置所有显示器”与冲突检测）、开机启动、关闭窗口驻留托盘；切换语言时系统菜单与托盘菜单即时同步
- 完整离线：SQLite 本地数据库，JSON 备份导入 / 导出；无遥测、无远端数据库

## 技术栈

| 层 | 技术 |
| --- | --- |
| UI | React 19、TypeScript、Vite、Tailwind CSS、shadcn/ui 风格组件、Radix UI、Lucide、sonner |
| 状态 | Zustand |
| 路由 / 国际化 | React Router、i18next（简体中文 / English） |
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

### 环境要求

- Node.js 20.19+（本项目在 22.x 上开发）
- Rust 1.94+（当前 Tauri 2 / 插件要求；本项目在 1.100 上构建）
- macOS 构建需要 Xcode Command Line Tools

本项目的 `src-tauri/.cargo/config.toml` 固定使用 USTC 稀疏 crate 镜像，用于绕过部分网络下不可用的机器级 git 镜像。如果你的网络可直连 crates.io，可删除该文件或改为官方源。

## 平台能力与限制

SunScreen 坚持“能力透明”：不把软件滤镜伪装成硬件控制。

| 能力 | macOS | Windows | iPadOS |
| --- | --- | --- | --- |
| 系统级色彩调整 | ✅ Gamma 传输表 | ✅ Gamma Ramp | ❌ 仅应用内 |
| 色温 / RGB / Gamma / 对比度 | ✅ 软件 LUT | ✅ 软件 LUT | ✅ 应用内 |
| 硬件亮度 | ❌ 无公开 API | ✅ DDC/CI（显示器支持时） | ❌ |
| 软件亮度 | ✅ | ✅ | ✅ 应用内 |
| 饱和度 | ⚠️ 每通道近似 | ⚠️ 每通道近似 | ✅ 应用内 |
| 多显示器 | ✅ | ✅ | — |
| 显示器热插拔 | ✅ CG 回调 | ⚠️ 前台刷新兜底 | — |
| 托盘 / 全局快捷键 / 开机启动 | ✅ | ✅ | ❌ 系统不允许 |

说明：

- **macOS** 亮度通过 Gamma 传输表模拟（公开 API 不提供背光控制）。首次修改前会读取并保存原始 1024 级传输表，退出、关闭护眼或重置时精确恢复；异常退出后下次启动会检测未完成记录并恢复 ColorSync 默认值。
- **Windows** 优先使用 DDC/CI 控制背光，不支持时回退到 Gamma。该模块需要在 Windows 上实际构建与验证（当前开发环境为 macOS）。
- **iPadOS** 不允许第三方应用施加系统级滤镜，UI 会明确标记“仅应用内”，且该平台不显示桌面级快捷键 / 托盘设置。
- 灰度 / 黑白模式需要操作系统级画面合成，无法通过 Gamma 表真实实现，因此当前版本不提供，避免误导。
- 自动任务仅在应用运行期间执行；完全退出后不会继续。日出日落基于手动经纬度本地计算，不请求定位权限。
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

界面截图位于 `docs/screenshots/`（深色与浅色主题）。`scripts/screenshot.mjs` 会在浏览器预览模式下用本机 Chrome 生成全部页面的深浅色截图到 `/tmp/sunscreen-shots`。`scripts/smoke.mjs` 执行 UI 交互冒烟测试（应用预设、调节、增删预设与任务、主题切换、计时器）。

## 隐私

- 不采集屏幕截图或屏幕内容
- 不上传使用数据、配置或显示器信息
- 无远端数据库、无账号、无后台遥测
- 核心功能完全离线可用
