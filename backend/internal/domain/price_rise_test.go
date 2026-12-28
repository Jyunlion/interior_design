package domain

import "testing"

func tileRises() PriceRises {
	rises := NewPriceRises()
	for _, brand := range []string{"", "冠軍 60x60"} {
		rises.List(CostKeyOf("泥作", "貼磚", "坪", brand))
	}
	rises.Move(CostKeyOf("泥作", "貼磚", "坪", ""), PriceRise{Old: CatalogPrices{Price: 5000, Cost: 3000}, New: CatalogPrices{Price: 5500, Cost: 3400}})
	return rises
}

func tileLine(price, cost int64) LineItem {
	return LineItem{Trade: "泥作工程", Name: "貼磚", Unit: "坪", QuantityMilli: 10000, UnitPrice: price, UnitCost: cost}
}

func TestRepricedLinesTellOwnPricesFromCatalogPrices(t *testing.T) {
	t.Parallel()
	cases := map[string]struct {
		item              LineItem
		found             bool
		newPrice, newCost int64
		ownPrice, ownCost bool
	}{
		"still the catalog price": {item: tileLine(5000, 3000), found: true, newPrice: 5500, newCost: 3400},
		"typed price":             {item: tileLine(5200, 3000), found: true, newPrice: 5500, newCost: 3400, ownPrice: true},
		"cost from a crew":        {item: tileLine(5000, 2800), found: true, newPrice: 5500, newCost: 3400, ownCost: true},
		"cost never filled":       {item: tileLine(5000, 0), found: true, newPrice: 5500, newCost: 3400},
		"already updated":         {item: tileLine(5500, 3400)},
		"half updated":            {item: tileLine(5500, 3000), found: true, newPrice: 5500, newCost: 3400},
	}
	for name, want := range cases {
		lines := tileRises().RepricedLines([]LineItem{{Trade: "木作", Name: "貼磚", Unit: "坪", QuantityMilli: 1000}, want.item})
		if len(lines) == 1 != want.found {
			t.Errorf("%s: lines = %+v", name, lines)
			continue
		}
		if !want.found {
			continue
		}
		line := lines[0]
		if line.Position != 1 || line.NewPrice != want.newPrice || line.NewCost != want.newCost || line.OwnPrice != want.ownPrice || line.OwnCost != want.ownCost {
			t.Errorf("%s: line = %+v", name, line)
		}
	}
}

func TestRepricedLinesFollowTheBrandRow(t *testing.T) {
	t.Parallel()
	listed, unlisted, unit := tileLine(5000, 3000), tileLine(5000, 3000), tileLine(5000, 3000)
	listed.BrandModel, unlisted.BrandModel, unit.Unit = "冠軍 60x60", "白馬 30x60", "片"
	if lines := tileRises().RepricedLines([]LineItem{listed, unlisted, unit}); len(lines) != 1 || lines[0].Position != 1 {
		t.Errorf("lines = %+v, want only the brand that has no row of its own", lines)
	}
}

func TestRepricedLinesKeepThePriceTheClientChose(t *testing.T) {
	t.Parallel()
	chosen, difference := tileLine(5000, 3000), tileLine(5000, 3000)
	chosen.SelectionID, chosen.SelectionDelta, chosen.SelectionUnitDelta = 7, 4000, 400
	difference.SelectionID, difference.SelectionDelta = 8, 4000
	lines := tileRises().RepricedLines([]LineItem{chosen, difference})
	if len(lines) != 1 || lines[0].NewPrice != 5000 || lines[0].NewCost != 3400 {
		t.Errorf("lines = %+v, want only the new cost of the chosen material", lines)
	}
}

func TestRepricedLinesNeverClearAPrice(t *testing.T) {
	t.Parallel()
	rises := NewPriceRises()
	key := CostKeyOf("泥作", "貼磚", "坪", "")
	rises.List(key)
	rises.Move(key, PriceRise{Old: CatalogPrices{Price: 5000, Cost: 3000}})
	if lines := rises.RepricedLines([]LineItem{tileLine(5000, 3000)}); len(lines) != 0 {
		t.Errorf("lines = %+v", lines)
	}
}

func TestQuoteMarginCountsWhatHasNoCost(t *testing.T) {
	t.Parallel()
	margin := QuoteMarginOf([]LineItem{tileLine(5000, 3000), tileLine(2000, 0), tileLine(0, 0)}, 1000)
	if margin != (QuoteMargin{Revenue: 69000, Cost: 30000, MissingCost: 1}) {
		t.Errorf("margin = %+v", margin)
	}
}

func TestSignedCostsMoveOnlyWhenTheyCameFromTheCatalog(t *testing.T) {
	t.Parallel()
	items := tileRises().WithNewCosts([]LineItem{tileLine(5000, 3000), tileLine(5000, 2800), tileLine(5000, 0)})
	if items[0].UnitCost != 3400 || items[1].UnitCost != 2800 || items[2].UnitCost != 0 || items[0].UnitPrice != 5000 {
		t.Errorf("items = %+v", items)
	}
}
