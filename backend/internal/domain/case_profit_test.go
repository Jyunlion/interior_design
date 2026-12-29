package domain

import (
	"slices"
	"testing"
)

func costedLine(trade, name string, quantityMilli, unitPrice, unitCost int64) LineItem {
	return LineItem{Trade: trade, Name: name, Unit: "式", QuantityMilli: quantityMilli, UnitPrice: unitPrice, UnitCost: unitCost}
}

func lumpCrew(id int64, trade, crew string, agreed int64) ProfitCrew {
	return ProfitCrew{AssignmentID: id, Trade: trade, Crew: crew, Agreed: agreed, HasAgreement: true}
}

func tradeOf(t *testing.T, profit CaseProfit, name string) TradeProfit {
	t.Helper()
	index := slices.IndexFunc(profit.Trades, func(trade TradeProfit) bool { return trade.Trade == name })
	if index < 0 {
		t.Fatalf("trade %q missing from %+v", name, profit.Trades)
	}
	return profit.Trades[index]
}

func TestCaseProfitByHand(t *testing.T) {
	profit := CaseProfitOf(CaseProfitInput{
		Quote: ProfitContract{Revenue: 640_000, Items: []LineItem{
			costedLine("水電", "全室配線", 1000, 300_000, 200_000),
			costedLine("木作", "衣櫃", 2000, 100_000, 60_000),
			costedLine("泥作", "防水", 500, 80_000, 50_000),
			costedLine("油漆", "全室油漆", 1000, 100_000, 0),
			costedLine("清潔", "細清", 1000, 10_000, 6_000),
		}},
		Changes: ProfitContract{Revenue: 40_000, Items: []LineItem{
			costedLine("木工", "書櫃", 1000, 50_000, 30_000),
			costedLine("清潔", "細清", -1000, 10_000, 0),
		}},
		Expenses: []ProfitExpense{
			{Trade: "水電", Payee: "阿明", Amount: 80_000, AssignmentID: 1},
			{Trade: "水電工程", Payee: "阿明", Amount: 20_000},
			{Trade: "水電", Payee: "燈具行", Amount: 15_000},
			{Trade: "木作", Payee: "木材行", Amount: 40_000},
		},
		Crews: []ProfitCrew{
			{AssignmentID: 1, Trade: "水電", Crew: "阿明", Agreed: 210_000, HasAgreement: true, PendingClaims: 30_000},
			lumpCrew(2, "泥作", "阿土", 20_000),
		},
	})

	if profit.Revenue != 680_000 || profit.ChangeRevenue != 40_000 || profit.Cost != 395_000 || profit.Profit != 285_000 {
		t.Errorf("revenue/change/cost/profit = %d/%d/%d/%d, want 680000/40000/395000/285000", profit.Revenue, profit.ChangeRevenue, profit.Cost, profit.Profit)
	}
	if want := (SigningProfit{Revenue: 640_000, Cost: 351_000, Profit: 289_000, MissingCost: 1}); profit.Signing == nil || *profit.Signing != want {
		t.Errorf("signing = %+v, want %+v", profit.Signing, want)
	}
	if profit.ChangeProfit != 16_000 {
		t.Errorf("change profit = %d, want 40000 income less 30000 bookcase plus 6000 cleaning saved", profit.ChangeProfit)
	}
	if !slices.Equal(profit.UnknownTrades, []string{"油漆"}) || profit.UncostedDeductions != 0 {
		t.Errorf("unknown trades = %v, uncosted deductions = %d", profit.UnknownTrades, profit.UncostedDeductions)
	}

	electric := tradeOf(t, profit, "水電")
	if electric.Spent != 115_000 || electric.PendingClaims != 30_000 || electric.AgreedLeft != 80_000 || electric.OtherPayees != 15_000 || electric.Cost != 225_000 || electric.Over != 25_000 {
		t.Errorf("electric = %+v", electric)
	}
	if carpentry := tradeOf(t, profit, "木作"); carpentry.Cost != 150_000 || carpentry.Over != 0 || carpentry.Unknown {
		t.Errorf("carpentry = %+v, want the estimate because nothing is agreed", carpentry)
	}
	if tiling := tradeOf(t, profit, "泥作"); tiling.EstimatedCost != 25_000 || tiling.Cost != 20_000 || tiling.Below != 5_000 {
		t.Errorf("tiling = %+v, want half of a lump sum line and the agreed pay", tiling)
	}
	if cleaning := tradeOf(t, profit, "清潔"); cleaning.EstimatedCost != 0 || cleaning.Cost != 0 || cleaning.Quoted != 0 || cleaning.Unknown {
		t.Errorf("cancelled cleaning = %+v, want no cost left", cleaning)
	}
}

func TestCaseProfitTradeCosts(t *testing.T) {
	wired := costedLine("水電", "配線", 1000, 100_000, 70_000)
	uncosted := costedLine("水電", "配線", 1000, 100_000, 0)
	openCrew := ProfitCrew{AssignmentID: 9, Trade: "水電", Crew: "阿明", StillOpen: true}
	cases := map[string]struct {
		items    []LineItem
		changes  []LineItem
		expenses []ProfitExpense
		crews    []ProfitCrew
		orders   []string
		done     bool
		cost     int64
		over     int64
		unknown  bool
	}{
		"agreed pay replaces the estimate":                   {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, cost: 60_000},
		"agreed pay above the estimate":                      {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 90_000)}, cost: 90_000, over: 20_000},
		"agreed pay fully paid counts once":                  {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 60_000}}, cost: 60_000},
		"claims from one visit cover the crew's other visit": {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 40_000), lumpCrew(2, "水電", "阿明", 40_000)}, expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 80_000, AssignmentID: 1}}, cost: 80_000, over: 10_000},
		"paying more than agreed counts what was paid":       {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 75_000}}, cost: 75_000, over: 5_000},
		"a pending claim is part of the agreed pay":          {items: []LineItem{wired}, crews: []ProfitCrew{{AssignmentID: 1, Trade: "水電", Crew: "阿明", Agreed: 60_000, HasAgreement: true, PendingClaims: 60_000}}, cost: 60_000},
		"payment without a trade belongs to the crew":        {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, expenses: []ProfitExpense{{Payee: "阿明", Amount: 25_000}}, cost: 60_000},
		"an agreement without a name covers its trade":       {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "", 60_000)}, expenses: []ProfitExpense{{Trade: "水電", Payee: "明記水電行", Amount: 60_000}}, cost: 60_000},
		"a claim recorded under another payee counts once":   {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, expenses: []ProfitExpense{{Trade: "水電", Payee: "明記水電行", Amount: 60_000, AssignmentID: 1}}, cost: 60_000},
		"materials bought elsewhere add to the pay":          {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, expenses: []ProfitExpense{{Trade: "水電", Payee: "燈具行", Amount: 15_000}}, cost: 75_000, over: 5_000},
		"a second visit without pay keeps the estimate":      {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 30_000), openCrew}, cost: 70_000},
		"an order without a price keeps the estimate":        {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 30_000)}, orders: []string{"水電"}, cost: 70_000},
		"paid so far does not lower the estimate":            {items: []LineItem{wired}, expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 20_000}}, cost: 70_000},
		"no cost and no agreement is unknown":                {items: []LineItem{uncosted}, cost: 0, unknown: true},
		"paid something but the rest is unknown":             {items: []LineItem{uncosted}, expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 20_000}}, cost: 20_000, unknown: true},
		"agreed pay settles an uncosted trade":               {items: []LineItem{uncosted}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 60_000)}, cost: 60_000},
		"uncosted trade above its price":                     {items: []LineItem{uncosted}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 110_000)}, cost: 110_000, over: 10_000},
		"cancelled uncosted item is no longer unknown":       {items: []LineItem{uncosted}, changes: []LineItem{costedLine("水電", "配線", -1000, 100_000, 0)}, cost: 0},
		"part of a costed item cancelled without its cost":   {items: []LineItem{costedLine("水電", "插座", 10_000, 1_000, 700)}, changes: []LineItem{costedLine("水電", "插座", -4_000, 1_000, 0)}, cost: 4_200},
		"scheduled trade missing from the quote":             {items: []LineItem{}, crews: []ProfitCrew{openCrew}, cost: 0, unknown: true},
		"spending on a trade missing from the quote":         {items: []LineItem{}, expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 9_000}}, cost: 9_000, over: 9_000},
		"a finished case counts recorded spending only":      {items: []LineItem{wired}, crews: []ProfitCrew{lumpCrew(1, "水電", "阿明", 90_000)}, expenses: []ProfitExpense{{Trade: "水電", Payee: "阿明", Amount: 50_000}}, done: true, cost: 50_000},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			profit := CaseProfitOf(CaseProfitInput{
				Completed: c.done, Quote: ProfitContract{Revenue: 100_000, Items: c.items}, Changes: ProfitContract{Items: c.changes},
				Expenses: c.expenses, Crews: c.crews, OpenOrderTrades: c.orders,
			})
			trade := tradeOf(t, profit, "水電")
			if trade.Cost != c.cost || trade.Over != c.over || trade.Unknown != c.unknown || profit.Cost != c.cost || len(profit.Trades) != 1 {
				t.Errorf("trade = %+v, case cost %d, want cost %d over %d unknown %v", trade, profit.Cost, c.cost, c.over, c.unknown)
			}
		})
	}
}

func TestPaymentWithoutTradeCoversCrewOfTwoTradesOnce(t *testing.T) {
	profit := CaseProfitOf(CaseProfitInput{
		Crews:    []ProfitCrew{lumpCrew(1, "拆除", "阿明", 30_000), lumpCrew(2, "泥作", "阿明", 50_000)},
		Expenses: []ProfitExpense{{Payee: "阿明", Amount: 45_000}},
	})
	if profit.Cost != 80_000 {
		t.Errorf("cost = %d, want the 80000 agreed and nothing twice: %+v", profit.Cost, profit.Trades)
	}
}

func TestUncostedDeductionThatMatchesNothingIsReported(t *testing.T) {
	profit := CaseProfitOf(CaseProfitInput{
		Quote:   ProfitContract{Revenue: 100_000, Items: []LineItem{costedLine("水電", "配線", 1000, 100_000, 70_000)}},
		Changes: ProfitContract{Revenue: -20_000, Items: []LineItem{costedLine("水電", "少做一間", -1000, 20_000, 0)}},
	})
	if profit.UncostedDeductions != 1 || profit.Revenue != 80_000 || profit.Cost != 70_000 || profit.ChangeProfit != -20_000 {
		t.Errorf("profit = %+v", profit)
	}
}

func TestProfitDropLevel(t *testing.T) {
	signed := func(revenue, cost int64) *SigningProfit {
		return &SigningProfit{Revenue: revenue, Cost: cost, Profit: revenue - cost}
	}
	cases := map[string]struct {
		profit CaseProfit
		target int
		want   ProfitLevel
	}{
		"on target":                         {CaseProfit{Revenue: 100_000, Profit: 20_000, Signing: signed(100_000, 70_000)}, 20, ProfitFine},
		"shown as 20% is not below 20%":     {CaseProfit{Revenue: 100_000, Profit: 19_960, Signing: signed(100_000, 70_000)}, 20, ProfitFine},
		"dropped below target":              {CaseProfit{Revenue: 100_000, Profit: 19_900, Signing: signed(100_000, 70_000)}, 20, ProfitBelowTarget},
		"was already below target":          {CaseProfit{Revenue: 100_000, Profit: 10_000, Signing: signed(100_000, 85_000)}, 20, ProfitFine},
		"already below target, now a loss":  {CaseProfit{Revenue: 100_000, Profit: -1, Signing: signed(100_000, 85_000)}, 20, ProfitLoss},
		"signed at a loss":                  {CaseProfit{Revenue: 100_000, Profit: -5_000, Signing: signed(100_000, 101_000)}, 20, ProfitFine},
		"no target only warns about a loss": {CaseProfit{Revenue: 100_000, Profit: 1_000, Signing: signed(100_000, 70_000)}, 0, ProfitFine},
		"loss without a target":             {CaseProfit{Revenue: 100_000, Profit: -1_000}, 0, ProfitLoss},
		"unknown signing margin":            {CaseProfit{Revenue: 100_000, Profit: 5_000}, 20, ProfitBelowTarget},
		"finished case":                     {CaseProfit{Completed: true, Revenue: 100_000, Profit: -1_000}, 20, ProfitFine},
	}
	for name, c := range cases {
		if got := c.profit.DropLevel(c.target); got != c.want {
			t.Errorf("%s: level = %q, want %q", name, got, c.want)
		}
	}
	if !ProfitLoss.WorseThan(ProfitBelowTarget) || ProfitBelowTarget.WorseThan(ProfitLoss) || ProfitLoss.WorseThan(ProfitLoss) {
		t.Error("a loss is worse than below target, and nothing is worse than itself")
	}
}

func TestAFinishedCaseCountsAgreedPayAndQuotedCostForWhatIsNotRecorded(t *testing.T) {
	input := CaseProfitInput{
		Completed: true,
		Quote: ProfitContract{Revenue: 249_000, Items: []LineItem{
			{Trade: "水電", Name: "配管", QuantityMilli: 1000, UnitPrice: 120_000, UnitCost: 91_000},
			{Trade: "泥作", Name: "貼磚", QuantityMilli: 1000, UnitPrice: 60_000, UnitCost: 36_000},
			{Trade: "油漆", Name: "批土", QuantityMilli: 1000, UnitPrice: 69_000, UnitCost: 40_000},
		}},
		Crews:    []ProfitCrew{{AssignmentID: 1, Trade: "水電", Crew: "阿明", Agreed: 91_000, HasAgreement: true, PendingClaims: 91_000}},
		Expenses: []ProfitExpense{{ID: 1, Trade: "油漆", Payee: "阿德", Amount: 30_000}},
	}
	profit := CaseProfitOf(input)
	if profit.FinishedCost != 91_000+36_000+30_000 || len(profit.UnrecordedTrades) != 1 || profit.UnrecordedTrades[0] != "泥作" {
		t.Fatalf("finished cost = %d, unrecorded = %v", profit.FinishedCost, profit.UnrecordedTrades)
	}
	input.Completed = false
	if running := CaseProfitOf(input); running.FinishedCost != 0 || running.UnrecordedTrades != nil {
		t.Fatalf("running case = %+v", running)
	}
}
