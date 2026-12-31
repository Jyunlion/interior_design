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
	round16    = "149b66e0"
	peerHidden = "同業連結不再給進場準備與業主帳號末五碼（docs/plans/2026-12-28-public-write-hardening-r13.md）"
	sameMoment = "同一時間的回覆改成固定順序，封存案件的業主回覆也列進來（docs/plans/2026-12-31-archived-case-money.md）"
)

var expectedChanges = []allowedChange{
	{production: round16, route: "/api/activity", field: "[].*", kind: valueChanged, reason: sameMoment},
	{production: round16, route: "/api/share/{peer}", field: "peer.case.summary.crewReadiness", kind: fieldGone, reason: peerHidden},
	{production: round16, route: "/api/share/{peer}", field: "peer.payments[].payments[].accountLast5", kind: fieldGone, reason: peerHidden},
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
