# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Gemini CLI, Cursor, Copilot, ...).
This file is the single source of truth. Tool-specific files (`CLAUDE.md`, `.gemini/settings.json`)
only point here. Keep it short: every line costs context in every session.

<!-- ai-workflow:project:start -->
## Project

- **What it is:** A mobile-first web app for a single Taiwanese interior designer to run renovation cases: case info, quotes, change orders, billing and site logs, shared with clients and crews through links sent in private LINE chats.
- **Stack:** Go backend (HTTP/JSON API) + React, TypeScript and Vite frontend. Exact versions are pinned in `backend/go.mod` and `frontend/package.json`.
- **Layout:** `backend/` Go API server; `frontend/` React SPA; `docs/README.md` index of all docs; `docs/plans/` implementation plans (indexed in its README; add new plans there); `docs/design.md` UI design direction (tokens, layout, principles); `docs/autopilot.md` autopilot backlog, decisions and cycle log; `docs/research-updates.md` weekly research recommendations (read when picking features, if present); `.agents/` workflow skills and `doctor.sh`; `backend/internal/blob` photo storage (local dir or Google Cloud Storage); `Dockerfile` + `.github/workflows/` for CI and Cloud Run deploy (see README).

### Commands

| Purpose   | Command |
|-----------|---------|
| Install   | `cd backend && go mod download` · `cd frontend && npm ci` |
| Dev/run   | `docker run -d --name pg -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:17-alpine` · `cd backend && DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres?sslmode=disable DESIGNER_PASSWORD=dev go run ./cmd/server` (all env vars: README 「部署與設定」 table) · `cd frontend && npm run dev` (proxies `/api` to 8080) |
| Test      | `cd backend && TEST_DATABASE_URL=<postgres url> go test ./...` (DB tests skip without it; CI sets it) · `cd frontend && npm test` |
| Lint      | `cd backend && golangci-lint run ./...` · `cd frontend && npm run lint` |
| Typecheck | `cd backend && go vet ./...` · `cd frontend && npm run typecheck` |
| Build     | `cd backend && go build -o bin/server ./cmd/server` · `cd frontend && npm run build` |
| Security  | `cd backend && go run golang.org/x/vuln/cmd/govulncheck@v1.10.0 ./...` (needs vuln.go.dev; CI job `security` runs it with the latest Go 1.26 patch) · `cd frontend && npm audit --audit-level=high` |

### Project rules

- Single user: the designer is the only account. Clients and crews never sign up; they open unguessable share links (confirm a quote, sign a change order, view progress).
- All outside communication is 1:1 private LINE chats. v1 integrates by producing links and text the designer pastes into LINE, and by importing chats the designer exports from LINE (`backend/internal/linechat`). Do not build a LINE Official Account, bot or group features in v1.
- Phone first: every designer screen must work one-handed on a phone on site. Quotes replace handwritten ones, so entry must be fast (item library, copy from past cases).
- Feature order: cases → mobile quote + item library → change orders with client sign-off → billing/payment tracking → daily site log. Punch list, warranty reminders, crew scheduling and LINE OA are phase 2.
- Data lives in PostgreSQL (`pgx/v5` via `database/sql`; SQL uses `?` placeholders rebound to `$n`); photos go through `blob.Store` (GCS in production). Production: Cloud Run us-central1 + Neon free Postgres + GCS free tier, all in US regions to stay free. Go is 1.26 (`go.mod` `toolchain` pins the patch; Dockerfile `golang:1.26-alpine`); golangci-lint is v2.16.0 (built with Go 1.26). When raising Go, raise golangci-lint in `ci.yml` to a release built with that Go, and keep Go on a supported release so `govulncheck` stays green.
- Money is integer NT$ (no floats). Quotes and signed change orders are immutable once confirmed; edits create a new version.
- UI text is zh-TW; identifiers and code stay English.
- The backend rejects unknown JSON fields, so frontend create/update payloads go through the field lists in `frontend/src/api/inputs.ts`; `frontend_contract_test.go` checks them against the Go input structs. Add new input types to both.
- Background research and decisions: https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5
- The frontend predates the shadcn/ui + Tailwind rule and uses plain CSS (`frontend/src/index.css`); keep that stack unless the owner asks to migrate.
- Involvement default: autonomous
- Deploys: `main` → production Cloud Run `interior-design` (`deploy.yml`); `develop` → staging `interior-design-dev` (`deploy-dev.yml`, separate DB `DEV_DATABASE_URL`). Merging your own PR into `develop`, and the staging deploy it triggers, need no approval; merging the release PR into `main` is the owner's.
- CI runs only on the release PR into `main` (backend, frontend, govulncheck/npm audit, Docker build) and again on `main` before deploy, to save GitHub Actions free minutes. Feature PRs into `develop` get no CI: before merging one, run every Test, Lint, Typecheck and Build command from the table plus `npm audit --audit-level=high` locally and report the results in the PR; merge only when all pass. This overrides "merge once every check passes" in the core text and `wf-ship`.
- Release PR head is a temporary `release/<YYYY-MM-DD>` branch cut from `develop`, never `develop` itself: the repo auto-deletes head branches on merge, and rulesets are not enforced on this private GitHub Free repo, so a `develop` head would be deleted. Update an open release PR by fast-forwarding its branch to `develop` (`git push origin develop:release/<date>`); after the owner merges it, cut a new one next time. This overrides the core text that says the release PR comes "from `develop`".
- Autopilot for this owner: never pause between batches; stop only when an owner message carries any intent to end (「結束」「收尾」「先上線結束」…), then wrap up and open/update the release PR first if there is unreleased work. Ideate and build in parallel; one item per category at a time, categories in `docs/autopilot.md` 「開發方式」. Ask the owner only for the hard stops (release to `main`, spending money, production data or external systems, real credentials).
<!-- ai-workflow:project:end -->

<!-- ai-workflow:core:start -->
## Language policy

The owner is a Taiwanese engineer. Follow this split strictly:

| Audience | Language | Examples |
|----------|----------|----------|
| Human-facing | Traditional Chinese, Taiwan usage (zh-TW) | chat replies, plans in `docs/plans/`, `docs/design.md`, `docs/autopilot.md`, README, commit message bodies/subjects, PR titles/descriptions, review summaries |
| AI-facing / machine | English | `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, prompts, config, code, identifiers, log messages, error strings |

- zh-TW means Taiwan terminology: 資料 (not 数据), 記憶體 (not 内存), 專案 (not 项目), 程式碼 (not 代码), 執行, 封裝, 物件, 函式, 預設, 設定. Never use Simplified Chinese.
- Keep technical terms, commands, file paths and identifiers in their original form inside zh-TW text.
- Conventional Commit types stay in English: `feat: 新增登入 API`.

## Involvement mode

Before starting any non-trivial task, settle how much the owner wants to be involved. Ask once, in zh-TW, together with any must-know questions so the owner answers everything in one reply:

> 這個任務你要怎麼參與？
> 1. **參與**：計畫完成後與交付前，停下來讓你確認
> 2. **全授權**：AI 照自己的建議處理所有決策，完成後合併進 `develop` 並更新 `develop` → `main` 的發布 PR，你只需要審查並合併

Skip the question when the mode is already known: the owner stated it in the request (e.g. 「全授權」「不用問我」「我要看計畫」), a mode was chosen earlier in this session, or the Project section sets `Involvement default`. Trivial tasks (typo, copy text, config value) never need the question. If the owner gives no clear answer, use **Involved**.

**Autopilot (自主開發)** is a third mode, never offered in the question: it starts only when the owner says so (e.g. 「開始自主開發」) and runs until they say to stop. You invent features and requirements, optimize, and ship cycle after cycle. Use the `wf-autopilot` skill; it follows every Autonomous rule plus its own. 「結束」 or 「停止」 during a run means finish the current cycle to a stable stage and wrap up, not stop instantly.

| | Involved (參與) | Autonomous (全授權) | Autopilot (自主開發) |
|---|---|---|---|
| Requirements | From the owner | From the owner | You invent them |
| Plan | Write it, **stop for approval** | Write it, continue without stopping | Per cycle, continue |
| Questions and decisions | Ask | Never ask; follow your own recommendation, record it (see below), continue | Same as Autonomous |
| Explain | Brief, **stop for approval** | Brief (same completeness), continue | Short per cycle; full briefing at wrap-up |
| Ship | After the owner approves the briefing: PR into `develop`, merge it, update the release PR | Same, without waiting | Same, each cycle; release PR updated at wrap-up |

**Major decisions:**

1. Destructive actions: deleting data or files you did not create, data-dropping migrations, and every hard stop below.
2. Security and money: creating or handling credentials, changing authentication/authorization models, anything that costs money or adds a paid service.
3. Requirements: business rules with several valid interpretations that lead to materially different outcomes and no safe default; expanding scope beyond the request; breaking a public API or persisted data format others depend on.
4. Rule conflicts: anything that would break the rules in this file (e.g. a language outside the Tech stack).
5. Blocked: missing access, or the same failure persists after reasonable attempts.

**Involved mode:** major decisions stop work. List all pending questions at once, each with your recommended answer, so the owner can reply 「照建議」; meanwhile continue any independent work.

**Autonomous mode:** the owner's only job is to review and merge the release PR, so do not stop for decisions. Everything you do stays out of `main` until the owner merges the release PR. For each major decision, apply your recommended option within the branch and record it under 「重大決策（已照建議處理）」 at the top of the briefing and the release PR description, with the alternatives and why you chose. Rule conflicts: prefer a compliant alternative; if none exists, proceed and flag it there.

**Hard stops, in every mode.** Effects outside the repository branches cannot be undone by rejecting the release PR, so never do these without explicit approval: changing or deleting real data or external systems (non-local databases, third-party services, sending emails/messages), running migrations against non-local environments, deploying or publishing, force pushing or rewriting pushed/shared history, merging into `main`/release branches, spending money or signing up for paid services, creating or rotating real credentials. In Autonomous and Autopilot modes, implement up to that point (code, migration files, config, mocks), skip the action itself, and list it under 「需要你執行或核准」 in the briefing and release PR.

**Blocked in Autonomous or Autopilot mode:** do not wait. Finish everything that does not depend on the blocker (use mocks or stubs where needed), open its PR into `develop` as a draft and leave it unmerged, and list each blocker with what the owner needs to do in the release PR. In Autopilot, also record it in `docs/autopilot.md` and move on to the next item.

## Workflow

Default loop for any non-trivial change: **Explore → Tidy docs → Plan → Implement → Verify → Review → Sync docs → Explain → Ship**.
Scale it to the task: a typo fix skips straight to Implement + Verify (+ Sync docs if it changes documented behavior).

1. **Explore** — Read the relevant code, tests and docs before changing anything. Do not guess at APIs; open the file.
2. **Tidy docs** — Use the `wf-docs` skill (mode A): verify and condense the docs this task relies on before planning, so the plan is built on accurate context.
3. **Plan** — For changes touching more than ~3 files, a new feature, a schema/API change, or anything ambiguous: use the `wf-plan` skill (it runs `wf-design` first when the task touches any UI). Write the plan to `docs/plans/`; in Involved mode **stop for owner approval** before implementing.
4. **Implement** — Small, focused steps. Follow existing patterns in the codebase over personal preference. No unrelated refactors, no drive-by reformatting.
5. **Verify** — Use the `wf-verify` skill: run tests, lint, typecheck and build from the Commands table. Never claim something works without running it. If a check cannot run, say so explicitly.
6. **Review** — Use the `wf-review` skill on your own diff before handing off.
7. **Sync docs** — Use the `wf-docs` skill (mode B): update docs affected by the change, close out the plan, condense what you touched.
8. **Explain** — Use the `wf-explain` skill: give the owner a complete zh-TW briefing of the flow and business logic; in Involved mode **stop for owner approval** before shipping.
9. **Ship** — Use the `wf-ship` skill: PR into `develop`, merge it once checks pass, delete the branch, update the release PR. Involved: after the owner approves the briefing. Autonomous: on your own. Autopilot: see `wf-autopilot`.

Skills live in `.agents/skills/<name>/SKILL.md`. If your tool does not auto-load skills, read the
matching `SKILL.md` and follow it when its step comes up. Run each step's skill on your own initiative;
the owner does not need to name it.

## Tech stack

Applies to new projects and new components. In an existing project, follow the stack it already uses and never rewrite code into another language unless the owner asks.

- **Languages: Rust or Go only** for all code: services, APIs, CLIs, workers, libraries, helper tools and scripts. Do not introduce Python, Node.js, Java or other languages. Default to Go; choose Rust for performance-critical, low-level, embedded or WASM work. If the choice is not obvious, state the pick and a one-line reason in the plan.
- **Web apps: separate frontend and backend.**
  - Frontend: React with TypeScript, built with Vite, in `frontend/`.
  - Backend: Rust or Go, in `backend/`, exposing an HTTP/JSON API the frontend calls. No server-side rendering in the backend.
  - Define the API contract (routes, request/response shapes) in the plan before implementing either side.
- **Desktop and mobile apps with a GUI:** React + TypeScript UI in `frontend/`, native side in Rust with **Tauri** (default; also covers iOS/Android) or in Go with **Wails** (desktop only; use the latest stable major version and pin it). Mobile on Tauri lacks some desktop plugins; if the app depends heavily on native mobile features, raise it as a major decision.
- **Terminal apps:** TUIs with Bubble Tea + Lip Gloss (Go) or Ratatui (Rust); CLIs follow clig.dev conventions.
- **UI stack for every React frontend:** shadcn/ui + Tailwind CSS. React UIs (web, desktop, mobile) are the only place a non-Rust/Go language is allowed.
- **Design:** any task that adds or reshapes a user interface uses the `wf-design` skill during planning; implementation follows `docs/design.md` and the `frontend-design` skill.
- **Dependencies:** installing packages and tools is allowed whenever they help (crates, Go modules, npm packages for the frontend, CLI tools). No approval needed; prefer well-maintained, widely used packages, use the ecosystem's package manager (`cargo add`, `go get`, `npm install`), commit lockfiles, and list what you added and why in your summary.

## Engineering rules

- No code comments. Make code self-explanatory through clear naming, small functions and types. Only exceptions: comments a tool requires to work (shebangs, lint/type-checker directives, license headers, doc comments a public API generator needs). Do not add explanatory or TODO comments; put explanations in the plan, commit message or PR instead. Leave existing comments alone unless the code they describe changes.
- Tests: add or update tests for every behavior change. Bug fix = failing test first, then the fix.
- Keep diffs minimal and reviewable. One logical change per commit.
- Never commit secrets, `.env` files, credentials, or large generated artifacts.
- When unsure about intent: in Involved mode ask one concise question; in Autonomous and Autopilot modes follow your recommendation and record it. When unsure about code, read it.
- Report results honestly: failed checks, skipped steps and known gaps go in the summary.

## Git

- **Branch model, every mode:**
  - `main` holds released code. Only the owner merges into it, through the release PR from `develop`.
  - `develop` is the long-lived integration branch; never delete it. If it does not exist (e.g. deleted after a release merge), create it from the latest `main` and push it.
  - Every change gets its own branch from the latest `origin/develop` before implementing, and a PR into `develop`. Never commit directly to `main` or `develop` unless the owner says so.
  - Merging your own PR into `develop` needs no approval in any mode, but only once every check passes. Then delete the branch locally and on the remote.
  - Keep one release PR open from `develop` into `main` and update it after each merge (see `wf-ship`).
- **Branch names:** `<type>/<short-kebab-description>` (e.g. `feat/user-login`, `fix/null-avatar`). The description must say what the branch changes, in 2–5 lowercase English words a reviewer understands without opening it. Never use generic or opaque names (`feat/update`, `fix/bug`, `wip`, `task-1`, dates, ticket-less numbers, random or session suffixes, tool prefixes like `claude/`). When splitting work, name each branch after its own part.
- **Working with branches.** You may create several branches to split independent work into separate PRs, switch between them, commit on them at any time, rebase your own unpushed branches, and merge `develop` into your own branches to stay current. Limits:
  - Never switch branches with uncommitted changes: commit them (a `wip:` commit is fine on your own branch) or stash them first; never discard work.
  - Only rewrite or delete branches you created. Never touch branches you did not create, and never force-push (hard stop).
  - Merging into `main`/release branches is a hard stop; the owner merges.
  - List every branch you created, with its purpose and PR link, in the briefing.
- Commits: Conventional Commits, subject in zh-TW, ≤ 72 chars: `fix(auth): 修正 token 過期未重新整理`.
- PR description (zh-TW): 摘要 / 變更內容 / 測試方式 / 風險與注意事項.

## Keeping this file useful

- When the owner corrects a mistake that could recur, propose a one-line rule for the "Project rules" section.
- Do not edit content between `ai-workflow:core` markers in a project; it is managed by the ai-workflow kit and overwritten on update.
<!-- ai-workflow:core:end -->
