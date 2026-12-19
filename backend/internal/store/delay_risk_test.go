package store

import (
	"database/sql"
	"reflect"
	"testing"
)

func delayCase(finishOn string) Case {
	return Case{CaseInput: CaseInput{FinishOn: finishOn, OffWeekdays: []int{0}, WorkOnHolidays: true}}
}

func TestDelayRisksFlagsFinishWithinSevenWorkdaysWithOpenWork(t *testing.T) {
	t.Parallel()
	today := "2026-12-21"
	entries := []openCrewEntry{{ID: 1, Trade: "油漆", EndsOn: "2026-12-24"}}
	got := delayRisks(delayCase("2026-12-28"), entries, today)
	want := []DelayRisk{{Kind: DelayFinishSoon, FinishOn: "2026-12-28", WorkdaysLeft: 7, Unfinished: 1}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("risks = %+v, want %+v", got, want)
	}
	if got := delayRisks(delayCase("2026-12-29"), entries, today); got != nil {
		t.Fatalf("eight workdays left should not flag: %+v", got)
	}
	if got := delayRisks(delayCase("2026-12-28"), nil, today); got != nil {
		t.Fatalf("no open crew work should not flag: %+v", got)
	}
}

func TestDelayRisksFlagsWorkScheduledAfterFinish(t *testing.T) {
	t.Parallel()
	entries := []openCrewEntry{
		{ID: 1, Trade: "木作", CrewName: "阿華", EndsOn: "2027-02-10"},
		{ID: 2, Trade: "水電", EndsOn: "2027-01-05"},
	}
	got := delayRisks(delayCase("2027-02-01"), entries, "2026-12-21")
	want := []DelayRisk{{Kind: DelayAfterFinish, AssignmentID: 1, Trade: "木作", CrewName: "阿華", EndsOn: "2027-02-10", FinishOn: "2027-02-01"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("risks = %+v, want %+v", got, want)
	}
}

func TestDelayRisksFlagsLinkedCrewUnreportedAfterOneWorkday(t *testing.T) {
	t.Parallel()
	entries := []openCrewEntry{
		{ID: 1, Trade: "水電", EndsOn: "2026-12-18", Linked: true},
		{ID: 2, Trade: "泥作", EndsOn: "2026-12-19", Linked: true},
		{ID: 3, Trade: "系統櫃", EndsOn: "2026-12-17", Linked: false},
	}
	got := delayRisks(delayCase(""), entries, "2026-12-21")
	want := []DelayRisk{{Kind: DelayUnreported, AssignmentID: 1, Trade: "水電", EndsOn: "2026-12-18"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Saturday counts as a workday, Sunday does not: got %+v, want %+v", got, want)
	}
}

func TestDelayRisksCountsUnreportedWorkTowardFinishSoon(t *testing.T) {
	t.Parallel()
	entries := []openCrewEntry{{ID: 1, Trade: "水電", EndsOn: "2026-12-17", Linked: true}}
	got := delayRisks(delayCase("2026-12-19"), entries, "2026-12-21")
	if len(got) != 2 || got[0].Kind != DelayFinishSoon || got[0].WorkdaysLeft != 0 || got[0].Unfinished != 1 || got[1].Kind != DelayUnreported {
		t.Fatalf("risks = %+v", got)
	}
}

func TestParseOpenCrewEntriesIgnoresNullAndBadJSON(t *testing.T) {
	t.Parallel()
	if parseOpenCrewEntries(sql.NullString{}) != nil || parseOpenCrewEntries(sql.NullString{Valid: true, String: "{"}) != nil {
		t.Fatal("expected nil")
	}
	got := parseOpenCrewEntries(sql.NullString{Valid: true, String: `[{"id":3,"trade":"木作","crewName":"","endsOn":"2026-12-20","linked":true}]`})
	if len(got) != 1 || got[0].ID != 3 || !got[0].Linked {
		t.Fatalf("entries = %+v", got)
	}
}
