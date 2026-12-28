package store

import (
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestReusableItemsLeaveOutTheOldChoicesAndLists(t *testing.T) {
	t.Parallel()
	got := reusableItems(finalScope{items: []domain.LineItem{
		{Trade: "木作", Name: "木地板", Unit: "坪", QuantityMilli: 8000, UnitPrice: 5200, BrandModel: "海島型橡木", SelectionID: 7},
		{Trade: "系統櫃", Name: "衣櫃", Unit: "尺", QuantityMilli: 9000, UnitPrice: 6800, BrandModel: "E1 板", CabinetKind: "wardrobe", CabinetWidthCm: 273, ListDetail: "主臥衣櫃 273 cm"},
		{Trade: "水電", Name: "取消", Unit: "式", QuantityMilli: -1000, UnitPrice: 100},
	}}, map[catalogKey]catalogPrice{}, time.Time{})
	want := []PastQuoteItem{
		{LineItem: domain.LineItem{Trade: "木作", Name: "木地板", Unit: "坪", QuantityMilli: 8000, UnitPrice: 5200}},
		{LineItem: domain.LineItem{Trade: "系統櫃", Name: "衣櫃", Unit: "尺", QuantityMilli: 9000, UnitPrice: 6800, BrandModel: "E1 板"}},
	}
	if !slices.Equal(got, want) {
		t.Errorf("reusable = %+v, want %+v", got, want)
	}
}
