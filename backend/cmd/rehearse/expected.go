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
	beforeRound13   = "fa343877"
	undrawnReminded = "沒有圖的案件也提醒缺圖，首頁與排程先列缺圖（docs/plans/2026-12-28-missing-drawing-without-files.md）"
)

var expectedChanges = []allowedChange{
	{production: beforeRound13, route: "/api/cases", field: "*crewReadiness[]*", reason: undrawnReminded},
	{production: beforeRound13, route: "/api/cases/{id}", field: "*crewReadiness[]*", reason: undrawnReminded},
	{production: beforeRound13, route: "/api/cases/{id}/export", field: "case.summary.crewReadiness[]*", reason: undrawnReminded},
	{production: beforeRound13, route: "/api/export", field: "cases[].case.summary.crewReadiness[]*", reason: undrawnReminded},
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
