package domain

type Product struct{ name, unit, brandModel string }

func ProductOf(item LineItem) Product {
	return Product{item.Name, item.Unit, item.BrandModel}
}

func (item LineItem) IsLowered() bool {
	return item.UsualPrice > item.UnitPrice
}

func (item LineItem) LibraryPrice() int64 {
	return max(item.UnitPrice, item.UsualPrice)
}

func (item LineItem) LibraryCost() int64 {
	if item.UnitCost > 0 && item.UsualCost > 0 {
		return item.UsualCost
	}
	return item.UnitCost
}

func (item LineItem) AtUsualPrice() LineItem {
	item.UnitPrice, item.UnitCost = item.LibraryPrice(), item.LibraryCost()
	return item.withoutOneClientPrices()
}

func (item LineItem) withoutOneClientPrices() LineItem {
	item.UsualPrice, item.UsualCost = 0, 0
	return item
}

func (item LineItem) WithCurrentClientPrices() LineItem {
	if !item.IsLowered() {
		item.UsualPrice = 0
	}
	if item.UnitCost == 0 || item.UsualCost <= 0 || item.UsualCost == item.UnitCost {
		item.UsualCost = 0
	}
	return item
}

func MarkCutsToFit(items, saved []LineItem, library map[Product]int64) []LineItem {
	before := map[Product]int64{}
	unchanged := map[Product]map[int64]bool{}
	for _, item := range saved {
		product := ProductOf(item)
		before[product] = max(before[product], item.LibraryPrice())
		if unchanged[product] == nil {
			unchanged[product] = map[int64]bool{}
		}
		unchanged[product][item.UnitPrice] = true
	}
	marked := make([]LineItem, len(items))
	for i, item := range items {
		usual := before[ProductOf(item)]
		if item.SelectionDelta == 0 && !item.IsLowered() && usual > item.UnitPrice && usual == library[ProductOf(item)] && !unchanged[ProductOf(item)][item.UnitPrice] {
			item.UsualPrice = usual
		}
		marked[i] = item
	}
	return marked
}
