# Autopilot batches

Project additions to `wf-autopilot`. The trial of one PR per item ended on 2026-12-30: waiting stayed above the agreed 30% in both rounds (`docs/autopilot.md` 「加快開發」), so a wave is one integration branch and one PR again.

1. **Slice** each item to one page or one flow, about 30 minutes including tests. Small fixes to the same page go together in one item.
2. **Plan the wave**: agent calls block the coordinator until every agent ends, so start up to 4 agents in one message, each with a queue of 2-4 items and the pages and shared files it may change. No page belongs to two agents in a wave. A due user-testing round takes one of the 4 places.
3. **Agents** work as in `wf-autopilot` steps 4-5: one branch per item, related checks, a report, no PR. Run e2e specs and whole Go packages under `flock /tmp/autopilot-heavy.lock <command>`: on 4 cores they make each other fail.
   - **Never wait over 4 minutes in one reply.** An agent's prompt cache lasts 5 minutes; a longer wait rewrites its whole context (about 73% of agents' cache writes in rounds 13 and 16). Start e2e, Go packages, the rehearsal and any other wait that may take longer with `.agents/skills/repo-operations/scripts/long-run.sh <unique name> '<command, flock included>'`, as the only call in that reply. While it prints `RUNNING`, call it again with the name alone. Put this rule in every agent's brief.
4. **Close the wave** as in `wf-autopilot` step 7. Run the upgrade rehearsal on the integration branch (`docs/deploy.md`), which PRs into `develop` skip, and update `docs/plans/README.md` and the timing row in `docs/autopilot.md` in the same PR.
5. **Merge** only through `.agents/skills/repo-operations/scripts/merge-green.sh <pr> <head sha> rebase`: it refuses unless backend, frontend and `e2e` succeeded on that commit and `develop` did not change the same files outside docs.
6. A PR that conflicts with `develop` gets no CI jobs, only CodeQL: check `mergeable` before waiting. After a merge, search the tree for conflict markers; after a push, confirm it with `git ls-remote`.
7. Stop only processes you started, by saved pid: a name pattern also matches those of the other agents.

## Checks a new feature must be registered in

This is the 「交件前檢查」 list that `wf-autopilot` refers to: when the full suite or CI catches something an agent could have caught, add a row here.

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
| Text, CSS class or CSS variable removed or renamed | grep all of `frontend/src` tests and `frontend/e2e` for it; colors: `meaningColors.test.ts` |
| Anything in `frontend/src/lib` or shared Go answers | the whole `npm test`, or the whole Go package, before the push |
| Go code or tests | `golangci-lint run ./...`, not one package: it also checks the format of test files |
