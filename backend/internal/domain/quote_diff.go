package domain

type QuoteDiffItem struct {
	Trade         string `json:"trade"`
	Space         string `json:"space,omitempty"`
	Name          string `json:"name"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
	UnitPrice     int64  `json:"unitPrice"`
	Amount        int64  `json:"amount"`

	BrandModel string `json:"brandModel,omitempty"`
	Note       string `json:"note,omitempty"`
	ListDetail string `json:"listDetail,omitempty"`

	Later bool `json:"later,omitempty"`
}

type QuoteDiffChange struct {
	Before QuoteDiffItem `json:"before"`
	After  QuoteDiffItem `json:"after"`
}

type QuoteVersionDiff struct {
	PreviousVersion int64             `json:"previousVersion"`
	Added           []QuoteDiffItem   `json:"added"`
	Removed         []QuoteDiffItem   `json:"removed"`
	Changed         []QuoteDiffChange `json:"changed"`
	DiscountBefore  int64             `json:"discountBefore"`
	DiscountAfter   int64             `json:"discountAfter"`
	CreditBefore    int64             `json:"designCreditBefore,omitempty"`
	CreditAfter     int64             `json:"designCreditAfter,omitempty"`
	TaxBefore       int64             `json:"taxBefore"`
	TaxAfter        int64             `json:"taxAfter"`
	TotalBefore     int64             `json:"totalBefore"`
	TotalAfter      int64             `json:"totalAfter"`
	TotalDelta      int64             `json:"totalDelta"`
	TermsChanged    bool              `json:"termsChanged,omitempty"`
	Terms           *TextLinesDiff    `json:"terms,omitempty"`
	Exclusions      *TextLinesDiff    `json:"exclusions,omitempty"`

	Installments *QuoteInstallmentDiff `json:"installments,omitempty"`

	BySpace bool `json:"bySpace,omitempty"`
}

type QuoteSide struct {
	Version      int64
	Items        []LineItem
	Discount     int64
	DesignCredit int64
	TaxRate      int
	Terms        string
	Exclusions   []string
	LeftOut      []LeftOutItem
}

func DiffQuotes(previous, current QuoteSide) QuoteVersionDiff {
	before := QuoteAmountsOf(previous.Items, previous.Discount, previous.DesignCredit, previous.TaxRate)
	after := QuoteAmountsOf(current.Items, current.Discount, current.DesignCredit, current.TaxRate)
	diff := QuoteVersionDiff{
		PreviousVersion: previous.Version,
		Added:           []QuoteDiffItem{},
		Removed:         []QuoteDiffItem{},
		Changed:         []QuoteDiffChange{},
		DiscountBefore:  previous.Discount,
		DiscountAfter:   current.Discount,
		CreditBefore:    before.DesignCredit,
		CreditAfter:     after.DesignCredit,
		TaxBefore:       before.Tax,
		TaxAfter:        after.Tax,
		TotalBefore:     before.Total,
		TotalAfter:      after.Total,
		TermsChanged:    previous.Terms != current.Terms,
	}
	diff.Terms, diff.Exclusions = diffWording(previous, current)
	diff.TotalDelta = diff.TotalAfter - diff.TotalBefore
	matches := matchQuoteItems(previous.Items, current.Items)
	for i, item := range current.Items {
		before, found := matches[i]
		if !found {
			diff.Added = append(diff.Added, diffItem(item))
			continue
		}
		if change, differs := itemChange(previous.Items[before], item); differs {
			diff.Changed = append(diff.Changed, change)
		}
	}
	matched := make(map[int]bool, len(matches))
	for _, before := range matches {
		matched[before] = true
	}
	postponed := postponedBy(current.LeftOut)
	for i, item := range previous.Items {
		if !matched[i] {
			removed := diffItem(item)
			removed.Later = postponed(item)
			diff.Removed = append(diff.Removed, removed)
		}
	}
	return diff
}

func matchQuoteItems(previous, current []LineItem) map[int]int {
	matches := map[int]int{}
	used := make([]bool, len(previous))
	sameKey := func(a, b LineItem) bool { return a.Trade == b.Trade && a.Name == b.Name && a.Unit == b.Unit }
	sameName := func(a, b LineItem) bool { return a.Name == b.Name }
	inSameSpace := func(same func(a, b LineItem) bool) func(a, b LineItem) bool {
		return func(a, b LineItem) bool { return a.Space == b.Space && same(a, b) }
	}
	for _, same := range []func(a, b LineItem) bool{inSameSpace(sameKey), sameKey, inSameSpace(sameName), sameName} {
		for i, item := range current {
			if _, done := matches[i]; done {
				continue
			}
			for j, candidate := range previous {
				if !used[j] && same(candidate, item) {
					matches[i] = j
					used[j] = true
					break
				}
			}
		}
	}
	return matches
}

func itemChange(before, after LineItem) (QuoteDiffChange, bool) {
	change := QuoteDiffChange{Before: diffItem(before), After: diffItem(after)}
	differs := change.Before.QuantityMilli != change.After.QuantityMilli ||
		change.Before.UnitPrice != change.After.UnitPrice ||
		change.Before.Amount != change.After.Amount ||
		change.Before.Trade != change.After.Trade ||
		change.Before.Unit != change.After.Unit
	if before.BrandModel != after.BrandModel {
		change.Before.BrandModel, change.After.BrandModel, differs = before.BrandModel, after.BrandModel, true
	}
	if before.Note != after.Note {
		change.Before.Note, change.After.Note, differs = before.Note, after.Note, true
	}
	if before.ListDetail != after.ListDetail {
		change.Before.ListDetail, change.After.ListDetail, differs = before.ListDetail, after.ListDetail, true
	}
	if !differs && before.Space != after.Space {
		change.Before.Space, change.After.Space = before.Space, after.Space
		return change, true
	}
	return change, differs
}

func diffItem(item LineItem) QuoteDiffItem {
	return QuoteDiffItem{Trade: item.Trade, Name: item.Name, Unit: item.Unit, QuantityMilli: item.QuantityMilli, UnitPrice: item.UnitPrice, Amount: item.Amount()}
}
