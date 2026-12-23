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
		if got := UnscheduledTrades(tt.agreed, tt.scheduled); !slices.Equal(got, tt.want) {
			t.Errorf("%s: got %v, want %v", tt.name, got, tt.want)
		}
	}
}
