---
name: wf-verify
description: Prove a change works by running the project's tests, lint, typecheck, build and dependency audit, fixing failures, and reporting honestly. Use after implementing any change, and in full mode before merging into develop (wf-ship), because PRs into develop get no CI.
---

# Verify

Goal: evidence, not claims. Nothing is "done" until the checks have actually run.

## Steps

1. **Find the commands** — Use the Commands table in `AGENTS.md`. If it still has `TODO`s, infer from `package.json` scripts, `Makefile`, `pyproject.toml`, `go.mod`, `Cargo.toml` or CI config (`.github/workflows/`), then propose filling the table in.
2. **Run, narrowest first** — Tests for the changed area → full test suite → lint → typecheck → build. Use non-interactive flags (e.g. `CI=1`, `--run`, `--no-watch`).
   **Full mode** (required by `wf-ship` before merging into `develop`): every check above on the whole project, plus a dependency audit (`govulncheck ./...`, `cargo audit`, `npm audit --audit-level=high`; install the tool if missing). These local results replace CI for PRs into `develop`, so nothing may be skipped without saying why.
3. **Fix failures caused by your change.** Do not weaken, skip or delete tests to make them pass. If a failure is pre-existing and unrelated, confirm that (e.g. it also fails on the base branch) and report it instead of fixing it silently.
4. **Exercise the change** where practical: run the CLI, hit the endpoint, or render the page — not just unit tests.
5. **Report** in zh-TW:

```markdown
### 驗證結果
| 檢查 | 指令 | 結果 |
|------|------|------|
| 測試 | `npm test` | ✅ 42 通過 |
| Lint | `npm run lint` | ✅ |
| 型別檢查 | `npm run typecheck` | ❌ 1 個既有錯誤（與本次變更無關：`src/x.ts:10`） |
| 建置 | `npm run build` | ⏭️ 未執行：原因 |
| 套件稽核 | `govulncheck ./...` | ✅ 無已知漏洞 |
```

## Rules

- Never write "should work" or "tests pass" without having run them in this session.
- Quote the relevant failing output when something fails.
