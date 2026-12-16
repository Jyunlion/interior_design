---
name: wf-ci
description: Create or change the project's GitHub Actions CI/CD - tests, lint, typecheck and build on every PR, plus vulnerability scans and Docker build only on release PRs into main, nothing for docs-only changes, superseded runs cancelled, staging deploys from develop and production deploys from main. Use when setting up a project (wf-init), adding or editing a workflow, or when CI or deploys need changing.
---

# CI/CD

Goal: CI runs the full checks on every PR, so agents only run the checks related to their change locally; the heavier scans and Docker build run only on release PRs, keeping Actions usage low.

## Rules

| Trigger | Workflow | Runs |
|---------|----------|------|
| PR into `develop` | `ci.yml` | tests, lint, typecheck, build |
| PR into `main` (release) | `ci.yml` | the above plus vulnerability scans, and a Docker build if a `Dockerfile` exists |
| push to `develop` | `deploy-staging.yml` | deploy staging |
| push to `main` | `deploy-production.yml` | deploy production |
| docs-only change (`**/*.md`, `docs/**`) | none | `paths-ignore` on every workflow |

Every workflow sets `concurrency` with `cancel-in-progress: true`, per the owner's rule. If the deploy tool cannot be interrupted safely, use `cancel-in-progress: false` for that deploy workflow and record it as a major decision.

## Steps

1. Read the existing workflows in `.github/workflows/` and the Commands table in `AGENTS.md`.
2. Write or adjust `ci.yml` from the template below, keeping only the jobs for parts the project has (`backend/` in Go or Rust, `frontend/`, `Dockerfile`). Use the latest major version of each action.
3. Write the deploy workflows for the project's hosting. Deploy credentials are an always-ask item: write the workflow referencing `secrets.<NAME>`, and list each secret the owner must add (name, where to get it) under 「需要你執行或核准」.
4. Validate the YAML (`actionlint` if available) and ship with `wf-ship`. Workflows only run on GitHub, so say which parts could not be run locally.

## `ci.yml` template

```yaml
name: ci
on:
  pull_request:
    branches: [develop, main]
    paths-ignore: ['**/*.md', 'docs/**']
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
jobs:
  backend-go:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-go@v5
        with:
          go-version-file: backend/go.mod
      - run: go vet ./...
      - run: go test ./...
      - uses: golangci/golangci-lint-action@v8
        with:
          working-directory: backend
      - if: github.base_ref == 'main'
        run: go run golang.org/x/vuln/cmd/govulncheck@latest ./...
  backend-rust:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v5
      - uses: dtolnay/rust-toolchain@stable
        with:
          components: clippy, rustfmt
      - run: cargo fmt --check
      - run: cargo clippy --all-targets -- -D warnings
      - run: cargo test
      - if: github.base_ref == 'main'
        run: cargo install cargo-audit --locked && cargo audit
  frontend:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: frontend
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v4
        with:
          node-version: lts/*
          cache: npm
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npx tsc --noEmit
      - run: npm test -- --run
      - run: npm run build
      - if: github.base_ref == 'main'
        run: npm audit --audit-level=high
  docker:
    if: github.base_ref == 'main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: docker/setup-buildx-action@v3
      - uses: docker/build-push-action@v6
        with:
          push: false
```

Keep only one of `backend-go` / `backend-rust`. Drop `docker` when there is no `Dockerfile`.

## Deploy workflow shape

```yaml
name: deploy-staging
on:
  push:
    branches: [develop]
    paths-ignore: ['**/*.md', 'docs/**']
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: staging
    steps:
      - uses: actions/checkout@v5
      - run: <build and deploy commands for the hosting provider>
        env:
          DEPLOY_TOKEN: ${{ secrets.STAGING_DEPLOY_TOKEN }}
```

`deploy-production.yml` is the same with `branches: [main]`, `environment: production` and production secrets.
