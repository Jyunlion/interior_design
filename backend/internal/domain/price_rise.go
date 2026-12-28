package domain

type CatalogPrices struct {
	Price int64 `json:"price"`
	Cost  int64 `json:"cost"`
}

type PriceRise struct {
	Old CatalogPrices
	New CatalogPrices
}

type PriceRises struct {
	listed map[CostKey]bool
	moved  map[CostKey]PriceRise
}

func NewPriceRises() PriceRises {
	return PriceRises{listed: map[CostKey]bool{}, moved: map[CostKey]PriceRise{}}
}

func (r PriceRises) List(key CostKey) {
	r.listed[key] = true
}

func (r PriceRises) Move(key CostKey, rise PriceRise) {
	r.moved[key] = rise
}

func (r PriceRises) of(item LineItem) (PriceRise, bool) {
	key := CostKeyOf(item.Trade, item.Name, item.Unit, item.BrandModel)
	if !r.listed[key] {
		key.BrandModel = ""
	}
	rise, moved := r.moved[key]
	return rise, moved
}

type RepricedLine struct {
	Position      int    `json:"position"`
	Trade         string `json:"trade"`
	Name          string `json:"name"`
	Unit          string `json:"unit"`
	BrandModel    string `json:"brandModel"`
	Space         string `json:"space"`
	QuantityMilli int64  `json:"quantityMilli"`
	Price         int64  `json:"price"`
	NewPrice      int64  `json:"newPrice"`
	OwnPrice      bool   `json:"ownPrice"`
	UsualPrice    int64  `json:"usualPrice,omitempty"`
	Cost          int64  `json:"cost"`
	NewCost       int64  `json:"newCost"`
	OwnCost       bool   `json:"ownCost"`
}

func (r PriceRises) RepricedLines(items []LineItem) []RepricedLine {
	lines := []RepricedLine{}
	for position, item := range items {
		rise, moved := r.of(item)
		if !moved || item.IsSelectionDifference() {
			continue
		}
		line := RepricedLine{
			Position: position, Trade: item.Trade, Name: item.Name, Unit: item.Unit, BrandModel: item.BrandModel, Space: item.Space, QuantityMilli: item.QuantityMilli,
			Price: item.UnitPrice, NewPrice: item.UnitPrice, Cost: item.UnitCost, NewCost: item.UnitCost,
		}
		if item.IsLowered() {
			line.UsualPrice = item.UsualPrice
		}
		if item.SelectionDelta == 0 && rise.New.Price > 0 && rise.New.Price != rise.Old.Price {
			line.NewPrice = rise.New.Price
			line.OwnPrice = line.NewPrice != line.Price && (item.IsLowered() || line.Price != rise.Old.Price)
		}
		if rise.New.Cost > 0 && rise.New.Cost != rise.Old.Cost {
			line.NewCost = rise.New.Cost
			line.OwnCost = line.NewCost != line.Cost && line.Cost != rise.Old.Cost && line.Cost != 0
		}
		if line.NewPrice != line.Price || line.NewCost != line.Cost {
			lines = append(lines, line)
		}
	}
	return lines
}

func (r PriceRises) WithNewCosts(items []LineItem) []LineItem {
	costed := make([]LineItem, len(items))
	for i, item := range items {
		if rise, moved := r.of(item); moved && item.UnitCost > 0 && item.UnitCost == rise.Old.Cost && rise.New.Cost > 0 {
			item.UnitCost = rise.New.Cost
		}
		costed[i] = item
	}
	return costed
}

type QuoteMargin struct {
	Revenue     int64 `json:"revenue"`
	Cost        int64 `json:"cost"`
	MissingCost int   `json:"missingCost"`
}

func QuoteMarginOf(items []LineItem, discount int64) QuoteMargin {
	margin := QuoteMargin{Revenue: Total(items) - discount}
	for _, item := range items {
		margin.Cost += roundDiv(item.QuantityMilli*item.UnitCost, quantityScale)
		if item.UnitCost == 0 && item.Amount() > 0 {
			margin.MissingCost++
		}
	}
	return margin
}
