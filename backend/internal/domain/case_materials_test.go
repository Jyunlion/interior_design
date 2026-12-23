package domain

import (
	"slices"
	"testing"
)

func TestMissingMaterials(t *testing.T) {
	laborOnly, included := true, false
	wired := costedLine("水電", "配線", 1000, 200_000, 158_000)
	lamps := costedLine("水電", "燈具", 1000, 50_000, 30_000)
	order := func(pay int64, labor *bool) ProfitCrew {
		crew := lumpCrew(1, "水電", "阿明", pay)
		crew.LaborOnly = labor
		return crew
	}
	quoted := []LaborOnlyPrice{{Trade: "水電工程", Crew: "阿明", Lines: []string{"配 線"}}}
	cases := map[string]struct {
		input    CaseProfitInput
		excluded bool
		missing  bool
	}{
		"costs typed by the designer may include materials":    {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}}},
		"costs taken from a quote without materials":           {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, LaborOnlyPrices: quoted}, excluded: true, missing: true},
		"another costed line may be the materials":             {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired, lamps}}, LaborOnlyPrices: quoted}},
		"work order without materials":                         {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, Crews: []ProfitCrew{order(158_000, &laborOnly)}}, excluded: true, missing: true},
		"work order with materials replaces the quote":         {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, LaborOnlyPrices: quoted, Crews: []ProfitCrew{order(190_000, &included)}}},
		"pay agreed on the schedule after that quote":          {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, LaborOnlyPrices: quoted, Crews: []ProfitCrew{order(158_000, nil)}}, excluded: true, missing: true},
		"paying that crew is not buying materials":             {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, LaborOnlyPrices: quoted, Expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 158_000}}}, excluded: true, missing: true},
		"materials recorded from a shop":                       {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, Crews: []ProfitCrew{order(158_000, &laborOnly)}, Expenses: []ProfitExpense{{Trade: "水電工程", Payee: "燈具行", Amount: 9_000}}}},
		"a priced order bought through the crew":               {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, Crews: []ProfitCrew{order(158_000, &laborOnly)}, Expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 9_000, Material: true}}}},
		"materials the client pays for":                        {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, Crews: []ProfitCrew{order(158_000, &laborOnly)}, AdvancedTrades: []string{"水電"}}},
		"an unpriced order on top of the agreed pay":           {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, Crews: []ProfitCrew{order(158_000, &included)}, OpenOrderTrades: []string{"水電"}}, missing: true},
		"an unpriced order the estimate still covers":          {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, Crews: []ProfitCrew{order(100_000, &included)}, OpenOrderTrades: []string{"水電"}}},
		"labor only and unpriced orders":                       {input: CaseProfitInput{Quote: ProfitContract{Items: []LineItem{wired}}, LaborOnlyPrices: quoted, Crews: []ProfitCrew{order(150_000, &laborOnly)}, OpenOrderTrades: []string{"水電"}}, excluded: true, missing: true},
		"a finished case that never recorded any materials":    {input: CaseProfitInput{Completed: true, Quote: ProfitContract{Items: []LineItem{wired}}, Crews: []ProfitCrew{order(158_000, &laborOnly)}, Expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 158_000, AssignmentID: 1}}}, excluded: true, missing: true},
		"a finished case with an order that never got a price": {input: CaseProfitInput{Completed: true, Quote: ProfitContract{Items: []LineItem{wired}}, Expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 158_000}}, OpenOrderTrades: []string{"水電"}}, missing: true},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			profit := CaseProfitOf(c.input)
			trade := tradeOf(t, profit, "水電")
			if trade.MaterialsExcluded != c.excluded || trade.MaterialsMissing != c.missing || profit.AtMost != c.missing {
				t.Errorf("trade = %+v at most %v, want excluded %v missing %v", trade, profit.AtMost, c.excluded, c.missing)
			}
		})
	}
}

func TestTradesThatNeedNoMaterials(t *testing.T) {
	laborOnly := true
	crew := lumpCrew(1, "拆除工程", "阿川", 30_000)
	crew.LaborOnly = &laborOnly
	profit := CaseProfitOf(CaseProfitInput{Crews: []ProfitCrew{crew}})
	if profit.AtMost || len(profit.TradesWithoutMaterials()) != 0 {
		t.Errorf("demolition = %+v, want no missing materials", profit)
	}
	unknown := CaseProfitOf(CaseProfitInput{Crews: []ProfitCrew{{AssignmentID: 2, Trade: "木作", Crew: "阿德", StillOpen: true}}, OpenOrderTrades: []string{"木作", "水電"}})
	if !unknown.AtMost || !slices.Equal(unknown.UnknownTrades, []string{"木作", "水電"}) || len(unknown.TradesWithoutMaterials()) != 0 {
		t.Errorf("unknown costs = %+v, want them listed once as unknown", unknown)
	}
}
