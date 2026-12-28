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
	beforeRound13    = "fa343877"
	undrawnReminded  = "沒有圖的案件也提醒缺圖，首頁與排程先列缺圖（docs/plans/2026-12-28-missing-drawing-without-files.md）"
	fairActivity     = "14 天內超過 60 則回覆時，每一種輪流取最新的，選材不被請款擠掉（docs/plans/2026-12-28-same-counts-home-and-case.md）"
	purchasesWait    = "業主自己要買、還沒買的東西在進度連結的待處理列成一件（docs/plans/2026-12-28-ask-before-choosing.md）"
	doorsUnstarted   = "定案總覽的「還沒開始」多了室內門表（docs/plans/2026-12-28-door-schedule.md）"
	openNotSettled   = "開關插座、燈具、室內門、冷氣和櫃體還有沒定的項目，就不算已定案，會前議程也列出來（docs/plans/2026-12-28-undecided-stays-undecided.md）"
	airconsUnstarted = "定案總覽的「還沒開始」多了冷氣配置表（docs/plans/2026-12-28-air-con-plan.md）"
)

var expectedChanges = []allowedChange{
	{production: beforeRound13, route: "/api/activity", field: "[]*", reason: fairActivity},
	{production: beforeRound13, route: "/api/cases", field: "*crewReadiness[]*", reason: undrawnReminded},
	{production: beforeRound13, route: "/api/cases/{id}", field: "*crewReadiness[]*", reason: undrawnReminded},
	{production: beforeRound13, route: "/api/cases/{id}/export", field: "case.summary.crewReadiness[]*", reason: undrawnReminded},
	{production: beforeRound13, route: "/api/export", field: "cases[].case.summary.crewReadiness[]*", reason: undrawnReminded},
	{production: beforeRound13, route: "/api/share/{progress}", field: "progress.todos[]", reason: purchasesWait},
	{production: beforeRound13, route: "/api/share/{progress}/todos", field: "todos[]", reason: purchasesWait},
	{production: beforeRound13, route: "/api/cases/{id}/design-overview", field: "final.absent[]", reason: doorsUnstarted},
	{production: beforeRound13, route: "/api/cases/{id}/final-design", field: "absent[]", reason: doorsUnstarted},
	{production: beforeRound13, route: "/api/cases/{id}/design-overview", field: "final.absent[]", reason: airconsUnstarted},
	{production: beforeRound13, route: "/api/cases/{id}/final-design", field: "absent[]", reason: airconsUnstarted},
	{production: beforeRound13, route: "/api/cases/{id}/design-overview", field: "final.open[]*", reason: openNotSettled},
	{production: beforeRound13, route: "/api/cases/{id}/design-overview", field: "final.settled[]*", reason: openNotSettled},
	{production: beforeRound13, route: "/api/cases/{id}/final-design", field: "open[]*", reason: openNotSettled},
	{production: beforeRound13, route: "/api/cases/{id}/final-design", field: "settled[]*", reason: openNotSettled},
	{production: beforeRound13, route: "/api/cases/{id}/meeting-agenda", field: "lines[]*", reason: openNotSettled},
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
