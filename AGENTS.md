# AGENTS.md

面向 AI Coding Agent 的操作手册（Cursor / Claude Code / Codex 等通用）。完整的项目知识库见 [`CLAUDE.md`](./CLAUDE.md)。

---

## 1. 项目速览

**SunScreen（晴幕）** 是一个轻量、本地优先的屏幕护眼与色彩管理软件：Tauri 2 + React 19 + TypeScript + Rust + SQLite，完全离线，无账号、无遥测、无远端数据库。

通过 **GitHub Releases** 开源分发；每个 GitHub Release 同时提供 **macOS（Apple Silicon DMG，ad-hoc 签名）与 Windows（x64）安装包**，由 `.github/workflows/release.yml` 在 macOS 与 Windows runner 上并行构建后统一上传，并附带应用内更新清单 `latest.json` 与签名产物。

### 技术栈

| 层 | 技术 |
| --- | --- |
| UI | React 19、TypeScript、Vite、Tailwind CSS、shadcn/ui 风格组件、Radix UI、Lucide、sonner |
| 状态 | Zustand |
| 路由 / 国际化 | React Router、i18next（22 种语言，含 RTL） |
| 桌面 | Tauri 2、Rust |
| 数据库 | SQLite（rusqlite bundled，WAL、外键、版本化迁移） |
| 原生能力 | Quartz Display Services（macOS）、DDC/CI + Gamma Ramp（Windows）、应用内滤镜（iPadOS） |

### 不可违背的约束

1. **本地优先**：不引入远端数据库、账号体系、遥测或上传用户数据的能力。
2. **更新必须签名**：应用内更新统一走 `tauri-plugin-updater`，只读取 GitHub Release 的 `latest.json` 并校验签名；不得关闭签名校验或改从其他来源下载可执行代码。iPadOS 不提供应用内更新。
3. **能力透明**：不把软件滤镜伪装成硬件控制；不具备的能力宁可不做，也不能误导用户。
4. **恢复优先**：任何显示修改路径都必须保证退出 / 异常 / 关闭护眼时能恢复原始状态。
5. **回复语言**：中文。

---

## 2. 目录与职责

| 位置 | 职责 |
| --- | --- |
| `src/pages/` | 页面：`Dashboard` / `Displays` / `EyeCare` / `Automation` / `Breaks` / `Statistics` / `Settings` |
| `src/components/` | `common` / `controls` / `display` / `layout` / `presets` / `schedule` / `ui` |
| `src/services/` | Service 层：统一经 `backend.call()` 调用 Rust；`mockBackend.ts` 提供浏览器 mock |
| `src/stores/` | Zustand stores（app / display / preset / reminder / scheduler / settings / smartBrightness） |
| `src/hooks/` | 组合逻辑：`useNow` / `useUsageTracking` / `useSmartBrightness` / `useEffectiveBrightness` |
| `src/lib/` | 纯函数与算法：display / solar / shortcut / smartBrightness / theme / utils（含 Vitest） |
| `src/locales/` | 22 个语言 JSON + `index.ts` 注册 |
| `src/types/index.ts` | 前端共享类型 |
| `src-tauri/src/commands/` | `#[tauri::command]` 入口（display / presets / schedules / settings / location / usage / backup / shortcuts / updates） |
| `src-tauri/src/platform/` | macOS / Windows / iOS / fallback 适配器 |
| `src-tauri/src/display/` | `DisplayAdapter` 抽象与显示器状态恢复 |
| `src-tauri/src/screen/` | macOS 屏幕明暗采样（智能亮度，ScreenCaptureKit，含单元测试） |
| `src-tauri/src/color/` | 色温与传输表算法（含单元测试） |
| `src-tauri/src/storage/` | SQLite 迁移（模块内嵌）、预设、任务、统计、备份 |
| `src-tauri/src/` | `lib.rs` / `main.rs` / `tray.rs` / `menu.rs` / `i18n.rs` / `state.rs` / `models.rs` / `error.rs` |
| `scripts/` | `validate-locales` / `screenshot` / `smoke` / `i18n-shots` / `generate-icon` |
| `docs/screenshots/` | 深浅色与多语言 / RTL 截图 |

- 前端路径别名：`@/` → `src/`
- 页面文件：`src/pages/<Page>/index.tsx`
- 新增 Tauri command 必须同步前端 Service 与浏览器 mock。

---

## 3. 编码规范

### 命名与路径

| 场景 | 约定 |
| --- | --- |
| React 组件文件 | PascalCase，如 `DisplayCard.tsx`、`StrengthSlider.tsx` |
| 页面 | `src/pages/<Page>/index.tsx`，目录 PascalCase |
| hooks | `useXxx.ts` |
| services / stores / lib | camelCase，如 `displayService.ts`、`settingsStore.ts`、`smartBrightness.ts` |
| Rust 模块 | snake_case；类型 / 枚举 CamelCase；命令函数 snake_case |
| 类型 | 统一放 `src/types/index.ts`，禁止在页面里复制 DTO |

### TypeScript / React

- `strict` 开启，且 `noUnusedLocals` / `noUnusedParameters` 生效；提交前必须 `pnpm build` 通过。
- 优先函数组件 + hooks；复用 `src/components/ui/` 与 `src/components/common/` 的现有组件。
- 纯逻辑（算法、格式化、校验）放 `src/lib/` 并补 Vitest，不要塞进组件。
- 避免 `any`；Rust 返回值通过 `src/types/index.ts` 定义类型。

### 状态与数据流

- 客户端状态用 Zustand，按域拆分 store；不要把服务端 / 原生状态复制进多个 store。
- 所有 Rust 调用经 `src/services/*` → `backend.call()`；禁止在组件里直接 `invoke()`。
- 浏览器环境必须可用：新增/修改 command 时同步 `src/services/mockBackend.ts`（必要时 `mockData.ts`）。
- 智能亮度等临时覆盖值不要写回预设；功能关闭时恢复基础配置。

### Rust / Tauri

- 平台差异只放在 `src-tauri/src/platform/`，通过 `DisplayAdapter` 统一接口暴露；不要在命令层写 `cfg(target_os)` 分支堆积。
- 命令返回 `AppResult`，错误经 `src-tauri/src/error.rs` 统一转换；前端由 `normalizeError()` 归一化。
- 修改显示状态前先保存恢复记录；任何失败路径都要走 `restore_displays` / `emergency_restore` 兜底。
- SQLite 迁移在 `storage` 模块内嵌执行；变更 schema 时同时考虑旧数据库升级和备份导入。

### 错误处理与提示

- 前端用 `src/lib/toast.ts` 的 `toastSuccess` / `toastError` / `toastErrorWithAction`；错误文案经 `src/lib/errors.ts` 的 `errors.<code>` 本地化。
- 不向用户暴露原始堆栈或系统错误码；需要诊断时写本机日志（如 `smart-brightness.log`），日志不得包含画面内容或用户数据。
- Rust 端不要 `panic!` 处理可预期的系统 API 失败，返回结构化错误。

### 国际化

- 所有用户可见文案来自 `src/locales/*.json`，禁止硬编码中文或英文。
- 新增 / 修改 key 必须同步全部 22 个语言文件，并运行 `pnpm validate:locales`。
- 原生应用菜单与托盘菜单由同一份语言文件驱动，切换语言要即时同步。
- RTL（`ar-SA` / `ar-EG` / `ur-PK`）：使用 `isRtlLanguage()` 与逻辑方向类名，不要写死 `left/right`。
- 时长 / 数字使用 `Intl.NumberFormat` 按语言格式化。

### UI / 主题

- 基于 Tailwind + shadcn/ui 风格组件；颜色使用主题变量 / `cn()`，不要散落硬编码色值。
- 危险操作（重置所有显示器、清除统计、恢复默认）必须有二次确认。
- 平台不支持的能力要明确标注（iPad“仅应用内”），不显示无效入口。

---

## 4. 工作流程

### 修改前

1. 用 `codegraph_explore` 了解模块与调用链（返回内容等同于已 Read，勿重复打开同一文件）。
2. 确认改动边界：前端 `src/`、Rust `src-tauri/src/`、是否需要同步 mock / locale / 类型。
3. 涉及产品行为时先读 `CLAUDE.md` 的「功能」「平台能力与限制」章节，不要凭印象改交互。

### 修改中

- 最小改动，禁止无关重构；优先复用现有工具函数与组件。
- 修改 Rust command 时同步：类型 → Service → mock → 页面。
- 修改文案时同步 locale；修改平台能力时同步 CLAUDE.md 的能力矩阵。

### 修改后

- [ ] `pnpm build` 通过（含 `tsc --noEmit`）
- [ ] `pnpm test` 通过；改动 Rust 时 `cd src-tauri && cargo test` 通过
- [ ] 改动文案时 `pnpm validate:locales` 通过
- [ ] 需要 UI 验证时运行 `pnpm dev` + `node scripts/smoke.mjs`
- [ ] 有代码变更时执行 `codegraph index --force`
- [ ] 未经用户明确要求：不 commit、不 push

### 禁止 / 谨慎

| 范围 | 说明 |
| --- | --- |
| 用户未点名的删除 | 禁止删除文件或目录 |
| `src-tauri/entitlements.plist`、沙盒配置 | 非需求勿改；macOS 发布构建的 ad-hoc 重签名不带沙盒（否则应用内更新无法替换 `.app`） |
| `src-tauri/.cargo/config.toml` | USTC 镜像为特定网络环境准备，非必要不改 |
| `pnpm-lock.yaml` | 非依赖变更不要动 |
| 显示恢复链路 | `restore_displays` / `emergency_restore` / 恢复记录不可弱化 |
| 隐私边界 | 不新增截图保存、上传、遥测、远端日志 |
| 更新签名密钥 | 私钥只放本机 `~/.tauri/sunscreen.key` 与 GitHub Secrets，禁止入库或写入日志 |

---

## 5. 构建、打包与发布

### 本地开发与验证

```bash
pnpm install
pnpm dev              # 浏览器预览（内置 mock，不操作真实显示器）
pnpm tauri dev        # 启动桌面应用
pnpm build            # 前端类型检查 + 生产构建
pnpm test             # Vitest
cd src-tauri && cargo test   # Rust 单元测试

pnpm tauri build              # 生成当前平台安装包（macOS 为 .app + .dmg）
pnpm tauri build --bundles app        # 只生成 .app，便于手动签名后再封装 DMG
pnpm tauri build --debug --no-bundle  # 仅生成可执行文件，便于本地验证
```

macOS 本地测试定位权限时，建议对 `.app` 做临时 ad-hoc 签名（正式发布请使用 Developer ID）：

```bash
codesign --force --deep --sign - "src-tauri/target/debug/bundle/macos/SunScreen.app"
```

### macOS 本地安装包（arm64，ad-hoc 签名）

没有 Developer ID 证书时，可以打一个只供本机安装的 DMG。以下命令均在仓库根目录执行：

```bash
# 1. 构建 release .app（先跳过 Tauri 自带 DMG）
pnpm tauri build --bundles app

APP="src-tauri/target/release/bundle/macos/SunScreen.app"

# 2. ad-hoc 签名并校验
codesign --force --deep --sign - --timestamp=none "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"

# 3. 用签名后的 .app 生成 DMG（包含 Applications 快捷方式）
STAGE=$(mktemp -d /tmp/sunscreen-dmg.XXXXXX)
cp -R "$APP" "$STAGE/SunScreen.app"
ln -s /Applications "$STAGE/Applications"
DMG="src-tauri/target/release/bundle/dmg/SunScreen_1.3.0_aarch64.dmg"
hdiutil create -volname "SunScreen" -srcfolder "$STAGE" -ov -format UDZO "$DMG"
rm -rf "$STAGE"
hdiutil verify "$DMG"

# 4. 本机安装（也可以打开 DMG 后拖入“应用程序”）
rm -rf /Applications/SunScreen.app
cp -R "$APP" /Applications/

# 5.（可选）整理到 release/ 并生成校验值
mkdir -p release
rm -rf release/SunScreen.app
cp -R "$APP" release/
cp "$DMG" release/
shasum -a 256 release/*.dmg > release/SHA256.txt
```

生成的文件：

- `src-tauri/target/release/bundle/macos/SunScreen.app`
- `src-tauri/target/release/bundle/dmg/SunScreen_1.3.0_aarch64.dmg`

注意事项：

- 当前构建为 **arm64（Apple Silicon）**。Intel Mac 需要额外安装 target 并指定架构，例如 `rustup target add x86_64-apple-darwin` 后使用 `pnpm tauri build --target x86_64-apple-darwin --bundles app`，DMG 文件名也会变为 `x64`。
- ad-hoc 签名**未经过 Apple 公证**，只适合本机使用，不建议直接分发给其他人。若 macOS 首次启动提示来源未知，可右键 App →「打开」。
- **每次重新打包并 ad-hoc 重签名都会改变 cdhash**，macOS 会把它视为新的 App，之前的「屏幕录制」授权会失效。安装新版本后，需要在「系统设置 → 隐私与安全性 → 屏幕录制」中重新启用 SunScreen；如果列表里的旧授权仍显示为开启但实际无效，先执行：

  ```bash
  tccutil reset ScreenCapture com.sunscreen.app
  ```

  再启动 App 并重新授权。首次直接采样时 macOS 还可能弹出“绕过系统私人窗口选择器”提示，需要点「允许」。
- 智能亮度需要 macOS 14+（ScreenCaptureKit）。采样失败的原因会记录在本机 `~/Library/Application Support/com.sunscreen.app/smart-brightness.log`（仅错误信息，不含画面）。
- 如果 `pnpm tauri build` 在 DMG 阶段报 `hdiutil: couldn't unmount ... 资源忙`，通常是上一次打包的临时磁盘映像没有卸载。先查看并强制卸载：

  ```bash
  hdiutil info | grep -E "^/dev/disk|/Volumes"
  hdiutil detach /dev/diskN -force
  ```

  然后重新打包，或直接使用上面的手动 DMG 步骤。
- `release/` 是本地整理安装包的目录（已加入 `.gitignore`），不是 Tauri 的固定输出路径。

### 桌面端打包与 GitHub Release

- 工作流：`.github/workflows/release.yml`，在推送 `v*` 标签或手动 `workflow_dispatch` 时运行，包含 macOS、Windows 与发布三个 job；任一平台缺失产物时发布 job 会失败。
- Windows 产物：NSIS 安装包 `SunScreen_<version>_x64-setup.exe`、MSI 安装包、便携版 ZIP。
- macOS 产物：`SunScreen_<version>_aarch64.dmg`（在 `macos-15` arm64 runner 上以 `--target aarch64-apple-darwin --bundles app` 构建，随后 `codesign --sign -` ad-hoc 签名并手动用 `hdiutil` 封装 DMG）。
- 统一产物：发布 job 汇总两端安装包、生成合并的 `SHA256.txt`，上传到 `v<version>` Release（版本号取自 `src-tauri/tauri.conf.json`，发版前同步三处版本号），并写入带标记的下载说明。
- 发布说明：每次发版前在 `CHANGELOG.md` 新增 `## v<version> — YYYY-MM-DD` 章节，列出该版本新增功能与修复的问题；发布工作流会读取该章节作为 GitHub Release 说明（缺失时回退为自动生成的变更列表）。
- Windows 安装包**未签名**，SmartScreen 会提示未知发布者；macOS DMG 为 **ad-hoc 签名、未公证**，首次打开需在「系统设置 → 隐私与安全性」中允许。更新包本身由 Tauri 更新签名密钥签名并在应用内校验。
- 本地无法在 macOS 上完整交叉编译 Windows（SQLite C 与 MSVC 链接），Windows 构建必须经该工作流验证。

### 应用内更新（GitHub Releases）

- 使用 `tauri-plugin-updater`：`src-tauri/src/commands/updates.rs` 暴露 `check_update` / `install_update`，前端 `src/services/updateService.ts` 经 `backend.call()` 调用，`src/hooks/useUpdateInstaller.ts` 负责下载/安装提示。
- 更新端点固定为 `https://github.com/JacksonGao188/SunScreen/releases/latest/download/latest.json`；公钥配置在 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey`。
- 发布工作流需要两个 GitHub Secrets：`TAURI_SIGNING_PRIVATE_KEY`（本机 `~/.tauri/sunscreen.key` 的完整内容）与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`（当前密钥无密码，可留空）。私钥丢失后无法再签发可被旧版本接受的更新。
- 发布产物：Windows 的 NSIS 安装包及 `.exe.sig`；macOS 在 ad-hoc 签名后用 `pnpm tauri signer sign --app-version <version> SunScreen_<version>_aarch64.app.tar.gz` 生成 `.sig`；发布 job 汇总生成 `latest.json`（`darwin-aarch64` / `windows-x86_64`）并上传 Release。
- 启动后每天最多检查一次（`localStorage` 记录时间），设置页也可手动检查；发现新版本时在应用内下载、校验签名并安装，Windows 由 NSIS 安装器接管，macOS 替换 `.app` 后自动重启。安装前会调用 `restore_displays` 恢复屏幕状态。
- `src-tauri/entitlements.plist` 仍保留 App Sandbox 配置，但发布工作流的 ad-hoc 重签名不带 entitlements，因此实际 DMG 构建未启用沙盒，应用内更新可以替换 `/Applications` 中的 `.app`。不要为已签名的应用重新启用沙盒。
- 每次发布请同步更新 `src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 和 `package.json` 中的版本号。

### 环境要求

- Node.js 20.19+（本项目在 22.x 上开发）
- Rust 1.94+（当前 Tauri 2 / 插件要求；本项目在 1.100 上构建）
- macOS 构建需要 Xcode Command Line Tools

`src-tauri/.cargo/config.toml` 固定使用 USTC 稀疏 crate 镜像，用于绕过部分网络下不可用的机器级 git 镜像。如果网络可直连 crates.io，可删除该文件或改为官方源。

---

## 6. 平台与安全约束

平台能力矩阵与完整说明见 [`CLAUDE.md`](./CLAUDE.md) 的「平台能力与限制」章节，修改平台行为时同步更新该表。核心原则：

- **macOS** 亮度用 Gamma 传输表模拟（公开 API 不提供背光控制），首次修改前保存原始 1024 级传输表。需要屏幕录制权限的功能（智能亮度）在未授权时必须优雅降级并给出系统设置入口。
- **Windows** 优先 DDC/CI，回退 Gamma；该模块必须在 Windows 上实际验证后才能宣称支持。
- **iPadOS** 只能做应用内滤镜，UI 明确标注“仅应用内”；不显示托盘 / 全局快捷键等系统不允许的能力。
- **虚拟显示器**：Sidecar / AirPlay 显示器不支持 Gamma 表，应过滤，不显示、不参与预设与同步。
- **灰度 / 黑白模式**无法通过 Gamma 表真实实现，不提供该功能。
- **自动任务**仅在应用运行期间执行，不要假设退出后仍会触发。

安全与隐私：

- 智能亮度默认关闭；采样仅在内存中统计明暗比例，不保存、不上传截图或像素数据。
- 不采集屏幕内容、不上传使用数据 / 配置 / 显示器信息、无遥测。
- 新增日志前确认不含画面内容、用户数据或密钥。
- 显示状态恢复链路是产品安全底线，不能为了简化实现而移除。

---

## 7. 完成定义（DoD）

- 行为符合需求，未破坏显示恢复、备份导入导出、i18n 与平台降级主链路
- 前端 `pnpm build`、`pnpm test` 通过；Rust 改动 `cargo test` 通过
- 文案改动已同步 22 个 locale 且 `pnpm validate:locales` 通过
- 新增 / 修改 command 已同步 Service、mock 与类型
- 有代码变更时已执行 `codegraph index --force`
- 未关闭更新签名校验，未引入遥测、远端存储或超出平台能力的行为

---

## 8. 文档索引

| 文件 | 用途 |
| --- | --- |
| [`CLAUDE.md`](./CLAUDE.md) | 完整项目知识库：功能、技术栈、结构、命令、架构、平台能力、隐私 |
| [`.claude/memory/`](./.claude/memory/MEMORY.md) | 项目记忆：CodeGraph、分发渠道、Git 约定 |
| [`docs/screenshots/`](./docs/screenshots/) | 深浅色与多语言 / RTL 界面截图 |
| [`scripts/`](./scripts/) | 语言校验、截图、冒烟测试、图标生成 |
