# Autopilot lanes (trial)

Replaces Work loop steps 1, 4-7 and the batch PR rules of `wf-autopilot` and `wf-ship`: one PR per item, merged as soon as it is ready. Item failure, blocked items, effort levels and Stop stay as they are there. Reasons, baseline and the test for keeping this: `docs/autopilot.md` 「加快開發（試行）」.

## Coordinator

Agent calls block the coordinator until every agent ends, so agents work as lanes that take the next item themselves.

1. **Slice** each item to one page or one flow, about 30 minutes including tests. Split bigger ones first. Small fixes to the same page, or to pages one lane owns, always go together in one item and one PR (owner, 2026-12-30: second trial, to cut the time spent waiting for CI).
2. **Plan the wave**: up to 4 lanes, started in one message, all on this machine. Give each lane 2-3 items in order and the pages and shared files it may change. No page belongs to two lanes in a wave; home and the case page go to one lane each. An item that needs another item goes later in the same lane.
3. **User testing overlaps**: when a round is due (`wf-autopilot` step 8), it takes one of the 4 lanes and tests `develop` as it was when the wave started. Its findings feed the next wave. Only the pre-release round runs alone.
4. **Brief** each lane with its items, acceptance criteria, pages, the start time of the wave and this file's path.
5. **After the wave**: merge the green PRs that lanes could not merge, run the full CI once on the latest `develop` (`gh api -X POST repos/Jyunlion/interior_design/actions/workflows/ci.yml/dispatches -f ref=develop`; it adds the upgrade rehearsal that PRs into `develop` skip) and fix failures before the next wave. Check each report as `wf-autopilot` step 6 says. Ship one docs-only PR with `docs/plans/README.md` and any condensing, and update `docs/autopilot.md`, including the timing rows.

## Lane agent, per item

1. Note `date +%s` at the start. Branch from the latest `origin/develop` under the item's own name.
2. Plan, build, verify and review as usual, plus the checks below. Update the docs this item makes stale in the same PR, except `docs/plans/README.md`, `docs/autopilot.md` and `docs/user-feedback.md`, which go in the report.
3. Run e2e specs and whole Go packages under `flock /tmp/autopilot-heavy.lock <command>`: on 4 cores they make each other fail. Time the wait for the lock apart from the run.
4. Merge the latest `develop`, push once and open the PR. Wait for CI with one blocking command that reads the REST check runs; meanwhile only read code for the next item. When CI is red, fix this item before the next; never rerun hoping.
5. When backend, frontend and `e2e` are green, run this check and the merge as one command under `flock /tmp/autopilot-merge.lock` (a lock ends with its command), never the wait for CI:
   - Merge only through `.agents/skills/repo-operations/scripts/merge-green.sh <pr> <head sha>`: it refuses unless all three jobs succeeded on that commit and `develop` did not change the same files outside docs. A wait that timed out is not green.
   - `develop` has no new product code since the push, or only `docs/` files overlap and merge cleanly: squash-merge.
   - It has, in other files: merge it locally without pushing, run typecheck, build, `npm run size`, `go vet` and the item's own tests, then squash-merge the PR.
   - It has, in the same files, or that check fails: release the lock, push the merged and fixed branch, and wait for CI again.
6. If a merge is refused by permissions, leave the green PR open, report it and go on.
7. Start no new item later than 60 minutes after the wave started. Return unstarted items.

Report per item, besides what `wf-autopilot` step 2 asks: PR, and minutes for development, local tests, waiting (locks, CI, merge) and total, plus the number of red CI runs.

## Checks a new feature must be registered in

This is the 「交件前檢查」 list that `wf-autopilot` refers to: when the full suite or CI catches something a lane could have caught, add a row here.

| Change | Check |
|---|---|
| Form or draft | `unsavedEdits.test.ts`, `typingGuards.test.ts` |
| Greeting or message text | `myWords.test.ts` |
| Text field on a share link | `share_text_limits_test.go` |
| Data on a share link | `share_leak_sweep_test.go` (peer link too), `share_round_trips_test.go` |
| Photo upload | `photo_metadata_test.go` |
| Designer page or lazy case tab | `designer_preload.go` (`go test ./internal/httpapi -run Preload`) |
| Task that can only be snoozed to tomorrow | `snoozeUntilTomorrowOnly` and `tomorrowOnlyKeys` |
| Query across cases | `TestSampleCaseStaysOutOfTheRestOfTheStudio` |
| Any frontend change | `npm run build && npm run size`: compare with `develop`; move page-only code out instead of raising a budget |
| Answer changed on purpose | `backend/cmd/rehearse/expected.go` |
| New chunk name in `frontend/codeSplitting.ts` | `go test ./internal/httpapi -run 'Chunk\|Preload'` and `e2e/share-preload.spec.ts` |
| Case page or 工地 tab content | e2e `sample-case`, `work-standards`, `case-page-landing` |
| New button with a generic name (更多, 編輯) | grep `frontend/e2e` for that name first |
| Component that loads data added, renamed or replaced | `silentLoads.test.ts` (or the whole `npm test`, about a minute) |
| Sentence, label or button text changed (also breakdowns shared with client pages), or now shown twice on a page | grep `frontend/e2e` for the old and new text; design tab also `meeting-agenda`, `case-alerts`, `client-intake` |
