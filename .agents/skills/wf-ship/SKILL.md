---
name: wf-ship
description: Commit verified changes with a Conventional Commit message in Traditional Chinese, open a PR into develop, merge it once every check passes, delete the branch, and keep the develop-to-main release PR up to date. Use when the owner approves shipping in Involved mode, at the end of a task in Autonomous mode, and for each Autopilot cycle. Never merges into main.
---

# Ship

Goal: clean, traceable history, a `develop` branch that always works, and one release PR the owner can review and merge into `main`. Only ship what has passed `wf-verify`.

## Steps

1. **Pre-flight**
   - `git status` — make sure only intended files are included; never stage `.env`, credentials, or build output.
   - You should already be on your own branch created from `develop` (see Git in `AGENTS.md`). If you are on `main` or `develop`, create one now, named after what it changes.
   - If the work spans several of your branches, ship each one separately (one PR per branch), in dependency order.
   - If `wf-verify` has not run since the last change, run it now.
   - If `wf-docs` (mode B) has not run for this change, run it now so docs ship in the same commit.
   - If no `wf-explain` briefing exists for this change, run `wf-explain` now. In Involved mode, stop until the owner approves it.
2. **Commit** — one logical change per commit. Message format (subject in zh-TW, type/scope in English):

   ```
   <type>(<scope>): <zh-TW 摘要，祈使句，≤ 72 字元>

   <zh-TW 內文：為什麼要改、做了什麼取捨（可省略）>
   ```

   Types: `feat` `fix` `refactor` `perf` `test` `docs` `build` `ci` `chore` `style` `revert`.
   Append any attribution trailer your tool or the owner requires.
3. **Push** — `git push -u origin <branch>`. Never force-push.
4. **PR into `develop`** — `gh pr create --base develop`. Use the repo's PR template if one exists; otherwise (zh-TW): 摘要 / 變更內容 / 測試方式 / 風險與注意事項, and link the plan in `docs/plans/`. If anything is blocked, open it as a draft, do not merge it, and skip to step 7.
5. **Merge into `develop`** — no approval needed in any mode. Wait for CI if the repo has it. Merge only when every check passes; otherwise fix on the branch and push again.
   - With `gh`: `gh pr merge --squash --delete-branch`.
   - Without PR tooling: `git switch develop && git pull`, `git merge --squash <branch>`, commit with the same message, `git push`.
6. **Delete the branch** — after confirming the merge landed on `develop`, delete it locally (`git branch -D <branch>`) and on the remote (`git push origin --delete <branch>`) if `gh` did not already, then `git fetch --prune`. Only delete branches you created.
7. **Release PR (`develop` → `main`)** — Autopilot does this at wrap-up only; other modes after every ship.
   1. Sync: `git fetch`; if `origin/main` has commits that `develop` lacks, merge `origin/main` into `develop` on a local `develop`, run `wf-verify`, and push. Resolve conflicts yourself; never force-push.
   2. The release PR's head is a temporary `release/<YYYY-MM-DD>` branch cut from `develop`, not `develop` itself, so GitHub's "Automatically delete head branches" deletes only that branch on merge. If a release PR into `main` is open, fast-forward its branch to `develop` (`git push origin develop:release/<date>`) and update its title and description (`gh pr edit`); otherwise push a new `release/<today>` from `develop` and open one (`gh pr create --base main --head release/<today>`) titled `發布：<主要變更摘要>`.
   3. Description (zh-TW), covering everything merged into `develop` since the last release:

      ```markdown
      ## 重大決策（已照建議處理）
      ## 需要你執行或核准
      ## 包含的變更
      - <PR 連結> <一行說明>（計畫：`docs/plans/...`）
      ## 測試方式
      ## 風險與注意事項
      ## 合併方式
      請使用「Create a merge commit」合併，不要用 squash，讓 `develop` 與 `main` 的歷史保持一致。合併後 GitHub 會自動刪除這個暫時的 `release/*` 分支，`develop` 不受影響。
      ```

   4. Without PR tooling, post the description in chat and tell the owner `develop` is ready to be merged into `main`.
   5. Never merge it yourself; merging into `main` is a hard stop.
8. **Report** to the owner in zh-TW: commit hash, the merged PR link, and the release PR link.

## Rules

- `develop` must build and pass every check after each merge. If it breaks, fixing or reverting that comes before anything else.
- Never merge into `main`/release branches, never force-push.
