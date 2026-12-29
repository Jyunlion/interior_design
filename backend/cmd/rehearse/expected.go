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
	skipOffered   = "設計階段跳過的步驟可以標成這案不用做（docs/plans/2026-12-29-first-time-unaided.md）"
	replacedOpen  = "簽過舊版的圖面換了新版、面材表還沒選的面，算進定案總覽的沒定（docs/plans/2026-12-29-first-time-unaided.md）"
	roomsOnly     = "空間總覽只把房間算成空間，清單帶進報價的項目照清單上的空間放（docs/plans/2026-12-29-first-time-unaided.md）"
	ownTradesLeft = "接手前的清單只留前工種自己做的地方（docs/plans/2026-12-28-crew-take-over-check.md）"
	round14       = "bbfdea46"
	paidIsSigned  = "業主照簽名的結算單付款不算內容變動，不用再簽一版（docs/plans/2026-12-13-settlement-transfer-report.md）"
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
	{production: round13, route: "/api/cases/{id}", field: "designStage.steps[].skippable", reason: skipOffered},
	{production: round13, route: "/api/cases/{id}/final-design", field: "open*", reason: replacedOpen},
	{production: round13, route: "/api/cases/{id}/final-design", field: "unsigned*", reason: replacedOpen},
	{production: round13, route: "/api/cases/{id}/design-overview", field: "final.open*", reason: replacedOpen},
	{production: round13, route: "/api/cases/{id}/design-overview", field: "final.unsigned*", reason: replacedOpen},
	{production: round13, route: "/api/cases/{id}/design-overview", field: "spaces", reason: roomsOnly},
	{production: round13, route: "/api/cases/{id}/spaces", field: "spaces*", reason: roomsOnly},
	{production: round13, route: "/api/cases/{id}/meeting-agenda", field: "lines*", reason: replacedOpen},
	{production: round13, route: "/api/share/{crew}", field: "crew.takeOver.lines[]", reason: ownTradesLeft},
	{production: round13, route: "/api/share/{crew}", field: "crew.takeOver.seen", reason: ownTradesLeft},
	{production: round13, route: "/api/cases/{id}/history", field: "events[].key", kind: valueChanged, reason: asksToo},
	{production: round13, route: "/api/cases/{id}/history", field: "events[].subject", kind: valueChanged, reason: asksToo},
	{production: round13, route: "/api/cases/{id}/history", field: "events[].what", kind: valueChanged, reason: asksToo},
	{production: round14, route: "/api/cases/{id}/settlement", field: "latest.changed", kind: valueChanged, reason: paidIsSigned},
	{production: round14, route: "/api/share/{settlement}", field: "settlement.changed", kind: valueChanged, reason: paidIsSigned},
	{production: round14, route: "/api/share/{token}/closing", field: "settlement.changed", kind: valueChanged, reason: paidIsSigned},
	{production: round14, route: "/api/cases/{id}/export", field: "settlements[].changed", kind: valueChanged, reason: paidIsSigned},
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
