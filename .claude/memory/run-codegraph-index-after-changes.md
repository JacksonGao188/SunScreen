---
name: run-codegraph-index-after-changes
description: 代码变更并编译通过后执行 codegraph index --force 的时机与失败处理
metadata:
  type: reference
---

补充 CLAUDE.md 中 CodeGraph 规则的背景说明。

## 为什么必须手动执行

CodeGraph 的文件监听器有约 1 秒延迟，且重命名/移动文件操作可能无法被正确追踪。手动执行 `codegraph index --force` 确保索引与代码完全同步。

## 执行时机

在完成所有代码编辑并（至少）编译通过后执行。如果编译还未通过，先修复编译错误。

## 注意事项

- 该命令重建 `.codegraph/codegraph.db`，耗时取决于项目规模，通常几秒
- 不要跳过此步骤 —— 陈旧的索引会导致后续 `codegraph_explore` 查询返回过时信息，浪费 token 并可能产生错误判断
- 本仓库同时包含 TypeScript/TSX 与 Rust 代码，索引会覆盖 `src/` 和 `src-tauri/src/`

**Why:** 代码图谱是预计算的 SQLite 知识图谱，索引滞后会导致查询结果不准确。

**How to apply:** 代码变更完成且编译通过后，执行 `codegraph index --force`。

[[github-releases-distribution]] [[commit-directly-on-master]]
