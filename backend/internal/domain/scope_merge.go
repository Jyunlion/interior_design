package domain

func FinalScope(quoteItems []LineItem, changeOrders [][]LineItem) []LineItem {
	items := append([]LineItem{}, quoteItems...)
	for _, changes := range changeOrders {
		for _, change := range changes {
			if change.QuantityMilli >= 0 {
				items = append(items, change)
				continue
			}
			items = deductScope(items, change)
		}
	}
	return items
}

func deductScope(items []LineItem, deduction LineItem) []LineItem {
	for i, item := range items {
		if !sameScopeItem(item, deduction) {
			continue
		}
		items[i].QuantityMilli += deduction.QuantityMilli
		if items[i].QuantityMilli <= 0 {
			return append(items[:i], items[i+1:]...)
		}
		return items
	}
	return items
}

func sameScopeItem(a, b LineItem) bool {
	return a.Trade == b.Trade && a.Name == b.Name && a.Unit == b.Unit && a.BrandModel == b.BrandModel
}
