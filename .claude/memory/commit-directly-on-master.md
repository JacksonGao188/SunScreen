---
name: commit-directly-on-master
description: 在本仓库提交时直接提交到 master，不创建功能分支
metadata:
  type: feedback
---

当用户要求提交时，直接 `git add -A` + `git commit` 到 `master`，不要先创建功能分支。

**Why:** 之前创建 `feat/app-store-update-check` 分支并在该分支提交后，用户明确回复“直接进master提交啊”——他们希望提交落在 master，而不是旁支分支。

**How to apply:** 除非用户明确要求分支或 PR，否则在本仓库直接提交到 `master`。

[[app-store-only-distribution]] [[run-codegraph-index-after-changes]]
