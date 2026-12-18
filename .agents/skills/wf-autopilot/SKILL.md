---
name: wf-autopilot
description: Develop the project continuously on your own - invent features and requirements, optimize, and ship item after item into develop without asking the owner, working on different categories in parallel - until the owner asks to stop, then wrap up to a stable stage (releasing first if asked). Use when the owner says 「開始自主開發」, 「自主開發」, 「autopilot」 or 「繼續自主開發」, and while such a run is in progress.
---

# Autopilot

Goal: the owner only says start and stop. You act as product owner and engineer: decide what the product needs, write the requirements, build them, and keep `develop` (staging) working at all times.

Autopilot follows every Autonomous rule in `AGENTS.md` (never ask; follow your recommendation and record major decisions; always-ask items are implemented up to the action and listed for the owner), plus the rules below.

## Start

1. Read `AGENTS.md`, `docs/README.md` and every doc it lists, and skim the code. Build and run the app if it can run locally.
2. If nothing in the repo or the start message says what the product is for, ask that one question and nothing else. Otherwise never ask.
3. `git fetch`; make sure `develop` exists and contains the latest `main` (see Git in `AGENTS.md`).
4. Create or update `docs/autopilot.md` from the template below. Set 狀態 to 執行中. Record any priority direction from the start message under 優先方向. Define 3–6 categories that fit this project (e.g. 使用者端、合作方端、金流、日常操作、後台與基礎設施) unless the file already has them; the owner may edit them.
5. **Schedules.** If your environment can create recurring scheduled tasks (e.g. Claude Code cloud), make sure exactly one of each exists and record them under 排程:
   - auto-resume: sends 「繼續自主開發」 to this session every 2 hours;
   - weekly research: see `wf-research`.
   Reuse recorded ones that still exist. If your environment cannot schedule, write 「無」.
6. If the project has no application code yet (the Project section of `AGENTS.md` is still TODO), the first item is `wf-init`: run it alone and merge it before any parallel work.
7. Tell the owner in 2–3 zh-TW lines what you understood the product to be and the first items per category, then start without waiting.

## Resume

On 「繼續自主開發」 (from the owner or a scheduled task), read `docs/autopilot.md` first:

- File missing, or 狀態 is 已結束: reply in one zh-TW line that no autopilot run is active and do nothing else. A scheduled resume must never restart a finished run.
- 狀態 is 等待上線: check the release PR. If it is merged, finish `wf-release` step 7, then end the run (see Stop). If not, reply in one line that you are waiting for the owner to merge it, with its link, and do nothing else.
- 狀態 is 執行中: run Start steps 3 and 5, check the branch and PR of every 「進行中」 item, and continue the work loop.
- A new 「開始自主開發」 after 已結束 starts a new run: set 狀態 back to 執行中.

## Ideate (whenever fewer than 3 items are waiting, or a category has none waiting)

1. **Users** — findings you accept in `wf-usertest` rounds (Work loop step 7) become requirements. Until the app can run, write down who uses the product and their key journeys, and walk them through the code and tests instead.
2. **Gather ideas** from:
   - open findings in `docs/user-feedback.md`;
   - `docs/research-updates.md` suggestions and other research docs; run `wf-research` if it has nothing recent;
   - competitor comparison: features users of comparable products expect;
   - code gaps: bugs, failing or missing tests, TODO/FIXME markers, open issues (`gh issue list`), missing error/empty/loading states, drift from `docs/architecture.md`;
   - measured performance problems (profile or benchmark first, never optimize blind);
   - security: dependency audit, input validation, auth gaps;
   - gaps against the UX rules in `docs/design.md`, accessibility, docs and onboarding.
3. **Write each idea as a requirement** in `docs/autopilot.md`: category, user story (身為…我想要…以便…), acceptance criteria, out of scope, value, effort.
4. **Prioritize** within each category: broken build or data-loss bugs > security > the owner's priority direction > core-journey features > other features > UX/performance > maintainability. Alternate features with optimizations; never spend more than two items in a row on refactoring or docs alone.
5. **Stay within the product vision.** Removing or substantially changing existing user-facing behavior, changing the product direction, or switching core technology goes under 「提案（未實作）」 instead of being built.

Ideation runs alongside development: keep building while you refill the list. Never leave a category idle while a user-testing round or research is still running: fill it right away from the faster sources (code gaps, measured performance, security, UX gaps), and re-prioritize when that feedback arrives.

## Work loop

Work in batches. Never wait for instructions between batches.

1. **Plan the batch** — the top waiting item of each category, at most one per category. Size agents to the work: group several small items (copy text, hints, small UI tweaks) into one agent with one branch and PR; give each large feature its own agent. Split a feature too big for one reviewable PR into several items.
2. **Brief each agent concisely** — only what the item must do (requirement and acceptance criteria) and the pitfalls it must know. Never paste `README.md` or docs into a brief; the agent reads what it needs itself.
3. **Pick the model per agent** where your tool allows it: the most capable model (e.g. Opus) for core logic and complex changes; a smaller one (e.g. Sonnet or Haiku) for doc tidying, bookkeeping and user testing.
4. **Run the agents in parallel** when your tool supports it (e.g. Claude Code subagents, each in its own git worktree, on a branch from the latest `develop` named after its work). Otherwise do the items yourself one after another.
5. **Each agent** runs the normal loop in Autonomous mode — `wf-docs` (A) → `wf-plan` (with `wf-design` for UI and `wf-architecture` for structure, schema or API changes) → implement → `wf-verify` (checks related to the change only) → `wf-review` → `wf-docs` (B) → `wf-explain` (short) → `wf-ship` up to opening the PR — and then ends. Agents never poll CI and never merge.
6. **Close the batch** once every agent has ended: check the CI of all its PRs in one pass (e.g. `gh pr list --base develop --json number,title,statusCheckRollup`, or the REST API, see `wf-ship` step 6). Merge each green PR oldest first, with `wf-ship`'s merge and cleanup steps. If a PR falls behind or conflicts after an earlier merge, merge `develop` into it and push; it and any PR whose CI is still running wait for the next batch's close. A failed PR becomes a fix item (fix it at once if trivial). If `develop` is broken, fixing or reverting it comes before anything else.
7. **User testing** — run a `wf-usertest` round every 3–4 batches and before every release, not every batch. Run it as its own agent alongside the next batch. Rotate personas, and let the User re-check shipped findings.
8. **Bookkeeping** — only the coordinating session edits `docs/autopilot.md` and `docs/user-feedback.md` (it may hand the edit to one agent at a time); item branches never touch them. At each batch close, update them, condensing when needed (items done, PR links, major decisions, new ideas; mark the user-feedback findings each PR resolves), commit directly to `develop` (docs-only: no CI, no deploy) and push; if the push is rejected, pull and retry. Then post one zh-TW line on what was merged and what is next.

Owner messages during a run are input, not stops: a new request or direction becomes a top item or changes priorities.

## Stop

- **Graceful stop** — any message that means ending (「結束」「收尾」「停止」「先到這裡」「先上線結束」):
  1. Start nothing new.
  2. Finish every in-progress item through merge into `develop` (close the batch as usual). If one has a large remainder, cut it to the smallest subset that works and passes checks, and put the rest back as a new item. If no working subset exists, push its branch, leave it unmerged and note it.
  3. Wrap-up: `wf-docs` (B) across what this run touched, and a full `wf-explain` briefing covering every item of this run (重大決策（已照建議處理）, 需要你執行或核准, 提案（未實作）, then each feature's flow and business logic). Save it under 執行摘要 in `docs/autopilot.md` and post it in chat.
  4. If the message asks to go live (e.g. 「先上線結束」「上線後結束」): run the pre-release `wf-usertest` round and fix any blocking finding, then run `wf-release`, set 狀態 to 等待上線, keep the auto-resume schedule, report the release PR link and stop. The run ends on a later resume once the owner has merged it.
  5. Otherwise end the run now.
- **Ending the run** — set 狀態 to 已結束 and push `docs/autopilot.md`; delete the auto-resume scheduled task (keep weekly research); if you cannot delete it, tell the owner its name. Report in zh-TW and stop.
- **Immediate stop** — 「立刻停止」「馬上停」: commit work in progress on each branch (`wip:`), push without merging, then end the run as above with a 3-line report.
- **Stopping on your own** — only when completely blocked (the project cannot build or run and you cannot fix it) or no remaining idea is worth building. Do the graceful stop without a release and say why.
- If your tool stops the run (usage or context limits), `docs/autopilot.md` must be enough to resume.

## `docs/autopilot.md` template (zh-TW)

```markdown
# 自主開發紀錄

- 狀態：執行中／等待上線／已結束
- 優先方向：<擁有者指定的方向；沒有就寫「無」>

## 排程
- 自動繼續：<名稱與 ID；無法設定時寫「無」>
- 每週研究：<名稱與 ID；無法設定時寫「無」>

## 產品願景
- 目標使用者：...
- 核心價值：...
- 主要使用情境：...

## 類別
- <類別>：<涵蓋範圍>

## 需求清單
| # | 類別 | 類型 | 需求 | 價值 | 成本 | 狀態 | PR |
|---|------|------|------|------|------|------|----|
| 1 | <類別> | 功能／最佳化／修正／品質 | 身為…我想要…以便… | 高／中／低 | 高／中／低 | 待辦／進行中／完成 | <連結> |

### #1 <需求名稱>
- 使用者故事：身為…我想要…以便…
- 驗收條件：
  - [ ] ...
- 不包含：...

## 重大決策
| 日期 | 決策 | 理由 | PR |
|------|------|------|----|

## 循環紀錄
| 日期 | 需求 | PR | 結果 |
|------|------|----|------|

## 需要你處理
- <需要擁有者執行或核准的事、卡住的地方>

## 提案（未實作）
- <會改變產品方向或移除既有功能的想法，附理由>

## 執行摘要
<收尾時的完整交付說明>
```

## Rules

- Never ask the owner anything except the single product-purpose question at start.
- Never merge into `main`; going live is always the owner's merge of a `wf-release` PR.
- `docs/autopilot.md` is the only memory that survives a restart: keep it current after every merge.
