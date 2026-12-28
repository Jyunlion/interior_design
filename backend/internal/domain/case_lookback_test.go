package domain

import (
	"reflect"
	"slices"
	"testing"
)

func costed(trade, name, unit string, quantity, price, cost int64) LineItem {
	return LineItem{Trade: trade, Name: name, Unit: unit, QuantityMilli: quantity * 1000, UnitPrice: price, UnitCost: cost}
}

func lookbackInput(items []LineItem, expenses ...ProfitExpense) CaseProfitInput {
	for i := range expenses {
		expenses[i].ID = int64(i + 1)
	}
	return CaseProfitInput{Completed: true, Quote: ProfitContract{Revenue: 1000000, Items: items}, Expenses: expenses}
}

func lookbackTrade(t *testing.T, lookback CaseLookback, name string) LookbackTrade {
	t.Helper()
	position := slices.IndexFunc(lookback.Trades, func(trade LookbackTrade) bool { return trade.Trade == name })
	if position < 0 {
		t.Fatalf("%q missing from %+v", name, lookback.Trades)
	}
	return lookback.Trades[position]
}

func TestLookbackSplitsWhatTheClientPaidFromWhatWasAbsorbed(t *testing.T) {
	t.Parallel()
	input := lookbackInput(
		[]LineItem{costed("泥作", "貼磚", "坪", 10, 15000, 10000), costed("木作", "天花", "坪", 10, 8000, 5000), costed("油漆", "刷漆", "坪", 10, 5000, 3000)},
		ProfitExpense{Trade: "泥作工程", Amount: 150000}, ProfitExpense{Trade: "木作", Amount: 40000}, ProfitExpense{Trade: "油漆", Amount: 33000},
		ProfitExpense{Trade: "", Payee: "五金行", Amount: 2000}, ProfitExpense{Trade: "玻璃", Amount: 7000},
	)
	input.Changes = ProfitContract{Revenue: 40000, Items: []LineItem{costed("泥作", "加貼陽台", "坪", 3, 14000, 10000)}}
	lookback := CaseLookbackOf(input)
	profit := CaseProfitOf(input)

	estimated, _ := profit.EstimatedCost()
	if lookback.Reading != LookbackReadable || lookback.QuotedCost != estimated || lookback.Spent != profit.Cost {
		t.Fatalf("lookback = %+v, want the same totals as the profit %+v", lookback, profit)
	}
	if lookback.Recovered != 30000 || lookback.Absorbed != 20000+3000+2000+7000 || lookback.Saved != 10000 || lookback.Gap != lookback.Absorbed-lookback.Saved {
		t.Errorf("recovered %d, absorbed %d, saved %d, gap %d", lookback.Recovered, lookback.Absorbed, lookback.Saved, lookback.Gap)
	}
	order := []string{}
	for _, trade := range lookback.Trades {
		order = append(order, trade.Trade+" "+string(trade.State))
	}
	if want := []string{"泥作 over", "玻璃 unquoted", "油漆 over", " untraded", "木作 under"}; !slices.Equal(order, want) {
		t.Errorf("order = %q, want %q", order, want)
	}
	if tiling := lookbackTrade(t, lookback, "泥作"); tiling.SignedCost != 100000 || tiling.QuotedCost != 130000 || tiling.Recovered != 30000 || tiling.Gap != 20000 || !slices.Equal(tiling.ExpenseIDs, []int64{1}) {
		t.Errorf("tiling = %+v", tiling)
	}
}

func TestLookbackDoesNotCallMissingRecordsSavings(t *testing.T) {
	t.Parallel()
	items := []LineItem{costed("泥作", "貼磚", "坪", 10, 15000, 10000), costed("木作", "天花", "坪", 4, 8000, 5000), costed("油漆", "刷漆", "坪", 5, 5000, 3000), costed("水電", "迴路", "迴", 1, 5000, 0)}
	input := lookbackInput(items, ProfitExpense{Trade: "泥作", Amount: 110000}, ProfitExpense{Trade: "油漆", Amount: 9000}, ProfitExpense{Trade: "水電", Amount: 8000})
	input.Crews = []ProfitCrew{{AssignmentID: 1, Trade: "油漆", Crew: "阿漆", Agreed: 12000, HasAgreement: true}}
	lookback := CaseLookbackOf(input)
	for name, want := range map[string]LookbackState{"泥作": LookbackOver, "木作": LookbackUnrecorded, "油漆": LookbackIncomplete, "水電": LookbackUncosted} {
		if got := lookbackTrade(t, lookback, name).State; got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
	if lookback.Saved != 0 || lookback.UnrecordedCost != 20000+6000 || lookback.MissingCost != 1 {
		t.Errorf("lookback = %+v", lookback)
	}
}

func TestLookbackDoubtsATradeWithLessThanHalfRecorded(t *testing.T) {
	t.Parallel()
	items := []LineItem{costed("泥作", "貼磚", "坪", 10, 15000, 10000), costed("油漆", "刷漆", "坪", 5, 5000, 3000)}
	lookback := CaseLookbackOf(lookbackInput(items, ProfitExpense{Trade: "泥作", Amount: 100000}, ProfitExpense{Trade: "油漆", Amount: 7000}))
	if got := lookbackTrade(t, lookback, "油漆").State; got != LookbackIncomplete || lookback.Saved != 0 || lookback.UnrecordedCost != 8000 {
		t.Errorf("painting = %q, lookback = %+v", got, lookback)
	}
}

func TestLookbackReadsNothingFromTooFewExpenses(t *testing.T) {
	t.Parallel()
	items := []LineItem{costed("泥作", "貼磚", "坪", 10, 15000, 10000), costed("木作", "天花", "坪", 10, 15000, 10000)}
	for want, input := range map[LookbackReading]CaseProfitInput{
		LookbackNothingYet:  lookbackInput(items),
		LookbackTooFew:      lookbackInput(items, ProfitExpense{Trade: "泥作", Amount: 180000}),
		LookbackReadable:    lookbackInput(items, ProfitExpense{Trade: "泥作", Amount: 100000}, ProfitExpense{Trade: "木作", Amount: 50000}),
		LookbackNothingCost: lookbackInput([]LineItem{costed("泥作", "貼磚", "坪", 10, 15000, 0)}, ProfitExpense{Trade: "泥作", Amount: 100000}),
	} {
		if got := CaseLookbackOf(input); got.Reading != want {
			t.Errorf("reading = %q, want %q: %+v", got.Reading, want, got)
		}
	}
	few := CaseLookbackOf(lookbackInput(items, ProfitExpense{Trade: "泥作", Amount: 180000}))
	if got := few.LearnRefusal(few.Trades[0]); got != LearnNotAtStake {
		t.Errorf("too few expenses still teach a cost: %q", got)
	}
}

func TestLearnedCostsFollowTheRatioOfTheTrade(t *testing.T) {
	t.Parallel()
	items := []LineItem{
		costed("泥作", "貼磚", "坪", 10, 5000, 3000), costed("泥作", "修補", "處", 5, 2000, 800), costed("泥作", "垃圾清運", "式", 1, 9000, 6000), costed("木作", "天花", "坪", 1, 5000, 3000),
	}
	lookback := CaseLookbackOf(lookbackInput(items, ProfitExpense{Trade: "泥作", Amount: 44800}, ProfitExpense{Trade: "木作", Amount: 7000}))
	tiling := lookbackTrade(t, lookback, "泥作")
	want := map[CostKey]LearnedCost{
		CostKeyOf("泥作", "貼磚", "坪", ""): {CaseCost: 3000, NewCost: 3360},
		CostKeyOf("泥作", "修補", "處", ""): {CaseCost: 800, NewCost: 896},
	}
	if got := tiling.LearnedCosts(items); !reflect.DeepEqual(got, want) || lookback.LearnRefusal(tiling) != LearnPossible {
		t.Errorf("learned = %+v, want %+v without the lump sum", got, want)
	}
	if got := lookback.LearnRefusal(lookbackTrade(t, lookback, "木作")); got != LearnTooFar {
		t.Errorf("more than double = %q, want it left to the designer", got)
	}
}

func TestLearnedCostMatchesTheShownPercentByHand(t *testing.T) {
	t.Parallel()
	trade := LookbackTrade{QuotedCost: 164500, Spent: 195000, Gap: 30500}
	for cost, want := range map[int64]int64{14700: 17420, 800: 948} {
		if got := trade.learnedCost(cost); got != want {
			t.Errorf("learnedCost(%d) = %d, want %d: 18.5%% more", cost, got, want)
		}
	}
}

func finishedWith(quoted, spent int64, learned ...string) FinishedLookback {
	items := []LineItem{costed("泥作", "貼磚", "坪", 1, quoted*2, quoted)}
	return FinishedLookback{Lookback: CaseLookbackOf(lookbackInput(items, ProfitExpense{Trade: "泥作", Amount: spent})), LearnedTrades: learned}
}

func TestTradeLessonsNeedSeveralRecentCasesOver(t *testing.T) {
	t.Parallel()
	over, under := finishedWith(100000, 112000), finishedWith(100000, 90000)
	for name, check := range map[string]struct {
		newestFirst []FinishedLookback
		want        []TradeLesson
	}{
		"two over":            {[]FinishedLookback{over, over}, []TradeLesson{{Key: "泥作", Trade: "泥作", Cases: 2, Percent: 12}}},
		"one over":            {[]FinishedLookback{over}, []TradeLesson{}},
		"balanced by savings": {[]FinishedLookback{over, under, finishedWith(100000, 101000)}, []TradeLesson{}},
		"only the last three": {[]FinishedLookback{under, under, under, over, over}, []TradeLesson{}},
		"already learned":     {[]FinishedLookback{finishedWith(100000, 112000, "泥作工程"), over, over}, []TradeLesson{}},
		"over since learned":  {[]FinishedLookback{over, over, finishedWith(100000, 190000, "泥作")}, []TradeLesson{{Key: "泥作", Trade: "泥作", Cases: 2, Percent: 12}}},
		"too few expenses":    {[]FinishedLookback{over, finishedWith(100000, 20000)}, []TradeLesson{}},
	} {
		if got := TradeLessonsOf(check.newestFirst); !reflect.DeepEqual(got, check.want) {
			t.Errorf("%s: %+v, want %+v", name, got, check.want)
		}
	}
}
