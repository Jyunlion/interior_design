package domain

import "slices"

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
	index := slices.IndexFunc(items, func(item LineItem) bool { return sameScopeItem(item, deduction) && item.Space == deduction.Space })
	if index < 0 {
		index = slices.IndexFunc(items, func(item LineItem) bool { return sameScopeItem(item, deduction) })
	}
	if index < 0 {
		return items
	}
	items[index].QuantityMilli += deduction.QuantityMilli
	if items[index].QuantityMilli <= 0 {
		return slices.Delete(items, index, index+1)
	}
	return items
}

func sameScopeItem(a, b LineItem) bool {
	return a.Trade == b.Trade && a.Name == b.Name && a.Unit == b.Unit && a.BrandModel == b.BrandModel
}

func CombinedScope(quoteItems []LineItem, changeOrders [][]LineItem) []LineItem {
	scope := combineSameItems(quoteItems)
	for _, changes := range changeOrders {
		for _, change := range changes {
			scope = combineSameItems(FinalScope(scope, [][]LineItem{{change}}))
		}
	}
	return scope
}

func combineSameItems(items []LineItem) []LineItem {
	combined := make([]LineItem, 0, len(items))
	for _, item := range items {
		index := slices.IndexFunc(combined, func(other LineItem) bool { return sameScopeItem(other, item) })
		if index < 0 {
			combined = append(combined, item)
			continue
		}
		combined[index].QuantityMilli += item.QuantityMilli
		if combined[index].Space != item.Space {
			combined[index].Space = ""
		}
	}
	return combined
}
