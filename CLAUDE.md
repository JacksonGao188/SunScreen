# SunScreen（晴幕）

轻量、本地优先的屏幕护眼与色彩管理软件。基于 **Tauri 2 + React 19 + TypeScript + Rust + SQLite** 构建，无需注册、登录或联网，无遥测、无远端数据库。

> 让每一块屏幕，都更舒适。

- Agent 操作手册（编码规范 / 工作流程 / 打包发布）：[`AGENTS.md`](./AGENTS.md)
- 项目记忆：[`.claude/memory/`](./.claude/memory/MEMORY.md)

## 功能

- 首页控制台：护眼总开关、当前模式、亮度 / 色温实时调节、效果预览、快捷模式、自动调节状态
- 多显示器管理：每台显示器独立保存亮度、色温、RGB、Gamma、对比度、饱和度；支持同步所有显示器
- 护眼模式与预设：8 个内置模式（日间 / 暖光 / 夜间 / 阅读 / 编程 / 设计 / 观影 / 睡前），支持创建、编辑、复制、删除自定义预设；编辑预设时参数实时应用到屏幕，取消/关闭自动恢复原状态，保存后默认应用
- 智能亮度：综合平均亮度、浅色 / 高光区域占比与对比度计算舒适度，动态微调当前模式的亮度（约 0.5 秒平滑过渡、带防抖）；只会在该模式亮度基础上向下调整，可在设置中调整 0–10 调节力度（默认 5）以及最低 / 最高亮度；默认关闭，macOS 需要“屏幕录制”权限
- 自动调节：按星期与时间段切换预设；手动经纬度或 macOS 系统定位计算日出日落，并在过渡时间内平滑混合日间 / 夜间预设
- 休息提醒：20-20-20 计时、桌面通知、提示音、全屏休息提醒；工作时长 1–120 分钟、休息时长 20 秒、40 秒或 1–20 分钟（整分钟）可调；开启全屏提醒后，提醒页面覆盖所有显示器（macOS 上会从其他程序的全屏空间切换过来），独立倒计时休息时长后自动关闭并重新开始工作计时；「5 分钟后提醒」会把工作时长设为 5 分钟并开始 5 分钟倒计时
- 使用统计：本地记录护眼时长与模式分布（近 7 天），可清除
- 系统集成：系统托盘、快速预设、全局快捷键（含“重置所有显示器”与冲突检测）、开机启动、关闭窗口驻留托盘；切换语言时系统菜单与托盘菜单即时同步
- 完整离线：SQLite 本地数据库，JSON 备份导入 / 导出；无遥测、无远端数据库

## 技术栈

| 层 | 技术 | 说明 |
| --- | --- | --- |
| UI | React 19、TypeScript、Vite、Tailwind CSS、shadcn/ui 风格组件、Radix UI、Lucide、sonner | 前端界面 |
| 状态 | Zustand | 客户端状态（`src/stores/`） |
| 路由 / 国际化 | React Router、i18next | 22 种语言（含 RTL） |
| 桌面 | Tauri 2、Rust | 桌面壳与原生能力 |
| 数据库 | SQLite（rusqlite bundled，WAL、外键、版本化迁移） | 本地持久化 |
| 原生能力 | Quartz Display Services（macOS）、DDC/CI + Gamma Ramp（Windows）、应用内滤镜（iPadOS） | 平台适配层 |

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
│   │   ├── commands/             # #[tauri::command] 入口（display/presets/schedules/settings/location/usage/backup/shortcuts/updates）
│   │   ├── platform/             # macos / windows / ios / fallback 适配器
│   │   ├── display/              # DisplayAdapter 抽象与状态恢复逻辑
│   │   ├── screen/               # macOS 屏幕明暗采样（智能亮度，ScreenCaptureKit，含单元测试）
│   │   ├── color/                # 色温与传输表算法（含单元测试）
│   │   ├── storage/              # SQLite 迁移（模块内嵌）、预设、任务、统计、备份
│   │   ├── i18n.rs menu.rs tray.rs state.rs models.rs error.rs
│   │   └── lib.rs / main.rs
│   ├── tauri.conf.json
│   └── entitlements.plist        # App Sandbox 权限
├── scripts/                      # validate-locales / screenshot / smoke / i18n-shots / generate-icon
├── docs/screenshots/             # 深浅色与多语言 / RTL 截图
└── CLAUDE.md / AGENTS.md
```

## 常用命令与环境

```bash
pnpm install
pnpm dev                  # 浏览器预览（自动使用 mock 后端，不操作真实显示器）
pnpm tauri dev            # 启动桌面应用
pnpm build                # tsc --noEmit + vite build
pnpm test                 # Vitest
cd src-tauri && cargo test
pnpm validate:locales     # 校验 22 个语言文件键一致性
```

辅助脚本（均需先启动 `pnpm dev` 或用 `pnpm preview` 提供服务）：

- `node scripts/screenshot.mjs [baseUrl]` — 用本机 Chrome 生成全部页面深浅色截图到 `/tmp/sunscreen-shots`
- `node scripts/smoke.mjs [baseUrl]` — 浏览器预览 + mock 后端的 UI 交互冒烟测试
- `node scripts/i18n-shots.mjs` — 多语言 / RTL 截图
- `node scripts/generate-icon.mjs` — 生成应用图标

环境要求：

- Node.js 20.19+（本项目在 22.x 上开发）
- Rust 1.94+（当前 Tauri 2 / 插件要求；本项目在 1.100 上构建）
- macOS 构建需要 Xcode Command Line Tools

本项目的 `src-tauri/.cargo/config.toml` 固定使用 USTC 稀疏 crate 镜像，用于绕过部分网络下不可用的机器级 git 镜像。如果你的网络可直连 crates.io，可删除该文件或改为官方源。

## 架构要点

- **前后端桥接**：前端所有 Rust 调用统一走 [`src/services/backend.ts`](src/services/backend.ts) 的 `call()`；在普通浏览器中自动切换到 `mockBackend`，因此每次新增/修改 `#[tauri::command]` 时，需同步 `src/services/mockBackend.ts`（必要时 `mockData.ts`），保证 `pnpm dev` 可独立调试。
- **平台适配**：能力差异集中在 `src-tauri/src/platform/`，通过统一 `DisplayAdapter` 接口对外暴露；iPad 只做应用内滤镜，不虚构系统级控制。
- **安全恢复**：退出、崩溃或切换预设失败时必须恢复原始显示器状态；相关逻辑在 `src-tauri/src/lib.rs` 的 `restore_displays` 与 `display/`、`storage/` 恢复状态中，修改时不要破坏这条兜底链路。macOS 首次修改前会读取并保存原始 1024 级 Gamma 传输表，退出、关闭护眼或重置时精确恢复。
- **本地数据**：SQLite 文件 `sunscreen.db` 位于应用数据目录（macOS 为 `~/Library/Application Support/com.sunscreen.app/sunscreen.db`）；迁移在 `storage` 模块内嵌执行。应用每天首次启动自动生成一份 JSON 备份到 `.../com.sunscreen.app/backups/`，仅保留最近 7 份；手动导出的备份保存在用户选择的位置，所有备份都不上传。
- **国际化**：文案只能来自 `src/locales/*.json`，禁止硬编码中文；原生应用菜单与托盘菜单由同一份语言文件驱动，切换语言即时同步。新增 key 需同步全部 22 个语言文件并通过 `pnpm validate:locales`。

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
| 智能亮度（画面明暗采样） | ✅ macOS 14+，需屏幕录制权限 | ❌ 当前版本 | ❌ |
| 多显示器 | ✅ | ✅ | — |
| 显示器热插拔 | ✅ CG 回调 | ⚠️ 前台刷新兜底 | — |
| 托盘 / 全局快捷键 / 开机启动 | ✅ | ✅ | ❌ 系统不允许 |

说明：

- **macOS** 亮度通过 Gamma 传输表模拟（公开 API 不提供背光控制）。首次修改前会读取并保存原始 1024 级传输表，退出、关闭护眼或重置时精确恢复；异常退出后下次启动会检测未完成记录并恢复 ColorSync 默认值。每个 GitHub Release 会附带 Apple Silicon DMG（ad-hoc 签名、未公证）。
- **Windows** 优先使用 DDC/CI 控制背光，不支持时回退到 Gamma。该模块由 GitHub Actions 的 Windows runner 构建验证，安装包通过 GitHub Releases 分发；真机显示行为仍需在 Windows 设备上验证。
- **iPadOS** 不允许第三方应用施加系统级滤镜，UI 必须明确标记“仅应用内”，且该平台不显示桌面级快捷键 / 托盘设置。
- 灰度 / 黑白模式需要操作系统级画面合成，无法通过 Gamma 表真实实现，因此当前版本不提供，避免误导。
- **Sidecar / AirPlay 虚拟显示器**：macOS 不会对这类虚拟显示器应用 Gamma 表，因此自动将其从显示器列表中过滤，不显示、不参与预设与同步。
- **macOS 系统定位**：打包后的 `SunScreen.app` 可点击自动化页面中的“使用当前位置”，首次使用会请求 macOS 定位权限；位置仅用于本机计算日出日落，不会上传或写入日志。开发模式直接运行 raw 二进制时系统无法弹出权限说明，按钮会自动隐藏。若拒绝了定位权限，可在 macOS「系统设置 → 隐私与安全性 → 定位服务」中重新开启；拒绝或系统不支持时仍可手动输入经纬度。
- **智能亮度**：仅在开关开启且护眼总开关运行时生效，每 1.5 秒通过 ScreenCaptureKit 在本机生成一次低分辨率临时采样，随即丢弃画面数据。每帧先按感知亮度统计：平均亮度 L、浅色区域比例 W（像素亮度² 的均值）、高光比例 H（亮度 ≥ 0.90 的像素占比）和归一化 RMS 对比度 C，再计算综合舒适度 S = 0.4L + 0.3W + 0.2H + 0.1C。S 越高说明画面越亮、越刺眼；目标亮度按 S 平滑下调：力度 0–10（默认 5）控制幅度，默认档位下亮白画面最多降低 60%，暗画面保留约 5% 的基础下调以减少明暗切换时的回弹；结果仍受设置页中的最低 / 最高亮度限制。只有目标变化超过防抖阈值（或用户修改预设、亮度上下限）时才重新调节，过渡约 0.5 秒。智能亮度只覆盖亮度，色温、RGB、Gamma、对比度、饱和度等其他参数保持当前模式不变。需要 macOS 14+。首次开启需要授予“屏幕录制”权限；采样不保存截图、不上传，仅在出错时写入本机 `smart-brightness.log`（不含画面内容）。macOS 15+ 首次使用会询问是否允许直接读取屏幕，并可能定期提示本应用访问过屏幕；这是系统隐私保护，应用无法关闭。
- 自动任务仅在应用运行期间执行；完全退出后不会继续。
- **更新**：通过 GitHub Releases 分发。启动后每天自动检查一次最新 Release（设置页也可手动检查）；发现新版本时可在应用内下载、校验签名并安装，随后自动重启。更新清单为 Release 中的 `latest.json`，只访问 GitHub 公开端点，不上传任何用户数据；仅 macOS / Windows 桌面版支持，iPadOS 不提供应用内更新。
- 饱和度受系统色彩表（逐通道）限制，为软件近似效果，UI 中会标注。

## 支持语言

简体中文、繁體中文、English、हिन्दी、Español、العربية、Français、বাংলা、Português (Brasil)、Bahasa Indonesia、اردو、Русский、Deutsch、日本語、Naijá (Nigerian Pidgin)、العربية المصرية、मराठी、Tiếng Việt、తెలుగు、Kiswahili、Hausa、한국어。

- 原生应用菜单与托盘菜单会随语言即时切换，并由同一份语言文件驱动。
- 阿拉伯语、埃及阿拉伯语和乌尔都语启用 RTL 布局（侧边栏、滑杆、图标方向、对话框关闭按钮等）。
- 时长 / 统计数字使用 `Intl.NumberFormat` 按语言格式化。

## 隐私

- 智能亮度默认关闭；开启后仅在内存中生成低分辨率临时采样并统计明暗比例，不保存、不上传任何截图或像素数据
- 除此可选项外，不采集屏幕截图或屏幕内容
- 不上传使用数据、配置或显示器信息
- 无远端数据库、无账号、无后台遥测
- 核心功能完全离线可用

## CodeGraph 代码图谱（优先使用）

索引位于 `.codegraph/codegraph.db`。**阅读源码前优先调用 `codegraph_explore`**（Read-equivalent：源码 + 调用链 + 影响范围）。已返回的文件内容不要再重复 Read。

- 架构/定位/Bug 排查：直接问 `codegraph_explore`
- 单符号追调用链：`codegraph_node` / `codegraph_callers` / `codegraph_callees` / `codegraph_impact`
- 变更且编译通过后：执行 `codegraph index --force`
- 配置：`.mcp.json` 注册 `codegraph` MCP server（`codegraph serve --mcp`）；`.claude/settings.json` 的 `UserPromptSubmit` hook 会运行 `codegraph prompt-hook` 自动注入结构上下文

索引覆盖 `src/` 与 `src-tauri/src/` 的 TypeScript、TSX、Rust 代码。

## 项目规则

1. 所有输出语言为中文，格式清晰、分段明确。
2. 遵循现有代码规范、目录结构、命名风格；前端路径别名使用 `@/`。
3. 修改前先阅读原有代码，保证兼容性；优先复用现有工具类与公共方法。
4. **前后端同步**：新增/修改 Tauri command 时，同时更新 `src/services/*` 与 `mockBackend.ts`。
5. **国际化**：新增/修改界面文案必须同步 22 个 locale，并运行 `pnpm validate:locales`。
6. **CodeGraph**：代码变更且编译通过后必须执行 `codegraph index --force`。详见 [run-codegraph-index-after-changes](.claude/memory/run-codegraph-index-after-changes.md)。
7. **分发渠道**：通过 GitHub Releases 开源分发；每个 Release 同时发布 macOS（Apple Silicon DMG，ad-hoc 签名未公证）与 Windows（x64，未签名）安装包，并附带 `latest.json` 与应用内更新签名产物（`.github/workflows/release.yml`）。应用内更新使用 `tauri-plugin-updater`，只能从 GitHub Release 下载且必须通过签名校验。详见 [github-releases-distribution](.claude/memory/github-releases-distribution.md)。
8. **Git**：除非用户明确要求分支或 PR，直接提交到 `master`。详见 [commit-directly-on-master](.claude/memory/commit-directly-on-master.md)。

## 补充参考（`.claude/memory/`）

| 规则 | Memory | 内容 |
| --- | --- | --- |
| CodeGraph | [run-codegraph-index-after-changes](.claude/memory/run-codegraph-index-after-changes.md) | 索引更新时机与原因 |
| 分发渠道 | [github-releases-distribution](.claude/memory/github-releases-distribution.md) | GitHub Releases、应用内更新、签名密钥 |
| Git | [commit-directly-on-master](.claude/memory/commit-directly-on-master.md) | 直接提交 master |

## 文档索引

| 文件 | 用途 |
| --- | --- |
| [`AGENTS.md`](./AGENTS.md) | Agent 操作手册：编码规范、工作流程、打包发布、红线、DoD |
| [`.claude/memory/`](./.claude/memory/MEMORY.md) | 项目记忆：CodeGraph、分发、Git 约定 |
| [`docs/screenshots/`](./docs/screenshots/) | 深浅色主题与多语言 / RTL 界面截图 |
| [`scripts/`](./scripts/) | 语言校验、截图、冒烟测试、图标生成 |
