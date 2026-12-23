# 贡献指南

感谢你愿意为 SunScreen（晴幕）做出贡献！[English](./CONTRIBUTING.en.md)

## 开始之前

- 提交 Issue 前请先搜索是否已有相同问题。
- 较大的功能或行为变更，请先开 Issue 讨论方案，避免无效开发。
- 参与本项目即表示你同意遵守 [行为准则](./CODE_OF_CONDUCT.md)，你的贡献将以 [MIT 许可证](./LICENSE) 发布。
- 安全漏洞请勿公开提交 Issue，请按 [安全策略](./SECURITY.md) 私下报告。

## 开发环境

- Node.js 20.19+（推荐 22.x）
- pnpm 10+
- Rust 1.94+（macOS 构建需要 Xcode Command Line Tools）

```bash
pnpm install
pnpm dev                  # 浏览器预览（使用 mock 后端，不操作真实显示器）
pnpm tauri dev            # 启动桌面应用
pnpm build                # 类型检查 + 生产构建
pnpm test                 # Vitest
pnpm validate:locales     # 校验 22 个语言文件键一致性
cd src-tauri && cargo test   # Rust 单元测试
```

更多架构与平台说明见 [`CLAUDE.md`](./CLAUDE.md) 与 [`AGENTS.md`](./AGENTS.md)。

## 代码约定

- 前端路径别名使用 `@/`，共享类型放在 `src/types/index.ts`。
- 所有 Rust 调用统一经 `src/services/*` → `backend.call()`；禁止在组件中直接 `invoke()`。
- 新增或修改 `#[tauri::command]` 时，同步更新前端 Service、类型以及 `src/services/mockBackend.ts`，保证 `pnpm dev` 可独立调试。
- 纯逻辑（算法、格式化、校验）放在 `src/lib/` 并补充 Vitest 测试。
- 平台差异集中在 `src-tauri/src/platform/`，通过 `DisplayAdapter` 统一暴露。
- **不要破坏显示恢复链路**：任何显示修改失败、退出或崩溃路径都必须能恢复原始显示器状态。
- **界面文案必须国际化**：所有用户可见文案来自 `src/locales/*.json`，新增 / 修改 key 需同步全部 22 个语言文件，并运行 `pnpm validate:locales`。
- **能力透明**：不把软件滤镜伪装成硬件控制；平台不支持的能力需明确标注或隐藏。
- **本地优先与隐私**：不引入遥测、远端数据库、账号体系、上传用户数据或截图保存能力。

## 提交前检查

- [ ] `pnpm build` 通过
- [ ] `pnpm test` 通过
- [ ] 修改 Rust 代码时 `cd src-tauri && cargo test` 通过
- [ ] 修改文案时 `pnpm validate:locales` 通过
- [ ] 涉及界面改动时，确认浏览器预览与桌面端表现一致
- [ ] 未提交 `dist/`、`release/`、`src-tauri/target/`、数据库或日志等本地产物

## 提交与 Pull Request

- 建议使用 Conventional Commits 风格，如 `fix: ...`、`feat: ...`、`docs: ...`。
- 一个 PR 聚焦单一改动，说明动机、实现方式与测试情况。
- 涉及平台能力、隐私行为或用户可见交互的改动，请在 PR 描述中注明受影响平台与验证方式。
- 提交 PR 后请保持关注，及时回应评审意见或 CI 失败。

## 文档与截图

- 中英文 README 分别在 [`README.zh-CN.md`](./README.zh-CN.md) 与 [`README.md`](./README.md)，更新功能或截图时请同步两者。
- 更新项目截图可先运行 `pnpm preview --host 127.0.0.1 --port 4173`，再执行：

```bash
node scripts/screenshot.mjs http://127.0.0.1:4173 zh-CN /tmp/sunscreen-shots
node scripts/screenshot.mjs http://127.0.0.1:4173 en-US /tmp/sunscreen-shots-en
```

## 许可证

本项目基于 [MIT License](./LICENSE) 开源。
