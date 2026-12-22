package domain

import (
	"slices"
	"testing"
)

func tradeLine(trade string, amount int64) LineItem {
	return LineItem{Trade: trade, Name: trade, Unit: "式", QuantityMilli: 1000, UnitPrice: amount}
}

func pastQuote(areaPing int64, houseType string, items ...LineItem) PastQuote {
	return PastQuote{AreaMilli: areaPing * 1000, HouseType: houseType, Items: items}
}

func workedExampleQuotes() []PastQuote {
	return []PastQuote{
		pastQuote(25, "resale", tradeLine("水電", 250_000), tradeLine("木作", 300_000)),
		pastQuote(30, "resale", tradeLine("水電工程", 360_000), tradeLine("木作", 540_000)),
		pastQuote(20, "resale", tradeLine("水電", 320_000)),
	}
}

func suggestionFor(t *testing.T, suggestions []EstimateSuggestion, trade string) EstimateSuggestion {
	t.Helper()
	position := slices.IndexFunc(suggestions, func(suggestion EstimateSuggestion) bool { return suggestion.Trade == trade })
	if position < 0 {
		t.Fatalf("no suggestion for %s in %+v", trade, suggestions)
	}
	return suggestions[position]
}

func TestEstimateWorkedExample(t *testing.T) {
	pool := EstimatePoolOf(workedExampleQuotes(), "resale")
	if !pool.SameHouseType || len(pool.Quotes) != 3 {
		t.Fatalf("pool %+v, want the three resale quotes", pool)
	}
	want := map[EstimateLevel]EstimateRange{
		EstimateBasic:    {Low: 285_000, High: 345_000},
		EstimateStandard: {Low: 310_000, High: 400_000},
		EstimatePremium:  {Low: 340_000, High: 460_000},
	}
	for level, amounts := range want {
		suggestions := pool.Suggest(EstimateBasis{AreaMilli: 28_500, HouseType: "resale", Level: level})
		electric := suggestionFor(t, suggestions, "水電")
		if electric.Low != amounts.Low || electric.High != amounts.High || electric.Cases != 3 || !electric.Common {
			t.Errorf("%s: %+v, want %+v from 3 cases", level, electric, amounts)
		}
		carpentry := suggestionFor(t, suggestions, "木作")
		if carpentry.Low != 0 || carpentry.High != 0 || carpentry.Cases != 2 || !carpentry.Common {
			t.Errorf("%s: two cases must not suggest a number: %+v", level, carpentry)
		}
	}
	totals := EstimateAmountsOf([]EstimateRange{want[EstimateStandard], {Low: 400_000, High: 550_000}}, BusinessTaxPercent)
	if totals.Subtotal != (EstimateRange{Low: 710_000, High: 950_000}) || totals.Tax != (EstimateRange{Low: 35_500, High: 47_500}) ||
		totals.Total != (EstimateRange{Low: 745_500, High: 997_500}) {
		t.Errorf("totals %+v", totals)
	}
}

func TestEstimatePoolFallsBackToEveryHouseType(t *testing.T) {
	quotes := append(workedExampleQuotes(), pastQuote(40, "old", tradeLine("水電", 800_000)), pastQuote(0, "old", tradeLine("水電", 1)))
	if pool := EstimatePoolOf(quotes, "old"); pool.SameHouseType || len(pool.Quotes) != 4 {
		t.Errorf("one old house is not enough: %+v", pool)
	}
	if pool := EstimatePoolOf(quotes, ""); pool.SameHouseType || len(pool.Quotes) != 4 {
		t.Errorf("no house type uses every quote with an area: %+v", pool)
	}
}

func TestEstimateSpreadsTheDiscountOverTrades(t *testing.T) {
	quote := pastQuote(10, "", tradeLine("水電", 300_000), tradeLine("木作", 700_000), tradeLine("折讓", -1), tradeLine("", 1))
	quote.Discount = 100_000
	nets := quote.netByTrade()
	want := []tradeNet{{name: "水電", net: 270_000}, {name: "木作", net: 630_000}, {name: EstimateOtherTrade, net: 1}}
	if !slices.Equal(nets, want) {
		t.Errorf("nets %+v, want %+v", nets, want)
	}
	if got := shareOf(900_000_000_000, 999_999_999_999, 1_000_000_000_000); got != 900_000_000_000-1 {
		t.Errorf("large amounts overflowed: %d", got)
	}
}

func TestEstimateRounding(t *testing.T) {
	cases := []struct{ amount, low, high int64 }{
		{0, 0, 0},
		{300, 1_000, 1_000},
		{99_999, 99_000, 100_000},
		{100_001, 100_000, 105_000},
		{313_500, 310_000, 315_000},
		{399_000, 395_000, 400_000},
		{1_234_567, 1_230_000, 1_240_000},
	}
	for _, tc := range cases {
		if low, high := RoundEstimateLow(tc.amount), RoundEstimateHigh(tc.amount); low != tc.low || high != tc.high {
			t.Errorf("%d rounded to %d and %d, want %d and %d", tc.amount, low, high, tc.low, tc.high)
		}
	}
}

func TestScaleEstimateKeepsTheSameAreaExact(t *testing.T) {
	remembered := EstimateRange{Low: 123_456, High: 234_567}
	if got := ScaleEstimate(remembered, 28_500, 28_500); got != remembered {
		t.Errorf("same area changed the numbers: %+v", got)
	}
	if got := ScaleEstimate(EstimateRange{Low: 200_000, High: 300_000}, 25_000, 30_000); got != (EstimateRange{Low: 240_000, High: 360_000}) {
		t.Errorf("30 坪 from 25 坪: %+v", got)
	}
	if got := ScaleEstimate(remembered, 28_500, 0); got != (EstimateRange{}) {
		t.Errorf("an unknown area has no numbers: %+v", got)
	}
}
