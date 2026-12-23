package domain

import (
	"reflect"
	"testing"
)

func TestCaseOutgoingsByHand(t *testing.T) {
	quoted := []LineItem{costedLine("水電", "配線", 1000, 100_000, 70_000)}
	uncosted := []LineItem{costedLine("水電", "配線", 1000, 100_000, 0)}
	claiming := func(crew ProfitCrew, amount int64) ProfitCrew {
		crew.PendingClaims = amount
		return crew
	}
	openCrew := ProfitCrew{AssignmentID: 9, Trade: "水電", Crew: "阿明", StillOpen: true}
	laborOnly := lumpCrew(1, "水電", "阿明", 60_000)
	excluded := true
	laborOnly.LaborOnly = &excluded
	paid := func(amount, assignmentID int64) ProfitExpense {
		return ProfitExpense{Trade: "水電工程", Payee: "阿明", Amount: amount, AssignmentID: assignmentID}
	}
	cases := map[string]struct {
		items []LineItem
		crews []ProfitCrew
		spent []ProfitExpense
		order []string
		done  bool
		want  TradeOutgoing
	}{
		"nothing agreed uses the quoted cost": {items: quoted, spent: []ProfitExpense{paid(20_000, 0)}, crews: []ProfitCrew{openCrew},
			want: TradeOutgoing{NotAgreed: 50_000, Crews: []CrewOutgoing{{AssignmentID: 9, StillOpen: true}}}},
		"agreed pay replaces the quoted cost": {items: quoted, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 60_000, AgreedLeft: 60_000}}}},
		"a claim is part of the agreed pay": {items: quoted, crews: []ProfitCrew{claiming(lumpCrew(1, "水電", "阿明", 60_000), 25_000)}, spent: []ProfitExpense{paid(20_000, 1)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 60_000, Claimed: 25_000, AgreedLeft: 15_000}}}},
		"a claim above the agreed pay is owed as claimed": {items: quoted, crews: []ProfitCrew{claiming(lumpCrew(1, "水電", "阿明", 60_000), 65_000)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 60_000, Claimed: 65_000}}}},
		"money held back until later stays owed": {items: quoted, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, spent: []ProfitExpense{paid(54_000, 1)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 60_000, AgreedLeft: 6_000}}}},
		"a finished and paid trade owes nothing": {items: quoted, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, spent: []ProfitExpense{paid(60_000, 1)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 60_000}}}},
		"a payment linked to the second visit covers that visit": {items: quoted, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 40_000), lumpCrew(2, "水電", "阿明", 30_000)}, spent: []ProfitExpense{paid(30_000, 2)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 40_000, AgreedLeft: 40_000}, {AssignmentID: 2, Agreed: 30_000}}}},
		"other payments cover the earliest visit first": {items: quoted, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 40_000), lumpCrew(2, "水電", "阿明", 30_000)}, spent: []ProfitExpense{paid(45_000, 0)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 40_000}, {AssignmentID: 2, Agreed: 30_000, AgreedLeft: 25_000}}}},
		"an over-claimed first visit eats into the second": {items: quoted, crews: []ProfitCrew{claiming(lumpCrew(1, "水電", "阿明", 40_000), 50_000), lumpCrew(2, "水電", "阿明", 30_000)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 40_000, Claimed: 50_000}, {AssignmentID: 2, Agreed: 30_000, AgreedLeft: 20_000}}}},
		"materials on order keep the rest of the quoted cost": {items: quoted, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 45_000)}, order: []string{"水電"},
			want: TradeOutgoing{NotAgreed: 25_000, Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 45_000, AgreedLeft: 45_000}}}},
		"materials bought elsewhere do not cover the crew": {items: quoted, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, spent: []ProfitExpense{{Trade: "水電", Payee: "燈具行", Amount: 15_000}},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 60_000, AgreedLeft: 60_000}}}},
		"pay without materials says they are missing": {items: quoted, crews: []ProfitCrew{laborOnly},
			want: TradeOutgoing{MaterialsMissing: true, Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 60_000, AgreedLeft: 60_000}}}},
		"no cost and no agreement is unknown": {items: uncosted, crews: []ProfitCrew{openCrew},
			want: TradeOutgoing{CostUnknown: true, Crews: []CrewOutgoing{{AssignmentID: 9, StillOpen: true}}}},
		"spending above the quoted cost leaves nothing": {items: quoted, crews: []ProfitCrew{openCrew}, spent: []ProfitExpense{paid(80_000, 0)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 9, StillOpen: true}}}},
		"an accepted case owes only what was agreed or claimed": {items: append(quoted, uncosted...), done: true, crews: []ProfitCrew{claiming(lumpCrew(1, "水電", "阿明", 40_000), 10_000), openCrew}, spent: []ProfitExpense{paid(20_000, 1)},
			want: TradeOutgoing{Crews: []CrewOutgoing{{AssignmentID: 1, Agreed: 40_000, Claimed: 10_000, AgreedLeft: 10_000}, {AssignmentID: 9, StillOpen: true}}}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			input := CaseProfitInput{Completed: c.done, Quote: ProfitContract{Revenue: 100_000, Items: c.items}, Crews: c.crews, Expenses: c.spent, OpenOrderTrades: c.order}
			c.want.Trade = "水電"
			got := CaseOutgoingsOf(input)
			if len(got) != 1 || !reflect.DeepEqual(got[0], c.want) {
				t.Fatalf("outgoings = %+v, want %+v", got, c.want)
			}
			if trade := tradeOf(t, CaseProfitOf(input), "水電"); !c.done && got[0].Total() != max(0, trade.Cost-trade.Spent) {
				t.Errorf("still to pay %d, want the expected cost %d less the %d already recorded", got[0].Total(), trade.Cost, trade.Spent)
			}
		})
	}
}

func TestCrewLeavesOnTheLastWorkingDay(t *testing.T) {
	sundayOff := NewWorkCalendar([]int{0}, true, []string{"2026-12-19"})
	for name, c := range map[string]struct {
		startsOn, endsOn string
		sundayWork       bool
		want             string
	}{
		"an ordinary end":             {startsOn: "2026-12-16", endsOn: "2026-12-18", want: "2026-12-18"},
		"skips Sunday and an off day": {startsOn: "2026-12-16", endsOn: "2026-12-20", want: "2026-12-18"},
		"works on Sundays":            {startsOn: "2026-12-16", endsOn: "2026-12-20", sundayWork: true, want: "2026-12-20"},
		"no working day at all":       {startsOn: "2026-12-19", endsOn: "2026-12-20", want: "2026-12-20"},
	} {
		t.Run(name, func(t *testing.T) {
			if got := sundayOff.CrewLeavesOn(c.startsOn, c.endsOn, c.sundayWork); got != c.want {
				t.Errorf("leaves on %s, want %s", got, c.want)
			}
		})
	}
}
