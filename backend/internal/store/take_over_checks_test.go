package store

import (
	"slices"
	"testing"
)

func TestTakeOverLinesForMixedTrades(t *testing.T) {
	t.Parallel()
	lists := []WorkStandardList{{Trade: "泥作", Lines: []string{"泥一", "共同", "泥三", "泥四"}}, {Trade: "磁磚/石材", Lines: []string{"磚一", "共同", "磚三"}}}
	for trade, want := range map[string][]string{
		"泥作工程":  {"泥一", "共同", "泥三", "泥四"},
		"石材":    {"磚一", "共同", "磚三"},
		"泥作、磁磚": {"泥一", "磚一", "共同", "泥三", "磚三"},
		"窗簾":    {},
	} {
		if got := TakeOverLinesAfter(lists, trade, "木作"); !slices.Equal(got, want) {
			t.Errorf("%s: %v, want %v", trade, got, want)
		}
	}
}

func TestTakeOverWorkNamesOnlyDefaultLines(t *testing.T) {
	t.Parallel()
	for line := range takeOverWorkOf {
		if !slices.ContainsFunc(DefaultTakeOverChecks, func(list WorkStandardList) bool { return slices.Contains(list.Lines, line) }) {
			t.Errorf("%q is in no default take-over list", line)
		}
	}
}
