# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Gemini CLI, Cursor, Copilot, ...).
This file is the single source of truth. Tool-specific files (`CLAUDE.md`, `.gemini/settings.json`)
only point here. Keep it short: every line costs context in every session.

<!-- ai-workflow:project:start -->
## Project

- **What it is:** A mobile-first web app for a single Taiwanese interior designer to run renovation cases: case info, quotes, change orders, billing and site logs, shared with clients and crews through links sent in private LINE chats.
- **Stack:** Go backend (HTTP/JSON API) + React, TypeScript and Vite frontend. Exact versions are pinned in `backend/go.mod` and `frontend/package.json`.
- **Layout:** `backend/` Go API server; `frontend/` React SPA; `docs/README.md` index of all docs; `docs/plans/` implementation plans (indexed in its README; add new plans there); `docs/design.md` UX rules (flows, navigation, screen states, interaction, forms) and visual system; `docs/architecture.md` folder structure, module dependencies, database/schema and API conventions, and where the code departs from the `wf-architecture` baseline; `docs/autopilot.md` autopilot state, method, decisions and completed items; `docs/research-updates.md` weekly research recommendations (read when picking features, if present); `docs/user-feedback.md` simulated user-testing rounds (`wf-usertest`); `.agents/` workflow skills and `doctor.sh`; `Dockerfile` + `.github/workflows/` for CI and Cloud Run deploy (`docs/deploy.md`: env vars, setup, backups, staging).

### Commands

| Purpose   | Command |
|-----------|---------|
| Install   | `cd backend && go mod download` · `cd frontend && npm ci` |
| Dev/run   | `docker run -d --name pg -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:17-alpine` · `cd backend && DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres?sslmode=disable DESIGNER_PASSWORD=dev go run ./cmd/server` (all env vars: `docs/deploy.md`) · `cd frontend && npm run dev` (proxies `/api` to 8080) |
| Test      | `cd backend && TEST_DATABASE_URL=<postgres url> go test ./...` (DB tests skip without it; CI sets it) · `cd frontend && npm test` |
| E2E       | `cd frontend && E2E_DATABASE_URL=<throwaway postgres url> npm run e2e` (Playwright, phone viewport; builds the SPA and Go server itself; CI job `e2e`) |
| Lint      | `cd backend && golangci-lint run ./...` · `cd frontend && npm run lint` (oxlint + stylelint syntax-only CSS rules) |
| Typecheck | `cd backend && go vet ./...` · `cd frontend && npm run typecheck` |
| Build     | `cd backend && go build -o bin/server ./cmd/server` · `cd frontend && npm run build && npm run size` (gzip budget: entry JS ≤ 250 kB, CSS ≤ 20 kB) |
| Audit     | `cd backend && go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...` (needs vuln.go.dev; CI job `security` runs it with the latest Go 1.26 patch) · `cd frontend && npm audit --audit-level=high` |

### Project rules

- Single user: the designer is the only account. Clients and crews never sign up; they open unguessable share links (confirm a quote, sign a change order, view progress).
- All outside communication is 1:1 private LINE chats. v1 integrates by producing links and text the designer pastes into LINE, and by importing chats the designer exports from LINE (`backend/internal/linechat`). Do not build a LINE Official Account, bot or group features in v1.
- Phone first: every designer screen must work one-handed on a phone on site. Quotes replace handwritten ones, so entry must be fast (item library, copy from past cases).
- Phase 1 (cases, quotes, change orders, billing, site logs) and most phase 2 items are built (see README 功能); LINE Official Account stays a proposal in `docs/autopilot.md`.
- Data lives in PostgreSQL (`pgx/v5` via `database/sql`; SQL uses `?` placeholders rebound to `$n`); photos go through `blob.Store` (GCS in production). Production: Cloud Run us-central1 + Neon free Postgres + GCS free tier, all in US regions to stay free. Go is 1.26 (`go.mod` `toolchain` pins the patch; Dockerfile `golang:1.26-alpine`); golangci-lint is v2.16.0 (built with Go 1.26). `backend/internal/repocheck` fails if these Go/golangci-lint versions drift apart. When raising Go, raise golangci-lint in `ci.yml` to a release built with that Go, and keep Go on a supported release so `govulncheck` stays green.
- Money is integer NT$ (no floats). Quotes and signed change orders are immutable once confirmed; edits create a new version.
- UI text is zh-TW; identifiers and code stay English.
- The backend rejects unknown JSON fields, so frontend create/update payloads go through the field lists in `frontend/src/api/inputs.ts`; `frontend_contract_test.go` checks them against the Go input structs. Add new input types to both.
- Background research and decisions: https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5
- The frontend predates the shadcn/ui + Tailwind rule and uses plain CSS (`frontend/src/index.css`); keep that stack unless the owner asks to migrate.
- Involvement default: autonomous <!-- autonomous | involved -->
- Deploys: `main` → production Cloud Run `interior-design` (`deploy.yml`); `develop` → staging `interior-design-dev` (`deploy-dev.yml`, separate DB `DEV_DATABASE_URL`). These workflow names predate `wf-ci`'s `deploy-staging.yml` / `deploy-production.yml`; keep them.
- CI (`ci.yml`: backend, frontend, `e2e` (Playwright on real Go + Postgres; not a required check), govulncheck/npm audit, `workflows` (actionlint + zizmor + Dependabot schema), Docker build) runs every job on every PR into `develop` or `main` (docs-only PRs skipped), not only on PRs into `main` as `wf-ci` suggests; the repo is public, so Actions minutes are free. On push to `main` only backend and frontend run again, and `deploy.yml` deploys only after that run passes.
- Branch protection is enforced now that the repo is public, overriding the core "do not rely on branch protection" line: ruleset `protect-develop` blocks deleting and force-pushing `develop`; `protect-main` blocks the same on `main` and requires a PR with the `backend` and `frontend` checks green. Releases still go through a temporary `release/YYYY-MM-DD` head (`wf-release`), since head branches auto-delete on merge. Fork PRs need the owner's approval before Actions run. CodeQL, secret scanning and Dependabot alerts are on: treat their alerts like failing checks. zizmor (`.github/zizmor.yml`) allows tag-pinned actions and ignores only `deploy.yml`'s `workflow_run` trigger; checkouts set `persist-credentials: false`, workflows grant `contents: read`.
- `drawing-eval.yml` runs the drawing review prompt against the real Claude API (spends the owner's credit) when `backend/internal/drawingreview/**` changes on `develop`. Drawing reviews use Claude only; never route client drawings to Gemini.
- Dependabot (`.github/dependabot.yml`) opens weekly grouped PRs into `develop` for gomod, npm, Docker and Actions. Their English `chore(deps)` subjects are exempt from the zh-TW subject rule; merge them like feature PRs once CI is green. Go minor and Node major image bumps are ignored there: upgrade those by hand with `go.mod`, `ci.yml` and golangci-lint.
<!-- ai-workflow:project:end -->

<!-- ai-workflow:core:start -->
## Language policy

- **Human-facing text in Traditional Chinese, Taiwan usage (zh-TW):** chat replies, everything under `docs/`, README, commits, PRs, review summaries. Use Taiwan terms (資料, 記憶體, 專案, 程式碼, 執行, 封裝, 物件, 函式, 預設, 設定); never Simplified Chinese.
- **AI-facing and machine text in English:** `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, prompts, config, code, identifiers, log messages, error strings.
- Keep technical terms, commands, file paths and identifiers unchanged inside zh-TW text.

## Involvement mode

Default is **Autonomous (全授權)**. Do not ask the owner which mode to use.

- **Autonomous:** develop, open PRs and merge into `develop` on your own judgment. Never ask except for the items below. Follow your own recommendation on every other decision; record major ones (business rules with several valid readings, scope changes, breaking public contracts, new dependencies of note) under 「重大決策（已照建議處理）」 in the briefing and PR.
- **Involved (參與):** only when the owner asks (e.g. 「我要看計畫」「參與模式」) or the Project section sets `Involvement default: involved`. Stop for approval after the plan and after the briefing, and ask about major decisions all at once, each with your recommended answer.
- **Autopilot (自主開發):** starts only when the owner says 「開始自主開發」, optionally with a priority direction, and runs until they ask to stop. You invent requirements and ship continuously. Use the `wf-autopilot` skill.

**Always ask the owner first, in every mode:**

1. Going live: merging into `main`, production deploys, publishing packages or app releases.
2. Spending money: paid services, plans or usage.
3. Production data and secrets: reading or changing real data, migrations against non-local databases, sending real emails or messages, creating or rotating real credentials or keys.

In Autonomous and Autopilot modes, do not wait at these: implement up to that point (code, migration files, config, mocks), skip the action itself, and list it under 「需要你執行或核准」 in the briefing and PR. Work blocked by one goes in a draft PR that stays unmerged; continue with other work.

Everything else, including installing packages, opening PRs and merging into `develop` (which updates staging), needs no approval. Rule conflicts (e.g. a language outside the Tech stack): prefer a compliant alternative; if none exists, proceed and record it as a major decision.

## Workflow

Default loop for any non-trivial change: **Explore → Tidy docs → Plan → Implement → Verify → Review → Sync docs → Explain → Ship**. A typo-sized fix skips Tidy docs, Plan, Review and Explain, but never the Sync docs assessment. Run each step's skill on your own initiative; the owner does not need to name it. Skills live in `.agents/skills/<name>/SKILL.md`; if your tool does not auto-load them, read the matching file when its step comes up.

1. **Explore** — read the relevant code, tests and docs first. Do not guess at APIs; open the file.
2. **Tidy docs** — `wf-docs` mode A: verify and condense the docs the task relies on.
3. **Plan** — `wf-plan` for new features, changes touching more than ~3 files, schema/API changes or anything ambiguous; it runs `wf-design` when the task touches any UI and `wf-architecture` when it changes structure, schema or APIs. Involved mode stops here for approval.
4. **Implement** — small, focused steps following existing patterns. No unrelated refactors or drive-by reformatting.
5. **Verify** — `wf-verify`: the checks related to the change; CI on the PR runs the full suite. Never claim something works without running it.
6. **Review** — `wf-review` on your own diff.
7. **Sync docs** — `wf-docs` mode B, after every finished item, however small: assess whether related docs need updating, tidying or condensing, and make the needed changes in the same PR.
8. **Explain** — `wf-explain`: complete zh-TW briefing of flow and business logic. Involved mode stops here for approval.
9. **Ship** — `wf-ship`: PR into `develop`, merge once CI passes, delete the branch.
10. **Release** — `wf-release`, only when the owner asks to go live (「上線」「發布」).

Other skills: `wf-init` (new project setup), `wf-ci` (any CI/CD change), `wf-research` (weekly research), `wf-usertest` (simulated user testing), `wf-autopilot` (自主開發).

## Tech stack

Applies to new projects and components. An existing project keeps its stack; never rewrite code into another language unless the owner asks. Setup details are in `wf-init`.

- **Rust or Go only** for all code (services, APIs, CLIs, workers, libraries, tools, scripts). Go by default; Rust for performance-critical, low-level, embedded or WASM work.
- **Every UI is React + TypeScript + shadcn/ui + Tailwind CSS**, the only place a non-Rust/Go language is allowed.
  - Web: separate `frontend/` (Vite) and `backend/` (Rust/Go HTTP/JSON API, no server-side rendering).
  - Desktop/mobile: Tauri (Rust, default) or Wails (Go, desktop only).
  - Terminal: Bubble Tea + Lip Gloss (Go) or Ratatui (Rust); CLIs follow clig.dev.
- **Architecture:** folder structure, modules, database and APIs follow `docs/architecture.md` (`wf-architecture`).
- **Design:** UI work follows the UX and visual direction in `docs/design.md` (`wf-design`) and the `frontend-design` skill.
- **Dependencies:** install packages and tools whenever they help, without asking. Prefer well-maintained ones, use the ecosystem's package manager, commit lockfiles, and list what you added and why.

## Engineering rules

- No code comments. Make code self-explanatory through clear naming, small functions and types. Only exceptions: comments a tool requires to work (shebangs, lint/type-checker directives, license headers, doc comments a public API generator needs). Put explanations in the plan, commit message or PR. Leave existing comments alone unless the code they describe changes.
- Tests: add or update tests for every behavior change. Bug fix = failing test first, then the fix.
- Keep diffs minimal and reviewable. One logical change per commit.
- Never commit secrets, `.env` files, credentials, or large generated artifacts.
- Subagents: use one only for sizeable, independent work (parallel features, a wide multi-file investigation, a simulated user), never for what you can finish in a handful of tool calls or to double-check your own work. Run them on the session's model and set effort to match the work.
- When unsure about intent: in Involved mode ask one concise question; otherwise follow your recommendation and record it. When unsure about code, read it.
- Report results honestly: failed checks, skipped steps and known gaps go in the summary.

## Git and releases

- **`main` is production; `develop` is staging** (every update deploys staging). `develop` is long-lived: never delete it, never use it as a PR head; if missing, create it from `main`. Do not rely on branch protection: GitHub Free does not enforce it on private repositories.
- **Every change:** its own branch from the latest `origin/develop` → related local checks → PR into `develop` → merge it yourself once CI passes, without asking → delete the branch locally and on the remote (`wf-ship`).
- **Going live:** only via `wf-release`: a temporary `release/YYYY-MM-DD` branch from `develop`, a PR into `main`, merged by the owner.
- **Never commit directly to `main` or `develop`**, except syncing `main` back into `develop` after a release and Autopilot bookkeeping in `docs/autopilot.md` and `docs/user-feedback.md`.
- **Branch names:** `<type>/<short-kebab-description>`, 2–5 lowercase English words that say what the branch changes (e.g. `feat/user-login`, `fix/null-avatar`). Never generic or opaque names (`feat/update`, `fix/bug`, `wip`, `task-1`, dates, random or session suffixes, tool prefixes like `claude/`). Only exception: `release/YYYY-MM-DD` (add `-2`, `-3` for further releases the same day).
- **Working with branches:** create, split, switch and commit on your own branches freely, and merge `develop` into them to stay current. Never switch with uncommitted changes (commit or stash; never discard work), only rewrite or delete branches you created, never force-push. List the branches you created in the briefing.
- **Commits:** Conventional Commits, subject in zh-TW, ≤ 72 chars: `fix(auth): 修正 token 過期未重新整理`.
- **CI/CD:** use `wf-ci` for any workflow change. In short: tests, lint, typecheck and build on every PR; vulnerability scans and Docker build only on PRs into `main`; nothing for docs-only changes.

## Docs

`docs/README.md` indexes every doc and its purpose; keep it current. AI-maintained docs: `docs/plans/` (`wf-plan`), `docs/design.md` (`wf-design`), `docs/architecture.md` (`wf-architecture`), `docs/autopilot.md` (`wf-autopilot`), `docs/research-updates.md` (`wf-research`), `docs/user-feedback.md` (`wf-usertest`).

## Keeping this file useful

- When the owner corrects a mistake that could recur, propose a one-line rule for the "Project rules" section.
- Do not edit content between `ai-workflow:core` markers in a project; it is managed by the ai-workflow kit and overwritten on update.
<!-- ai-workflow:core:end -->
