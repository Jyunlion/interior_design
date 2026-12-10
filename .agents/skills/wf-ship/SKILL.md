---
name: wf-ship
description: Commit verified changes with a Conventional Commit message in Traditional Chinese, push the feature branch, and open a pull request. Use when the owner asks to commit, push or open a PR, or at the end of a task in Autonomous mode. Never merges.
---

# Ship

Goal: clean, traceable history. Only ship what has passed `wf-verify`.

## Steps

1. **Pre-flight**
   - `git status` — make sure only intended files are included; never stage `.env`, credentials, or build output.
   - If on `main`/`master`, create a branch first: `<type>/<short-kebab-description>`, named after what it changes (see Git in `AGENTS.md`; no generic names like `feat/update`). In Autonomous mode you should already be on your own feature branch (see Git in `AGENTS.md`).
   - If the work spans several of your branches, ship each one separately (one PR per branch) and note dependencies between PRs.
   - If `wf-verify` has not run since the last change, run it now.
   - If `wf-docs` (mode B, before shipping) has not run for this change, run it now so docs ship in the same commit.
   - If no `wf-explain` briefing exists for this change, run `wf-explain` now. In Involved mode, stop until the owner approves it.
2. **Commit** — one logical change per commit. Message format (subject in zh-TW, type/scope in English):

   ```
   <type>(<scope>): <zh-TW 摘要，祈使句，≤ 72 字元>

   <zh-TW 內文：為什麼要改、做了什麼取捨（可省略）>
   ```

   Types: `feat` `fix` `refactor` `perf` `test` `docs` `build` `ci` `chore` `style` `revert`.
   Append any attribution trailer your tool or the owner requires.
3. **Push** — `git push -u origin <branch>`. Never force-push without explicit approval.
4. **Pull request** — Involved mode: only when the owner asks. Autopilot mode: target `develop` and merge it yourself once checks pass (see `wf-autopilot`); the wrap-up PR from `develop` is never merged by you. Autonomous mode: always open one; open it as a draft if anything is blocked. Put 「重大決策（已照建議處理）」 and 「需要你執行或核准」 at the top of the description. Never merge it yourself; merging is a hard stop. Use the repo's PR template if one exists; otherwise (zh-TW):

   ```markdown
   ## 摘要
   ## 變更內容
   ## 測試方式
   ## 風險與注意事項
   ```

   Link the plan in `docs/plans/` if there is one.
5. **Report** the commit hash, branch, and PR link (if any) to the owner in zh-TW.
