package domain

import (
	"reflect"
	"testing"
)

func scopeItem(trade, name string, quantityMilli int64) LineItem {
	return LineItem{Trade: trade, Name: name, Unit: "式", QuantityMilli: quantityMilli, UnitPrice: 1000}
}

func TestFinalScope(t *testing.T) {
	quote := []LineItem{scopeItem("木作", "浴櫃", 1000), scopeItem("油漆", "全室乳膠漆", 30000), scopeItem("水電", "插座", 5000)}
	branded := scopeItem("水電", "插座", -1000)
	branded.BrandModel = "國際牌"
	otherUnit := scopeItem("油漆", "全室乳膠漆", -1000)
	otherUnit.Unit = "坪"
	cases := []struct {
		name    string
		changes [][]LineItem
		want    []LineItem
	}{
		{"no change orders", nil, quote},
		{
			"additions are appended",
			[][]LineItem{{scopeItem("水電", "暖風機", 1000)}},
			append(append([]LineItem{}, quote...), scopeItem("水電", "暖風機", 1000)),
		},
		{
			"deduction to zero drops the item",
			[][]LineItem{{scopeItem("木作", "浴櫃", -1000)}},
			[]LineItem{quote[1], quote[2]},
		},
		{
			"deduction beyond the quantity drops the item",
			[][]LineItem{{scopeItem("水電", "插座", -7000)}},
			[]LineItem{quote[0], quote[1]},
		},
		{
			"partial deduction lowers the quantity",
			[][]LineItem{{scopeItem("油漆", "全室乳膠漆", -2500)}},
			[]LineItem{quote[0], scopeItem("油漆", "全室乳膠漆", 27500), quote[2]},
		},
		{
			"unmatched deductions are dropped",
			[][]LineItem{{scopeItem("木作", "鞋櫃", -1000), branded, otherUnit}},
			quote,
		},
		{
			"later orders deduct earlier additions",
			[][]LineItem{{scopeItem("水電", "暖風機", 1000)}, {scopeItem("水電", "暖風機", -1000), scopeItem("木作", "浴櫃", -1000)}},
			[]LineItem{quote[1], quote[2]},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := FinalScope(quote, tc.changes); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("FinalScope() = %+v, want %+v", got, tc.want)
			}
		})
	}
	if quote[0].QuantityMilli != 1000 || len(quote) != 3 {
		t.Fatalf("input was modified: %+v", quote)
	}
}

func TestCombinedScopeListsEachItemOnceWithItsFinalQuantity(t *testing.T) {
	quote := []LineItem{scopeItem("水電", "插座", 3000), scopeItem("水電", "開關", 2000), scopeItem("水電", "插座", 2000)}
	changes := [][]LineItem{
		{scopeItem("水電", "插座", 2000), scopeItem("水電", "暖風機", 1000)},
		{scopeItem("水電", "插座", -6000), scopeItem("水電", "開關", -2000)},
	}
	want := []LineItem{scopeItem("水電", "插座", 1000), scopeItem("水電", "暖風機", 1000)}
	if got := CombinedScope(quote, changes); !reflect.DeepEqual(got, want) {
		t.Fatalf("CombinedScope() = %+v, want %+v", got, want)
	}
	if quote[0].QuantityMilli != 3000 || len(quote) != 3 {
		t.Fatalf("input was modified: %+v", quote)
	}
}

func roomItem(space string, quantityMilli int64) LineItem {
	line := scopeItem("油漆", "乳膠漆", quantityMilli)
	line.Space = space
	return line
}

func TestFinalScopeDeductsFromTheSameRoomFirst(t *testing.T) {
	quote := []LineItem{roomItem("客廳", 14000), roomItem("主臥", 12000), roomItem("", 5000)}
	cases := []struct {
		name      string
		deduction LineItem
		want      []LineItem
	}{
		{"named room", roomItem("主臥", -12000), []LineItem{quote[0], quote[2]}},
		{"no room prefers the unassigned line", roomItem("", -2000), []LineItem{quote[0], quote[1], roomItem("", 3000)}},
		{"unknown room falls back to the first match", roomItem("書房", -4000), []LineItem{roomItem("客廳", 10000), quote[1], quote[2]}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := FinalScope(quote, [][]LineItem{{tc.deduction}}); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("FinalScope() = %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestCombinedScopeDropsTheRoomOfItemsMergedAcrossRooms(t *testing.T) {
	got := CombinedScope([]LineItem{roomItem("客廳", 14000), roomItem("主臥", 12000)}, nil)
	if want := []LineItem{roomItem("", 26000)}; !reflect.DeepEqual(got, want) {
		t.Fatalf("CombinedScope() = %+v, want %+v", got, want)
	}
}
