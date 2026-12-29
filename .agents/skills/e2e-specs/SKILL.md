---
name: e2e-specs
description: Project rules for Playwright specs in frontend/e2e. Use before running, adding, changing or debugging an e2e spec.
---

# E2E specs

- `npm run e2e` uses a phone viewport and builds the SPA and Go server itself; CI job `e2e`.
- The `studio-global` specs change studio-wide settings and are skipped when a `main` spec fails; run them alone with `-- --project=studio-global --no-deps`.
- `E2E_BROWSER=webkit` runs only the tests tagged `@iphone` on WebKit with an iPhone profile (needs `npx playwright install --with-deps webkit`).
- Add a spec only for a new journey between roles or for something only a real browser shows. Never delete coverage just to save time.
- `logIn` signs in through the API and opens no page: call `page.goto` next.
- A visit seeded relative to today needs `sundayWork: true` when the test counts its days or first working day, or it fails whenever that date is a Sunday.
- Playwright blocks service workers by default; only `open-offline.spec.ts` allows them.
- A new Playwright project needs its own part of the `e2e-test` job in `ci.yml`.
