package domain

import (
	"reflect"
	"testing"
)

func diffLine(trade, name, unit string, quantityMilli, unitPrice int64) LineItem {
	return LineItem{Trade: trade, Name: name, Unit: unit, QuantityMilli: quantityMilli, UnitPrice: unitPrice, UnitCost: 999}
}

func TestDiffQuotes(t *testing.T) {
	previous := QuoteSide{Version: 1, Discount: 1000, Items: []LineItem{
		diffLine("木作", "系統櫃", "式", 1000, 60000),
		diffLine("油漆", "全室乳膠漆", "坪", 30000, 800),
		diffLine("水電", "插座", "個", 5000, 500),
		diffLine("泥作", "浴室防水", "式", 1000, 20000),
	}}
	current := QuoteSide{Version: 2, Discount: 3000, Items: []LineItem{
		diffLine("木作", "系統櫃", "式", 1000, 60000),
		diffLine("油漆", "全室乳膠漆", "坪", 32000, 800),
		diffLine("水電", "插座", "組", 6000, 450),
		diffLine("水電", "暖風機", "台", 1000, 12000),
	}}
	diff := DiffQuotes(previous, current)
	want := QuoteVersionDiff{
		PreviousVersion: 1,
		Added:           []QuoteDiffItem{{Trade: "水電", Name: "暖風機", Unit: "台", QuantityMilli: 1000, UnitPrice: 12000, Amount: 12000}},
		Removed:         []QuoteDiffItem{{Trade: "泥作", Name: "浴室防水", Unit: "式", QuantityMilli: 1000, UnitPrice: 20000, Amount: 20000}},
		Changed: []QuoteDiffChange{
			{
				Before: QuoteDiffItem{Trade: "油漆", Name: "全室乳膠漆", Unit: "坪", QuantityMilli: 30000, UnitPrice: 800, Amount: 24000},
				After:  QuoteDiffItem{Trade: "油漆", Name: "全室乳膠漆", Unit: "坪", QuantityMilli: 32000, UnitPrice: 800, Amount: 25600},
			},
			{
				Before: QuoteDiffItem{Trade: "水電", Name: "插座", Unit: "個", QuantityMilli: 5000, UnitPrice: 500, Amount: 2500},
				After:  QuoteDiffItem{Trade: "水電", Name: "插座", Unit: "組", QuantityMilli: 6000, UnitPrice: 450, Amount: 2700},
			},
		},
		DiscountBefore: 1000,
		DiscountAfter:  3000,
		TotalBefore:    106500 - 1000,
		TotalAfter:     100300 - 3000,
		TotalDelta:     (100300 - 3000) - (106500 - 1000),
	}
	if !reflect.DeepEqual(diff, want) {
		t.Fatalf("diff = %+v\nwant %+v", diff, want)
	}
}

func TestDiffQuotesPrefersExactKeyOverNameFallback(t *testing.T) {
	previous := QuoteSide{Version: 1, Items: []LineItem{
		diffLine("木作", "層板", "片", 2000, 1000),
		diffLine("系統櫃", "層板", "片", 3000, 1500),
	}}
	current := QuoteSide{Version: 2, Items: []LineItem{
		diffLine("系統櫃", "層板", "片", 3000, 1500),
		diffLine("木作", "層板", "片", 2000, 1000),
		diffLine("木作", "層板", "片", 1000, 1000),
	}}
	diff := DiffQuotes(previous, current)
	if len(diff.Changed) != 0 || len(diff.Removed) != 0 || len(diff.Added) != 1 || diff.Added[0].QuantityMilli != 1000 {
		t.Fatalf("diff = %+v, want one added duplicate and nothing else", diff)
	}
	if diff.TotalDelta != 1000 {
		t.Errorf("total delta = %d, want 1000", diff.TotalDelta)
	}
}

func TestDiffQuotesUnchanged(t *testing.T) {
	items := []LineItem{diffLine("木作", "系統櫃", "式", 1000, 60000)}
	diff := DiffQuotes(QuoteSide{Version: 1, Items: items}, QuoteSide{Version: 2, Items: items})
	if len(diff.Added)+len(diff.Removed)+len(diff.Changed) != 0 || diff.TotalDelta != 0 {
		t.Fatalf("diff = %+v, want no changes", diff)
	}
}
