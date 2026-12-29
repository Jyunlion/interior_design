package main

import (
	"path"
	"strings"
)

type allowedChange struct {
	production string
	route      string
	field      string
	kind       string
	reason     string
}

const (
	round13       = "73bb501a"
	staysSigned   = "已簽名的報價在新版送出後照樣有效，設計階段不退回等確認（docs/plans/2026-12-29-first-time-unaided.md）"
	alreadyBegan  = "動工後把工班往後改期，業主頁維持施工中，不退回尚未開工（docs/plans/2026-12-29-first-time-unaided.md）"
	ownTradesLeft = "接手前的清單只留前工種自己做的地方（docs/plans/2026-12-28-crew-take-over-check.md）"
	asksToo       = "業主的提問不再一律寫成「想調整」（docs/plans/2026-12-29-first-time-unaided.md）"
)

var expectedChanges = []allowedChange{
	{production: round13, route: "/api/cases/{id}", field: "stage.design", reason: staysSigned},
	{production: round13, route: "/api/share/{progress}", field: "progress.stage.design", reason: staysSigned},
	{production: round13, route: "/api/cases/{id}", field: "stage.phase", reason: alreadyBegan},
	{production: round13, route: "/api/cases/{id}", field: "stage.firstEntryOn", reason: alreadyBegan},
	{production: round13, route: "/api/cases/{id}", field: "stage.startsOn", reason: alreadyBegan},
	{production: round13, route: "/api/cases/{id}", field: "stage.next[]", reason: alreadyBegan},
	{production: round13, route: "/api/share/{progress}", field: "progress.stage.phase", reason: alreadyBegan},
	{production: round13, route: "/api/share/{progress}", field: "progress.stage.firstEntryOn", reason: alreadyBegan},
	{production: round13, route: "/api/share/{progress}", field: "progress.stage.startsOn", reason: alreadyBegan},
	{production: round13, route: "/api/share/{progress}", field: "progress.stage.next[]", reason: alreadyBegan},
	{production: round13, route: "/api/share/{crew}", field: "crew.takeOver.lines[]", reason: ownTradesLeft},
	{production: round13, route: "/api/share/{crew}", field: "crew.takeOver.seen", reason: ownTradesLeft},
	{production: round13, route: "/api/cases/{id}/history", field: "events[].key", kind: valueChanged, reason: asksToo},
	{production: round13, route: "/api/cases/{id}/history", field: "events[].subject", kind: valueChanged, reason: asksToo},
	{production: round13, route: "/api/cases/{id}/history", field: "events[].what", kind: valueChanged, reason: asksToo},
}

func allowedFor(production string) []allowedChange {
	current := []allowedChange{}
	for _, change := range expectedChanges {
		if strings.HasPrefix(production, change.production) {
			current = append(current, change)
		}
	}
	return current
}

func split(found []finding, allowed []allowedChange) (unexpected []finding, expectedByReason map[string]int) {
	expectedByReason = map[string]int{}
	for _, finding := range found {
		if reason, ok := reasonFor(finding, allowed); ok {
			expectedByReason[reason]++
			continue
		}
		unexpected = append(unexpected, finding)
	}
	return unexpected, expectedByReason
}

func reasonFor(found finding, allowed []allowedChange) (string, bool) {
	for _, change := range allowed {
		if change.route == found.route && (change.kind == "" || change.kind == found.kind) && fieldMatches(change.field, found.field) {
			return change.reason, true
		}
	}
	return "", false
}

func fieldMatches(pattern, field string) bool {
	matched, err := path.Match(strings.ReplaceAll(pattern, "[]", `\[\]`), field)
	return err == nil && matched
}
