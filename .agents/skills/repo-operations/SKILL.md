---
name: repo-operations
description: Project exceptions for CI, deploys, releases, Dependabot PRs, Go or Node upgrades, weekly research and Autopilot. Use together with wf-ci, wf-release, wf-research or wf-autopilot, and when CI fails.
---

# Repo operations

These rules override the `wf-*` skills where they differ. Setup and commands: `docs/deploy.md`.

## CI and deploys

- `main` → production Cloud Run `interior-design` (`deploy.yml`, after CI on `main` passes); `develop` → staging `interior-design-dev` (`deploy-dev.yml`, separate DB `DEV_DATABASE_URL`). Keep these workflow names although `wf-ci` uses others.
- Every job runs on every PR except docs-only ones, not only on PRs into `main` as `wf-ci` suggests. `backend` and `e2e` only sum up the `backend-test`, `backend-lint`, `backend-upgrade` and `e2e-test` parts.
- Avoid a second push within seconds (it cancels the starting run, which GitHub can hold for 5 minutes): add the PR link to the plan only with a push that is needed anyway.
- Actions are pinned by tag (`.github/zizmor.yml`); checkouts set `persist-credentials: false`, workflows grant `contents: read` (only `dependabot-merge` gets write).

## Releases

- `backend-upgrade` runs only on PRs into `main` and manual CI runs. Before a release run the upgrade rehearsal locally and list intended answer changes in `backend/cmd/rehearse/expected.go` (command: `docs/deploy.md`).
- Branch protection is enforced (public repo): `develop` cannot be deleted or force-pushed; `main` also requires a PR with `backend` and `frontend` green. Releases still use a temporary `release/YYYY-MM-DD` head, since head branches auto-delete on merge.
- Treat CodeQL, secret scanning and Dependabot alerts like failing checks. CodeQL alerts may first show up on the release PR.

## Dependabot and upgrades

- Weekly grouped PRs into `develop`; their English `chore(deps)` subjects are exempt from the zh-TW rule. The `dependabot-merge` job merges green minor/patch groups and starts the staging deploy itself (merges by `GITHUB_TOKEN` trigger no push workflows).
- Majors, GitHub Actions bumps (that token cannot merge workflow changes) and red PRs stay open for an agent: review, fix or replace them, and merge when green.
- Go minor and Node major bumps are ignored there: upgrade those by hand with `go.mod`, `ci.yml` and golangci-lint. When raising Go, raise golangci-lint in `ci.yml` to a release built with that Go, and keep Go on a supported release so `govulncheck` stays green (CI job `security` runs it with the latest Go 1.26 patch).

## Autopilot

Read `references/autopilot-lanes.md` before starting or resuming a run: it replaces the one-PR-per-batch flow of `wf-autopilot` and `wf-ship`. `docs/plans/README.md` counts as a shared doc, so item agents report their requirement # and plan, and the coordinating session updates that index once per wave. After a run, clear the rows of 「批次紀錄」 in `docs/autopilot.md` but keep its timing baselines, the result of the lanes trial and the decision not to use one environment per item.

## Weekly research

The scheduled task recorded in `docs/autopilot.md` sets the topics, branch name and entry format, overriding `wf-research` where they differ. Start each run by handling the Dependabot PRs still open, even in a week without news. When nothing is materially new, change no file and open no research PR.
