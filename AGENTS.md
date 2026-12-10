# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Gemini CLI, Cursor, Copilot, ...).
This file is the single source of truth. Tool-specific files (`CLAUDE.md`, `.gemini/settings.json`)
only point here. Keep it short: every line costs context in every session.

<!-- ai-workflow:project:start -->
## Project

- **What it is:** A mobile-first web app for a single Taiwanese interior designer to run renovation cases: case info, quotes, change orders, billing and site logs, shared with clients and crews through links sent in private LINE chats.
- **Stack:** Go backend (HTTP/JSON API) + React, TypeScript and Vite frontend. Exact versions are pinned in `backend/go.mod` and `frontend/package.json`.
- **Layout:** `backend/` Go API server; `frontend/` React SPA; `docs/plans/` implementation plans; `.agents/` workflow skills and `doctor.sh`; `backend/internal/blob` photo storage (local dir or Google Cloud Storage); `Dockerfile` + `.github/workflows/` for CI and Cloud Run deploy (see README).

### Commands

| Purpose   | Command |
|-----------|---------|
| Install   | `cd backend && go mod download` · `cd frontend && npm ci` |
| Dev/run   | `docker run -d --name pg -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:17-alpine` · `cd backend && DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres?sslmode=disable DESIGNER_PASSWORD=dev go run ./cmd/server` (env: `DATABASE_URL` required, `ADDR` or `PORT` default `:8080`, `PHOTO_BUCKET` stores photos in GCS else `DATA_DIR/uploads` (default `./data`), `DESIGNER_PASSWORD` required for login, `COOKIE_SECURE=true` behind HTTPS, `STATIC_DIR` serves the built frontend, `GEMINI_API_KEY` (preferred) or `ANTHROPIC_API_KEY` + optional `DIGEST_MODEL` enable AI LINE digests (plain fallback without key), `JOB_TOKEN` enables `POST /api/jobs/daily-digest`) · `cd frontend && npm run dev` (proxies `/api` to 8080) |
| Test      | `cd backend && TEST_DATABASE_URL=<postgres url> go test ./...` (DB tests skip without it; CI sets it) · `cd frontend && npm test` |
| Lint      | `cd backend && golangci-lint run ./...` · `cd frontend && npm run lint` |
| Typecheck | `cd backend && go vet ./...` · `cd frontend && npm run typecheck` |
| Build     | `cd backend && go build -o bin/server ./cmd/server` · `cd frontend && npm run build` |

### Project rules

- Single user: the designer is the only account. Clients and crews never sign up; they open unguessable share links (confirm a quote, sign a change order, view progress).
- All outside communication is 1:1 private LINE chats. v1 integrates by producing links and text the designer pastes into LINE, and by importing chats the designer exports from LINE (`backend/internal/linechat`). Do not build a LINE Official Account, bot or group features in v1.
- Phone first: every designer screen must work one-handed on a phone on site. Quotes replace handwritten ones, so entry must be fast (item library, copy from past cases).
- Feature order: cases → mobile quote + item library → change orders with client sign-off → billing/payment tracking → daily site log. Punch list, warranty reminders, crew scheduling and LINE OA are phase 2.
- Data lives in PostgreSQL (`pgx/v5` via `database/sql`; SQL uses `?` placeholders rebound to `$n`); photos go through `blob.Store` (GCS in production). Production: Cloud Run us-central1 + Neon free Postgres + GCS free tier, all in US regions to stay free. Keep `backend/go.mod` at the Go version the lint toolchain supports (currently 1.24); pick dependency versions that do not raise it.
- Money is integer NT$ (no floats). Quotes and signed change orders are immutable once confirmed; edits create a new version.
- UI text is zh-TW; identifiers and code stay English.
- Background research and decisions: https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5
- The frontend predates the shadcn/ui + Tailwind rule and uses plain CSS (`frontend/src/index.css`); keep that stack unless the owner asks to migrate.
- Involvement default: autonomous
- Branches: `develop` is the integration branch; `main` is production and every push to it deploys to Cloud Run. Branch features from `develop` and open PRs against `develop`. Once CI passes, merge a PR into `develop` yourself without asking (this overrides the core "never merge" rule for `develop` only). Merging into `main` (a `develop` → `main` PR) is a deploy and still needs the owner's approval.
<!-- ai-workflow:project:end -->

<!-- ai-workflow:core:start -->
## Language policy

The owner is a Taiwanese engineer. Follow this split strictly:

| Audience | Language | Examples |
|----------|----------|----------|
| Human-facing | Traditional Chinese, Taiwan usage (zh-TW) | chat replies, plans in `docs/plans/`, `docs/design.md`, README, commit message bodies/subjects, PR titles/descriptions, review summaries |
| AI-facing / machine | English | `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, prompts, config, code, identifiers, log messages, error strings |

- zh-TW means Taiwan terminology: 資料 (not 数据), 記憶體 (not 内存), 專案 (not 项目), 程式碼 (not 代码), 執行, 封裝, 物件, 函式, 預設, 設定. Never use Simplified Chinese.
- Keep technical terms, commands, file paths and identifiers in their original form inside zh-TW text.
- Conventional Commit types stay in English: `feat: 新增登入 API`.

## Involvement mode

Before starting any non-trivial task, settle how much the owner wants to be involved. Ask once, in zh-TW, together with any must-know questions so the owner answers everything in one reply:

> 這個任務你要怎麼參與？
> 1. **參與**：計畫完成後與交付前，停下來讓你確認
> 2. **全授權**：AI 自行完成到推送分支並開 PR，只有重大事項才停下來問你

Skip the question when the mode is already known: the owner stated it in the request (e.g. 「全授權」「不用問我」「我要看計畫」), a mode was chosen earlier in this session, or the Project section sets `Involvement default`. Trivial tasks (typo, copy text, config value) never need the question. If the owner gives no clear answer, use **Involved**.

| | Involved (參與) | Autonomous (全授權) |
|---|---|---|
| Plan | Write it, **stop for approval** | Write it, continue without stopping |
| Open questions | Ask | Decide the most reasonable option, record it under 「自行決定的事項」, continue |
| Explain | Brief, **stop for approval** | Brief (same completeness), continue |
| Ship | Commit/push/PR only when asked | Commit, push the feature branch and open a PR on your own; **never merge** |

**Major decisions always stop work, in both modes.** Ask, and meanwhile continue any independent work:

1. Irreversible or destructive actions: deleting data or files you did not create, data-dropping migrations, force push, history rewrite, merging into `main`/release branches, deploying, publishing a release.
2. Security and money: creating or handling credentials, changing authentication/authorization models, anything that costs money or adds a paid service.
3. Requirements: business rules with several valid interpretations that lead to materially different outcomes and no safe default; expanding scope beyond the request; breaking a public API or persisted data format others depend on.
4. Rule conflicts: anything that would break the rules in this file (e.g. a language outside the Tech stack).
5. Blocked: missing access, or the same failure persists after reasonable attempts.

When you stop, list all pending questions at once, each with your recommended answer, so the owner can reply 「照建議」.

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
9. **Ship** — Use the `wf-ship` skill. Involved: only when asked. Autonomous: commit, push and open a PR yourself; never merge.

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
- When unsure about intent: in Involved mode ask one concise question; in Autonomous mode pick the most reasonable interpretation and record it, unless it is a major decision. When unsure about code, read it.
- Report results honestly: failed checks, skipped steps and known gaps go in the summary.

## Git

- Branch: `<type>/<short-kebab-description>` (e.g. `feat/user-login`, `fix/null-avatar`). Never commit directly to `main` unless the owner says so.
- Commits: Conventional Commits, subject in zh-TW, ≤ 72 chars: `fix(auth): 修正 token 過期未重新整理`.
- PR description (zh-TW): 摘要 / 變更內容 / 測試方式 / 風險與注意事項.

## Keeping this file useful

- When the owner corrects a mistake that could recur, propose a one-line rule for the "Project rules" section.
- Do not edit content between `ai-workflow:core` markers in a project; it is managed by the ai-workflow kit and overwritten on update.
<!-- ai-workflow:core:end -->
