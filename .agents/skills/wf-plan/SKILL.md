---
name: wf-plan
description: Explore the codebase and write an implementation plan to docs/plans/ before coding. Use for new features, changes touching more than ~3 files, schema or API changes, or any ambiguous request. Stops for owner approval in Involved mode.
---

# Plan

Goal: agree on *what* and *how* before writing code, so the owner reviews a short plan instead of a large diff.

## Steps

1. **Clarify** — Restate the request in one or two sentences. Involved mode: if a decision only the owner can make is unclear (scope, UX, trade-off), ask now — at most 3 concise questions. Otherwise ask nothing; follow your recommendation for every open point, including major decisions, and record them. Only the always-ask items in `AGENTS.md` are never decided by you. Either way, list defaults as assumptions.
2. **Explore** — Read the code paths, tests and docs involved. Note existing patterns to follow. Do not modify code yet.
3. **Tidy docs** — Run the `wf-docs` skill in mode A (before planning). Docs-only edits are allowed here; record them in the plan's 「文件整理」 section.
4. **Design** — If the task adds or reshapes any user interface (web, desktop, mobile, TUI, CLI output), run the `wf-design` skill now: study the content and needs, consult references, think through options, then write the direction. Skip for tasks without UI.
5. **Write the plan** to `docs/plans/YYYY-MM-DD-<short-kebab-slug>.md` in **Traditional Chinese (zh-TW, Taiwan usage)** using the template below. Keep file paths, identifiers and commands in their original form.
6. **Involved mode — stop.** Summarize the plan in chat (zh-TW) and wait for explicit approval. Do not start implementing in the same turn.
   **Otherwise — continue.** Post a 3–5 line summary of the plan in chat, then start implementing.
7. Before implementing (after approval in Involved mode), create your branch from the latest `develop` (see Git in `AGENTS.md`); split independent work into separate branches when it makes reviews easier. Implement step by step. If reality diverges from the plan, update the plan file and tell the owner.

## Plan template

```markdown
# <標題>

- 日期：YYYY-MM-DD
- 狀態：草稿 | 已核准 | 完成
- PR：<交付後補上連結>

## 目標
<要解決什麼問題、為什麼>

## 範圍
- 包含：...
- 不包含：...

## 設計方向
- <wf-design 的摘要與 `docs/design.md` 連結；沒有介面就寫「不適用」>

## 文件整理
- <wf-docs 模式 A 的結果，沒有就寫「無」>

## 假設
- ...

## 設計
<做法、關鍵決策與考慮過的替代方案>

## 步驟
1. [ ] <小步驟，每步都能獨立驗證> — 影響檔案：`path/to/file`
2. [ ] ...

## 驗證方式
- 測試：<要新增或修改的測試>
- 指令：<要執行的指令>
- 手動確認：<若有>

## 風險
- ...
```

## Rules

- For web apps, define the API contract (routes, request and response shapes) in the plan before implementing either side.

- Each step must be small enough to implement and verify on its own.
- Prefer extending existing patterns over introducing new abstractions.
- No code changes during planning, except throwaway exploration you revert. Doc fixes from `wf-docs` are the only allowed edits.
