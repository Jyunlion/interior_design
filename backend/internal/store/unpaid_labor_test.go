package store

import (
	"reflect"
	"testing"
)

func TestUnpaidLaborGroupsCrewAndTradeWithinACase(t *testing.T) {
	rows := []laborPayRow{
		{scheduleID: 1, caseID: 10, crewName: "阿土", trade: "泥作", endsOn: "2026-11-10", payable: 10000, lastWorkOn: "2026-11-10", recorded: 6000},
		{scheduleID: 2, caseID: 10, crewName: "阿土", trade: "泥作", endsOn: "2026-12-20", payable: 5000, lastWorkOn: "2026-11-30", claimed: 1000, recorded: 6000},
		{scheduleID: 3, caseID: 10, crewName: "阿土", trade: "油漆", endsOn: "2026-12-20", payable: 4000, lastWorkOn: "2026-11-30"},
		{scheduleID: 4, caseID: 10, crewName: "小陳", trade: "木作", endsOn: "2026-12-20", payable: 8000, lastWorkOn: "2026-11-24"},
		{scheduleID: 5, caseID: 20, crewName: "阿明", trade: "水電", endsOn: "2026-11-30", payable: 3000, lastWorkOn: "2026-11-30", claimed: 3000},
	}
	got := unpaidLaborByCase(rows, "2026-12-01")
	want := map[int64]unpaidLabor{10: {crews: 2, amount: 16000, scheduleID: 2}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("unpaid labor = %+v, want %+v", got, want)
	}
}

func TestUnpaidLaborWaitsUntilIdleSevenDaysOrEnded(t *testing.T) {
	row := laborPayRow{scheduleID: 1, caseID: 10, crewName: "阿土", trade: "泥作", endsOn: "2026-12-10", payable: 5000, lastWorkOn: "2026-11-25"}
	if got := unpaidLaborByCase([]laborPayRow{row}, "2026-12-01"); len(got) != 0 {
		t.Fatalf("6 days idle: %+v", got)
	}
	if got := unpaidLaborByCase([]laborPayRow{row}, "2026-12-02"); got[10].crews != 1 {
		t.Fatalf("7 days idle: %+v", got)
	}
	row.lastWorkOn = "2026-12-10"
	if got := unpaidLaborByCase([]laborPayRow{row}, "2026-12-11"); got[10].amount != 5000 {
		t.Fatalf("ended yesterday: %+v", got)
	}
}

func TestUnpaidLaborGroupsLooselyWrittenTradesTogether(t *testing.T) {
	rows := []laborPayRow{
		{scheduleID: 1, caseID: 10, crewName: "阿明", trade: "水電", endsOn: "2026-11-10", payable: 5000, lastWorkOn: "2026-11-10", recorded: 3000},
		{scheduleID: 2, caseID: 10, crewName: "阿明", trade: "水電工程", endsOn: "2026-11-20", payable: 5000, lastWorkOn: "2026-11-20", recorded: 3000},
	}
	got := unpaidLaborByCase(rows, "2026-12-01")
	if got[10].crews != 1 || got[10].amount != 7000 {
		t.Fatalf("unpaid labor = %+v", got[10])
	}
}

func TestRecordedLaborMatchesLooseTradeOnly(t *testing.T) {
	raw := `[{"trade":"水電工程","amount":3000},{"trade":" 水電 ","amount":1000},{"trade":"電工","amount":500}]`
	got, err := recordedLabor(raw, "水電")
	if err != nil || got != 4000 {
		t.Fatalf("recorded = %d, %v", got, err)
	}
	if got, err := recordedLabor("", "水電"); err != nil || got != 0 {
		t.Fatalf("empty = %d, %v", got, err)
	}
}
