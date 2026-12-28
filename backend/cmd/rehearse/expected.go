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
	beforeRound11  = "b3df296b"
	sameBasisMoney = "現金流與請款預估改用排程日期（docs/plans/2026-12-25-cash-flow-same-basis.md）"
	knownRooms     = "空間選項改成同一個來源（docs/plans/2026-12-25-arrival-day-and-round-33.md）"
	lightsAdded    = "新增燈具表（docs/plans/2026-12-26-lighting-schedule.md）"
	drawingGaps    = "進場前檢查多了還沒有圖（docs/plans/2026-12-26-drawing-set-check.md）"
)

var expectedChanges = []allowedChange{
	{production: beforeRound11, route: "/api/cash-flow", field: "*", reason: sameBasisMoney},
	{production: beforeRound11, route: "/api/cases/{id}/payments", field: "outlook.estimates.*", reason: sameBasisMoney},
	{production: beforeRound11, route: "/api/share/{payment}", field: "installments.lines[].expected.*", reason: sameBasisMoney},
	{production: beforeRound11, route: "/api/share/{quote}", field: "installments.lines[].expected.*", reason: sameBasisMoney},
	{production: beforeRound11, route: "/api/share/{progress}", field: "progress.money.construction.lines[].expected.*", reason: sameBasisMoney},
	{production: beforeRound11, route: "/api/receivables", field: "receivables[].dueAgreed", kind: fieldGone, reason: sameBasisMoney},
	{production: beforeRound11, route: "/api/reports/monthly", field: "receivables[].dueAgreed", kind: fieldGone, reason: sameBasisMoney},
	{production: beforeRound11, route: "/api/cases/{id}/cabinets", field: "rooms[]", kind: rowAdded, reason: knownRooms},
	{production: beforeRound11, route: "/api/cases/{id}/first-meeting", field: "rooms[]", kind: rowAdded, reason: knownRooms},
	{production: beforeRound11, route: "/api/cases/{id}/needs", field: "rooms[]", kind: rowAdded, reason: knownRooms},
	{production: beforeRound11, route: "/api/cases/{id}/outlets", field: "rooms[]", kind: rowAdded, reason: knownRooms},
	{production: beforeRound11, route: "/api/cases/{id}/design-overview", field: "final.absent[]", kind: rowAdded, reason: lightsAdded},
	{production: beforeRound11, route: "/api/cases/{id}/final-design", field: "absent[]", kind: rowAdded, reason: lightsAdded},
	{production: beforeRound11, route: "/api/cases", field: "*crewReadiness[]*", reason: drawingGaps},
	{production: beforeRound11, route: "/api/cases/{id}", field: "*crewReadiness[]*", reason: drawingGaps},
	{production: beforeRound11, route: "/api/cases/{id}/export", field: "case.summary.crewReadiness[]*", reason: drawingGaps},
	{production: beforeRound11, route: "/api/export", field: "cases[].case.summary.crewReadiness[]*", reason: drawingGaps},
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
