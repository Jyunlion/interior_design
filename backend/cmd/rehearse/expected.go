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
	round14      = "bbfdea46"
	paidIsSigned = "業主照簽名的結算單付款不算內容變動，不用再簽一版（docs/plans/2026-12-13-settlement-transfer-report.md）"
	sameMargin   = "驗收後支出沒記齊的案件照月報的算法算進今年賺到哪了（docs/plans/2026-12-28-year-goal.md）"
	marksGaps    = "年度收支 CSV 標明哪些案件的支出沒記齊（docs/plans/2026-12-24-margin-wording-match.md）"
	allBilled    = "業主請款頁的「這次要付」包含每一期已請款還沒付的（docs/plans/2026-12-22-payment-request-clarity.md）"
	crewLeft     = "師傅已完工就不再提醒把變更單結果告訴他（docs/plans/2026-12-24-shift-later-trades.md）"
)

var expectedChanges = []allowedChange{
	{production: round14, route: "/api/cases/{id}/settlement", field: "latest.changed", kind: valueChanged, reason: paidIsSigned},
	{production: round14, route: "/api/share/{settlement}", field: "settlement.changed", kind: valueChanged, reason: paidIsSigned},
	{production: round14, route: "/api/share/{token}/closing", field: "settlement.changed", kind: valueChanged, reason: paidIsSigned},
	{production: round14, route: "/api/cases/{id}/export", field: "settlements[].changed", kind: valueChanged, reason: paidIsSigned},
	{production: round14, route: "/api/year-goal", field: "byYearEnd", kind: valueChanged, reason: sameMargin},
	{production: round14, route: "/api/year-goal", field: "earned", kind: valueChanged, reason: sameMargin},
	{production: round14, route: "/api/year-goal", field: "done[]", reason: sameMargin},
	{production: round14, route: "/api/year-goal", field: "unsure[]", reason: sameMargin},
	{production: round14, route: "/api/reports/annual.csv", field: "*", reason: marksGaps},
	{production: round14, route: "/api/share/{payment}", field: "installments.thisTime", kind: valueChanged, reason: allBilled},
	{production: round14, route: "/api/export", field: "cases[].crewIssues[].resultUntold", kind: fieldGone, reason: crewLeft},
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
