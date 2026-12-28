package domain

import (
	"slices"
	"testing"
)

func TestRankBySimilarity(t *testing.T) {
	t.Parallel()
	for name, test := range map[string]struct {
		target CaseShape
		past   []CaseShape
		want   []int
	}{
		"nothing known keeps the newest first": {CaseShape{}, []CaseShape{{AreaPing: 50}, {AreaPing: 20, HouseType: "old"}}, []int{1, 2}},
		"closest area":                         {CaseShape{AreaPing: 30}, []CaseShape{{AreaPing: 60}, {}, {AreaPing: 28}}, []int{2, 3, 1}},
		"same house type wins a similar area":  {CaseShape{AreaPing: 30, HouseType: "old"}, []CaseShape{{AreaPing: 30, HouseType: "new"}, {AreaPing: 30}, {AreaPing: 27, HouseType: "old"}}, []int{3, 2, 1}},
		"same kind of work wins a similar area": {
			CaseShape{AreaPing: 30, Trades: []string{"木作", "油漆"}},
			[]CaseShape{{AreaPing: 30, Trades: []string{"拆除", "泥作"}}, {AreaPing: 28, Trades: []string{"木作工程", "油漆"}}},
			[]int{2, 1},
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if got := RankBySimilarity(test.target, test.past); !slices.Equal(got, test.want) {
				t.Errorf("ranks = %v, want %v", got, test.want)
			}
		})
	}
}
