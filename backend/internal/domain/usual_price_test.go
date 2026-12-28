package domain

import "testing"

func TestLibraryPriceIgnoresWhatOneClientBargainedFor(t *testing.T) {
	t.Parallel()
	for _, line := range []struct {
		name        string
		item        LineItem
		price, cost int64
		lowered     bool
	}{
		{"ordinary", LineItem{UnitPrice: 5000, UnitCost: 3000}, 5000, 3000, false},
		{"lowered", LineItem{UnitPrice: 4500, UsualPrice: 5000, UnitCost: 3000}, 5000, 3000, true},
		{"given away", LineItem{UnitPrice: 0, UsualPrice: 5000}, 5000, 0, true},
		{"raised past the usual price", LineItem{UnitPrice: 5200, UsualPrice: 5000}, 5200, 0, false},
		{"guessed cost", LineItem{UnitPrice: 4500, UsualPrice: 5000, UnitCost: 2700, UsualCost: 3000}, 5000, 3000, true},
		{"cost not known", LineItem{UnitPrice: 4500, UsualPrice: 5000, UsualCost: 3000}, 5000, 0, true},
	} {
		if line.item.IsLowered() != line.lowered || line.item.LibraryPrice() != line.price || line.item.LibraryCost() != line.cost {
			t.Errorf("%s: lowered %v, price %d, cost %d", line.name, line.item.IsLowered(), line.item.LibraryPrice(), line.item.LibraryCost())
		}
		usual := line.item.AtUsualPrice()
		if usual.UnitPrice != line.price || usual.UnitCost != line.cost || usual.UsualPrice != 0 || usual.UsualCost != 0 {
			t.Errorf("%s: at the usual price = %+v", line.name, usual)
		}
	}
}

func TestCutsToFitKeepTheLibraryPrice(t *testing.T) {
	t.Parallel()
	saved := []LineItem{
		{Trade: "泥作", Name: "貼磚", Unit: "坪", UnitPrice: 5000},
		{Trade: "木作", Name: "衣櫃", Unit: "尺", UnitPrice: 8000, UsualPrice: 9000},
		{Trade: "油漆", Name: "批土", Unit: "坪", UnitPrice: 12000},
	}
	library := map[Product]int64{ProductOf(saved[0]): 5000, ProductOf(saved[1]): 9000, ProductOf(saved[2]): 1200}
	marked := MarkCutsToFit([]LineItem{
		{Trade: "泥作", Name: "貼磚", Unit: "坪", UnitPrice: 4500},
		{Trade: "泥作", Name: "貼磚", Unit: "坪", UnitPrice: 5000},
		{Trade: "泥作", Name: "貼磚", Unit: "坪", BrandModel: "國產", UnitPrice: 4500},
		{Trade: "木作", Name: "衣櫃", Unit: "尺", UnitPrice: 7500},
		{Trade: "油漆", Name: "批土", Unit: "坪", UnitPrice: 1200},
		{Trade: "清潔", Name: "細清", Unit: "式", UnitPrice: 100},
	}, saved, library)
	for i, want := range []int64{5000, 0, 0, 9000, 0, 0} {
		if marked[i].UsualPrice != want {
			t.Errorf("line %d (%s): usual price %d, want %d", i, marked[i].Name, marked[i].UsualPrice, want)
		}
	}
}
