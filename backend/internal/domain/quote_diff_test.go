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

func inRoom(space string, line LineItem) LineItem {
	line.Space = space
	return line
}

func TestDiffQuotesMentionsTheRoomOnlyWhenNothingElseChanged(t *testing.T) {
	previous := QuoteSide{Version: 1, Items: []LineItem{
		diffLine("木作", "平釘天花板", "坪", 6000, 3800),
		inRoom("客廳", diffLine("油漆", "乳膠漆", "坪", 14000, 1200)),
		inRoom("主臥", diffLine("油漆", "乳膠漆", "坪", 12000, 1200)),
	}}
	current := QuoteSide{Version: 2, Items: []LineItem{
		inRoom("客廳", diffLine("木作", "平釘天花板", "坪", 6000, 3800)),
		inRoom("主臥", diffLine("油漆", "乳膠漆", "坪", 13000, 1200)),
		inRoom("次臥", diffLine("油漆", "乳膠漆", "坪", 15000, 1200)),
	}}
	diff := DiffQuotes(previous, current)
	if len(diff.Added)+len(diff.Removed) != 0 || len(diff.Changed) != 3 {
		t.Fatalf("diff = %+v, want three changed lines", diff)
	}
	moved, sameRoom, otherRoom := diff.Changed[0], diff.Changed[1], diff.Changed[2]
	if moved.Before.Space != "" || moved.After.Space != "客廳" {
		t.Errorf("moved line = %+v, want the room it went to", moved)
	}
	if sameRoom.Before.QuantityMilli != 12000 || sameRoom.After.QuantityMilli != 13000 {
		t.Errorf("主臥 compared with %+v, want its own line in the previous version", sameRoom.Before)
	}
	if otherRoom.Before.Space != "" || otherRoom.After.Space != "" {
		t.Errorf("line with another change = %+v, want no room", otherRoom)
	}
	if diff.TotalDelta != 1200*2 {
		t.Errorf("total delta = %d, want 2400", diff.TotalDelta)
	}
}

func TestDiffQuotesListsBrandNoteDetailAndTerms(t *testing.T) {
	before := diffLine("木作", "系統櫃", "式", 1000, 60000)
	before.BrandModel, before.ListDetail = "愛菲爾", "主臥 240 cm"
	after := before
	after.BrandModel, after.Note, after.ListDetail = "德國 EGGER", "含五金", ""
	diff := DiffQuotes(QuoteSide{Version: 1, Items: []LineItem{before}, Terms: "保固一年"}, QuoteSide{Version: 2, Items: []LineItem{after}, Terms: "保固兩年"})
	line := QuoteDiffItem{Trade: "木作", Name: "系統櫃", Unit: "式", QuantityMilli: 1000, UnitPrice: 60000, Amount: 60000}
	want := QuoteDiffChange{Before: line, After: line}
	want.Before.BrandModel, want.Before.ListDetail = "愛菲爾", "主臥 240 cm"
	want.After.BrandModel, want.After.Note = "德國 EGGER", "含五金"
	if len(diff.Changed) != 1 || diff.Changed[0] != want || !diff.TermsChanged || diff.TotalDelta != 0 {
		t.Fatalf("diff = %+v, want %+v", diff, want)
	}
	after = before
	after.UnitPrice = 50000
	priced := DiffQuotes(QuoteSide{Version: 1, Items: []LineItem{before}}, QuoteSide{Version: 2, Items: []LineItem{after}})
	if len(priced.Changed) != 1 || priced.Changed[0].Before.BrandModel != "" || priced.TermsChanged {
		t.Fatalf("an unchanged brand is listed: %+v", priced)
	}
}

func TestDiffQuotesTellsPostponedLinesFromRemovedOnes(t *testing.T) {
	t.Parallel()
	previous := QuoteSide{Version: 1, Items: []LineItem{
		inRoom("主臥", diffLine("木作", "衣櫃", "式", 1000, 90000)),
		inRoom("次臥", diffLine("木作", "衣櫃", "式", 1000, 50000)),
		diffLine("木作", "電視牆", "式", 1000, 80000),
		diffLine("木作", "書架", "式", 1000, 5000),
		diffLine("木作", "層板", "片", 1000, 3000),
		diffLine("木作", "層板", "片", 1000, 2000),
	}}
	current := QuoteSide{Version: 2, LeftOut: []LeftOutItem{
		{Name: "衣櫃", Space: "主臥", How: LeftOutLater, Line: "主臥・衣櫃（之後再做）"},
		{Name: "電視牆", How: LeftOutDrop, Line: "電視牆（這次不做）"},
		{Name: "書架", How: LeftOutLater},
		{Name: "層板", How: LeftOutLater, Line: "層板（之後再做）"},
		{Name: "層板", How: LeftOutDrop, Line: "層板（這次不做）"},
	}}
	later := []bool{}
	for _, item := range DiffQuotes(previous, current).Removed {
		later = append(later, item.Later)
	}
	if want := []bool{true, false, false, false, true, false}; !reflect.DeepEqual(later, want) {
		t.Errorf("later = %v, want %v", later, want)
	}
}
