package domain

import (
	"slices"
	"testing"
)

func quoteLine(trade, name, unit string, price int64) LineItem {
	return LineItem{Trade: trade, Name: name, Unit: unit, QuantityMilli: 1000, UnitPrice: price}
}

func TestItemNameKeyIgnoresHowTheNameIsWritten(t *testing.T) {
	t.Parallel()
	for name, want := range map[string]string{
		"廢棄物清運":           "廢棄物清運",
		" 廢棄物 清運費 ":       "廢棄物清運",
		"全室細清（含玻璃）":       "細清",
		"保護工程":            "保護",
		"清潔費用":            "清潔",
		"ＰＶＣ地板":           "pvc地板",
		"（清運）":            "清運",
		"運費":              "運費",
		"全室":              "全室",
		"未關（括號":           "未關括號",
		"・、":              "",
		"冷氣-安裝":           "冷氣安裝",
		"地坪磁磚（60x60）工程費用": "地坪磁磚",
	} {
		if got := ItemNameKey(name); got != want {
			t.Errorf("ItemNameKey(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestUsualItemsCountQuotesNotLines(t *testing.T) {
	t.Parallel()
	usual := UsualItemsOf([][]LineItem{
		{quoteLine("清潔", "細清", "坪", 0), quoteLine("油漆", "乳膠漆", "坪", 1200), quoteLine("油漆", "乳膠漆", "坪", 1100), quoteLine("設計", "圖面", "式", 9), {Trade: "拆除", Name: "舊櫃", Unit: "式", QuantityMilli: -1000, UnitPrice: 500}},
		{quoteLine("清潔工程", "全室細清（含玻璃）", "式", 9000), quoteLine("油漆", "乳膠漆", "坪", 900), quoteLine("", "設計費", "式", 9)},
		{quoteLine("油漆工程", "櫃體噴漆", "尺", 700), quoteLine("設計", "圖面", "式", 9), quoteLine("拆除", "地磚", "坪", 700), quoteLine("", "設計費", "式", 9)},
	})
	wantItems := []UsualItem{
		{Key: "細清", Trade: "清潔", Name: "細清", Unit: "式", Quotes: 2, LastUnitPrice: 9000},
		{Key: "乳膠漆", Trade: "油漆", Name: "乳膠漆", Unit: "坪", Quotes: 2, LastUnitPrice: 1200},
	}
	if !slices.Equal(usual.Items, wantItems) {
		t.Fatalf("items = %+v", usual.Items)
	}
	wantTrades := []UsualTrade{
		{Key: "油漆", Trade: "油漆", Quotes: 3, Top: wantItems[1]},
		{Key: "清潔", Trade: "清潔", Quotes: 2, Top: wantItems[0]},
	}
	if !slices.Equal(usual.Trades, wantTrades) {
		t.Fatalf("trades = %+v", usual.Trades)
	}
}

func TestUsualItemsNeedThreeQuotesAndTwoThirds(t *testing.T) {
	t.Parallel()
	cleaned, plain := []LineItem{quoteLine("清潔", "細清", "坪", 300)}, []LineItem{}
	if usual := UsualItemsOf([][]LineItem{cleaned, cleaned}); len(usual.Items)+len(usual.Trades) != 0 {
		t.Fatalf("two quotes are not a habit: %+v", usual)
	}
	if usual := UsualItemsOf([][]LineItem{cleaned, cleaned, plain, plain}); len(usual.Items)+len(usual.Trades) != 0 {
		t.Fatalf("half is not a habit: %+v", usual)
	}
	if usual := UsualItemsOf([][]LineItem{cleaned, plain, cleaned, cleaned}); len(usual.Items) != 1 || usual.Items[0].Quotes != 3 {
		t.Fatalf("three of four is a habit: %+v", usual)
	}
}

func TestSimilarQuotesPreferTheSameHouseType(t *testing.T) {
	t.Parallel()
	quotes := []QuotedCase{{QuoteID: 5, HouseType: "old"}, {QuoteID: 4, HouseType: "new"}, {QuoteID: 3, HouseType: "old"}, {QuoteID: 2, HouseType: "old"}}
	similar, same := SimilarQuotes(quotes, "old")
	if !same || len(similar) != 3 || slices.ContainsFunc(similar, func(quote QuotedCase) bool { return quote.HouseType != "old" }) {
		t.Fatalf("old = %+v, %t", similar, same)
	}
	for _, houseType := range []string{"new", ""} {
		if similar, same := SimilarQuotes(quotes, houseType); same || len(similar) != 4 {
			t.Fatalf("%q = %+v, %t", houseType, similar, same)
		}
	}
	if similar, _ := SimilarQuotes(make([]QuotedCase, UsualMaxQuotes+5), ""); len(similar) != UsualMaxQuotes {
		t.Fatalf("pool = %d", len(similar))
	}
}
