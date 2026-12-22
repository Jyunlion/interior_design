package store

import (
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	readinessToday = "2026-12-21"
	readinessSoon  = "2026-12-28"
)

func gapKinds(readiness []CrewReadiness) map[int64][]ReadinessGapKind {
	kinds := map[int64][]ReadinessGapKind{}
	for _, crew := range readiness {
		for _, gap := range crew.Gaps {
			kinds[crew.AssignmentID] = append(kinds[crew.AssignmentID], gap.Kind)
		}
	}
	return kinds
}

func TestCrewReadinessLooksAtCrewsStartingWithinSevenDays(t *testing.T) {
	t.Parallel()
	work := upcomingWork{Crews: []upcomingWorkCrew{
		{ID: 1, Trade: "拆除", StartsOn: "2026-12-20", EndsOn: "2026-12-22"},
		{ID: 2, Trade: "水電", StartsOn: "2026-12-21", EndsOn: "2026-12-22"},
		{ID: 3, Trade: "泥作", StartsOn: "2026-12-28", EndsOn: "2026-12-29"},
		{ID: 4, Trade: "油漆", StartsOn: "2026-12-29", EndsOn: "2026-12-30"},
		{ID: 5, Trade: "木作", StartsOn: "2026-12-24", EndsOn: "2026-12-25", Confirmed: true},
	}}
	got := gapKinds(crewReadiness(work, nil, nil, readinessToday, readinessSoon))
	if len(got) != 2 || len(got[2]) != 1 || got[2][0] != GapCrew || len(got[3]) != 1 {
		t.Fatalf("gaps = %v", got)
	}
}

func TestCrewReadinessWithoutLimitCoversEveryCrewNotStarted(t *testing.T) {
	t.Parallel()
	work := upcomingWork{Crews: []upcomingWorkCrew{
		{ID: 1, Trade: "拆除", StartsOn: "2026-12-20", EndsOn: "2026-12-22"},
		{ID: 2, Trade: "油漆", StartsOn: "2026-12-29", EndsOn: "2026-12-30"},
		{ID: 3, Trade: "木作", StartsOn: "2027-03-01", EndsOn: "2027-03-05"},
	}}
	readiness := crewReadiness(work, nil, nil, readinessToday, crewReadinessUntil(oneCase(1), readinessToday))
	if got := gapKinds(readiness); len(got) != 2 || got[1] != nil {
		t.Fatalf("gaps = %v", got)
	}
	if soon := startingBy(readiness, crewReadinessUntil(everyCase, readinessToday)); len(soon) != 0 {
		t.Fatalf("home readiness = %+v", soon)
	}
}

func TestCrewReadinessMatchesSelectionsAndMaterialsByTrade(t *testing.T) {
	t.Parallel()
	work := upcomingWork{
		Crews: []upcomingWorkCrew{{ID: 1, Trade: "泥作工程", StartsOn: "2026-12-24", EndsOn: "2026-12-26", Confirmed: true}},
		Selections: []upcomingSelection{
			{Location: "浴室", Item: "壁磚", Trade: "泥作"}, {Location: "浴室", Item: "壁磚", Trade: "泥作"},
			{Item: "門檻", Trade: "泥作"}, {Location: "客廳", Item: "乳膠漆", Trade: "油漆"},
		},
		SelectionsSent: true,
	}
	warned := []domain.MaterialOrderWarning{domain.MaterialOrderLateForCrew}
	orders := []MaterialOrder{
		{ID: 1, Item: "地磚", Trade: "泥作", ExpectedOn: "2026-12-25", Warnings: warned},
		{ID: 2, Item: "壁磚", Trade: "泥作", ExpectedOn: "2026-12-23"},
		{ID: 3, Item: "填縫劑", Trade: "泥作"},
		{ID: 4, Item: "漆", Trade: "油漆", ExpectedOn: "2026-12-10", Warnings: []domain.MaterialOrderWarning{domain.MaterialOrderOverdue}},
	}
	readiness := crewReadiness(work, orders, nil, readinessToday, readinessSoon)
	if len(readiness) != 1 || len(readiness[0].Gaps) != 3 {
		t.Fatalf("readiness = %+v", readiness)
	}
	selections := readiness[0].Gaps[0]
	if selections.Kind != GapSelections || !selections.Sent || len(selections.Names) != 2 || selections.Names[0] != "浴室 壁磚" || selections.Names[1] != "門檻" {
		t.Fatalf("selections = %+v", selections)
	}
	if readiness[0].Gaps[1].ID != 1 || readiness[0].Gaps[2].ID != 3 {
		t.Fatalf("material gaps = %+v", readiness[0].Gaps[1:])
	}
	if blocking := countBlockingWarnings(readiness, orders); blocking != 1 {
		t.Fatalf("blocking warnings = %d, want the late tile only", blocking)
	}
}

func TestMaterialMayMissCrew(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, expectedOn, startsOn string
		want                       bool
	}{
		{"arrives before the crew", "2026-12-23", "2026-12-24", false},
		{"arrives the day the crew starts", "2026-12-24", "2026-12-24", false},
		{"arrives after the crew starts", "2026-12-25", "2026-12-24", true},
		{"overdue", "2026-12-20", "2026-12-24", true},
		{"no arrival date", "", "2026-12-24", true},
		{"still missing the day before", "2026-12-22", "2026-12-22", true},
		{"still missing on the day", "2026-12-21", "2026-12-21", true},
	}
	for _, tc := range cases {
		if got := materialMayMissCrew(tc.expectedOn, tc.startsOn, readinessToday); got != tc.want {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestCrewReadinessFlagsPrecedingTradesAndWaitingIssues(t *testing.T) {
	t.Parallel()
	work := upcomingWork{
		Crews: []upcomingWorkCrew{
			{ID: 1, Trade: "水電", StartsOn: "2026-12-10", EndsOn: "2026-12-15", ReworkOpen: true, Linked: true},
			{ID: 2, Trade: "泥作", StartsOn: "2026-12-16", EndsOn: "2026-12-20", Linked: true},
			{ID: 3, Trade: "防水", StartsOn: "2026-12-16", EndsOn: "2026-12-20"},
			{ID: 4, Trade: "空調", StartsOn: "2026-12-16", EndsOn: "2026-12-23", Linked: true},
			{ID: 5, Trade: "木作", StartsOn: "2026-12-24", EndsOn: "2026-12-30", Confirmed: true},
			{ID: 6, Trade: "燈具", StartsOn: "2027-01-05", EndsOn: "2027-01-06", ReworkOpen: true},
		},
		Issues: []upcomingIssue{{ID: 9, Trade: "空調", StartsOn: "2026-12-16", Description: "管線衝突"}, {ID: 10, Trade: "燈具", StartsOn: "2027-01-05", Description: "缺燈"}},
	}
	readiness := crewReadiness(work, nil, nil, readinessToday, readinessSoon)
	if len(readiness) != 1 || readiness[0].AssignmentID != 5 {
		t.Fatalf("readiness = %+v", readiness)
	}
	gaps := readiness[0].Gaps
	if len(gaps) != 3 || gaps[0].Kind != GapRework || gaps[0].ID != 1 || gaps[1].Kind != GapUnreported || gaps[1].ID != 2 || gaps[1].DueOn != "2026-12-20" ||
		gaps[2].Kind != GapIssue || gaps[2].ID != 9 {
		t.Fatalf("gaps = %+v", gaps)
	}
}
