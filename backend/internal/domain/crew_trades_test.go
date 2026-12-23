package domain

import (
	"slices"
	"testing"
)

func TestUnscheduledTradesAreTheAgreedOnesNoCrewCovers(t *testing.T) {
	quote := []AgreedTrade{{Trade: "泥作", Net: 100}, {Trade: "水電工程", Net: 100}, {Trade: "木作", Net: 100}, {Trade: "設計費", Net: 100}, {Trade: "工程管理費", Net: 10}, {Trade: "監工", Net: 10}, {Trade: "", Net: 5}}
	cases := []struct {
		name      string
		agreed    []AgreedTrade
		scheduled []string
		want      []string
	}{
		{"names differ but the trade is the same", quote, []string{"木工", "水電"}, []string{"泥作"}},
		{"one crew covers two trades", quote, []string{"泥作、水電", "木作工程"}, []string{}},
		{"a merged quote trade needs each part", []AgreedTrade{{Trade: "水電/空調", Net: 100}}, []string{"水電"}, []string{"空調"}},
		{"work taken out by a change order", append(slices.Clone(quote), AgreedTrade{Trade: "泥作", Net: -100, Deducted: true}), []string{"木作", "水電"}, []string{}},
		{"work only partly taken out", append(slices.Clone(quote), AgreedTrade{Trade: "泥作", Net: -40, Deducted: true}), []string{"木作", "水電"}, []string{"泥作"}},
		{"a free item is still work", []AgreedTrade{{Trade: "清潔", Net: 0}}, nil, []string{"清潔"}},
		{"nothing agreed", nil, []string{"木作"}, []string{}},
	}
	for _, tt := range cases {
		if got := tradeNames(tt.agreed, tt.scheduled); !slices.Equal(got, tt.want) {
			t.Errorf("%s: got %v, want %v", tt.name, got, tt.want)
		}
	}
}

func tradeNames(agreed []AgreedTrade, scheduled []string) []string {
	visits := []ScheduledTrade{}
	for _, trade := range scheduled {
		visits = append(visits, ScheduledTrade{Trade: trade})
	}
	names := []string{}
	for _, trade := range TradesToSchedule(agreed, visits) {
		names = append(names, trade.Trade)
	}
	return names
}

func TestWorkAddedAfterTheTradeIsDoneNeedsAnotherVisit(t *testing.T) {
	const before, done, after = "2026-12-10T02:00:00Z", "2026-12-12T09:00:00Z", "2026-12-15T02:00:00Z"
	quoted := AgreedTrade{Trade: "木作", Net: 100}
	added := func(number int64, net int64, at string) AgreedTrade {
		return AgreedTrade{Trade: "木作工程", Net: net, Deducted: net < 0, ChangeOrderNumber: number, AgreedAt: at}
	}
	inWorkOrder, dismissed := added(2, 80, after), added(2, 80, after)
	inWorkOrder.InWorkOrder, dismissed.NoVisitFor = true, []string{"木作"}
	finished := []ScheduledTrade{{Trade: "木作", DoneAt: done}}
	cases := []struct {
		name   string
		extra  []AgreedTrade
		visits []ScheduledTrade
		want   []int64
	}{
		{"signed after the trade finished", []AgreedTrade{added(2, 80, after)}, finished, []int64{2}},
		{"signed while the crew was working", []AgreedTrade{added(2, 80, before)}, finished, nil},
		{"two late additions", []AgreedTrade{added(1, 80, before), added(2, 80, after), added(3, 20, after)}, finished, []int64{2, 3}},
		{"another visit is scheduled", []AgreedTrade{added(2, 80, after)}, append(slices.Clone(finished), ScheduledTrade{Trade: "木作、油漆"}), nil},
		{"the later visit is done too", []AgreedTrade{added(2, 80, after)}, append(slices.Clone(finished), ScheduledTrade{Trade: "木作", DoneAt: "2026-12-18T09:00:00Z"}), nil},
		{"a visit of another trade", []AgreedTrade{added(2, 80, after)}, append(slices.Clone(finished), ScheduledTrade{Trade: "油漆"}), []int64{2}},
		{"a removal", []AgreedTrade{added(2, -80, after)}, finished, nil},
		{"taken back by a later removal", []AgreedTrade{added(2, 80, after), added(3, -80, after)}, finished, nil},
		{"more added than removed", []AgreedTrade{added(2, 80, after), added(3, -30, after)}, finished, []int64{2}},
		{"a new addition after an earlier removal", []AgreedTrade{added(2, -80, after), added(3, 30, after)}, finished, []int64{3}},
		{"a free addition", []AgreedTrade{added(2, 0, after)}, finished, []int64{2}},
		{"in the work order", []AgreedTrade{inWorkOrder}, finished, nil},
		{"the designer said no visit is needed", []AgreedTrade{dismissed}, finished, nil},
	}
	for _, tt := range cases {
		trades := TradesToSchedule(append([]AgreedTrade{quoted}, tt.extra...), tt.visits)
		if tt.want == nil && len(trades) == 0 {
			continue
		}
		if late := AddedAfterDone(trades); len(late) != 1 || !slices.Equal(late[0].ChangeOrders, tt.want) {
			t.Errorf("%s: got %+v, want change orders %v", tt.name, trades, tt.want)
		}
	}
	if late := AddedAfterDone(TradesToSchedule([]AgreedTrade{quoted, added(2, 80, after)}, nil)); len(late) != 0 {
		t.Errorf("a trade that never came is not work added after it finished: %+v", late)
	}
}
