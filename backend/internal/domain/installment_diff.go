package domain

type QuoteInstallment struct {
	ID              int64              `json:"id"`
	Name            string             `json:"name"`
	Amount          int64              `json:"amount"`
	ChangeOrders    int64              `json:"changeOrders,omitempty"`
	RetentionMonths int                `json:"retentionMonths"`
	After           BillingTriggerKind `json:"after,omitempty"`
	Trade           string             `json:"trade,omitempty"`
	Billed          bool               `json:"billed,omitempty"`
}

type QuoteDiffInstallment struct {
	Number  int    `json:"number"`
	Name    string `json:"name"`
	Amount  int64  `json:"amount"`
	Percent int64  `json:"percent"`

	RetentionMonths int                `json:"retentionMonths,omitempty"`
	After           BillingTriggerKind `json:"after,omitempty"`
	Trade           string             `json:"trade,omitempty"`
}

type QuoteInstallmentChange struct {
	Before QuoteDiffInstallment `json:"before"`
	After  QuoteDiffInstallment `json:"after"`
	Moved  bool                 `json:"moved,omitempty"`
}

type QuoteInstallmentDiff struct {
	Added    []QuoteDiffInstallment   `json:"added"`
	Removed  []QuoteDiffInstallment   `json:"removed"`
	Changed  []QuoteInstallmentChange `json:"changed"`
	Rescaled int                      `json:"rescaled,omitempty"`
}

func (diff QuoteInstallmentDiff) isEmpty() bool {
	return len(diff.Added)+len(diff.Removed)+len(diff.Changed)+diff.Rescaled == 0
}

func DiffInstallments(previous, current []QuoteInstallment) *QuoteInstallmentDiff {
	diff := QuoteInstallmentDiff{Added: []QuoteDiffInstallment{}, Removed: []QuoteDiffInstallment{}, Changed: []QuoteInstallmentChange{}}
	before, after := shownInstallments(previous), shownInstallments(current)
	matches := matchInstallments(previous, current)
	follows := rescaledWithTotal(previous, current, matches)
	matched := make([]bool, len(previous))
	for i, installment := range current {
		from := matches[i]
		if from < 0 {
			diff.Added = append(diff.Added, after[i])
			continue
		}
		matched[from] = true
		change := QuoteInstallmentChange{Before: before[from], After: after[i], Moved: orderChanged(matches, i)}
		if previous[from].Billed || installment.Billed {
			change.After.RetentionMonths, change.After.After, change.After.Trade = change.Before.RetentionMonths, change.Before.After, change.Before.Trade
		}
		sameAmount := previous[from].Amount == installment.Amount
		reshared := change.Before.Percent != change.After.Percent && !installment.Billed
		if !sameAmount {
			reshared = !follows(from, i)
		}
		switch {
		case change.Moved || reshared || change.Before.Name != change.After.Name || timingChanged(change):
			diff.Changed = append(diff.Changed, change)
		case !sameAmount:
			diff.Rescaled++
		}
	}
	for i, installment := range before {
		if !matched[i] {
			diff.Removed = append(diff.Removed, installment)
		}
	}
	if diff.isEmpty() {
		return nil
	}
	return &diff
}

func shownInstallments(installments []QuoteInstallment) []QuoteDiffInstallment {
	var agreed int64
	for _, installment := range installments {
		agreed += installment.Amount - installment.ChangeOrders
	}
	shown := make([]QuoteDiffInstallment, len(installments))
	for i, installment := range installments {
		shown[i] = QuoteDiffInstallment{Number: i + 1, Name: installment.Name, Amount: installment.Amount,
			RetentionMonths: installment.RetentionMonths, After: installment.After, Trade: installment.Trade}
		if agreed > 0 {
			shown[i].Percent = roundDiv((installment.Amount-installment.ChangeOrders)*100, agreed)
		}
	}
	return shown
}

func timingChanged(change QuoteInstallmentChange) bool {
	before, after := change.Before, change.After
	return before.RetentionMonths != after.RetentionMonths || before.After != after.After || before.Trade != after.Trade
}

func matchInstallments(previous, current []QuoteInstallment) []int {
	matches := make([]int, len(current))
	for i := range matches {
		matches[i] = -1
	}
	used := make([]bool, len(previous))
	for _, same := range []func(a, b QuoteInstallment) bool{
		func(a, b QuoteInstallment) bool { return a.ID != 0 && a.ID == b.ID },
		func(a, b QuoteInstallment) bool { return a.Name == b.Name },
	} {
		for i, installment := range current {
			for j, candidate := range previous {
				if matches[i] < 0 && !used[j] && same(candidate, installment) {
					matches[i], used[j] = j, true
				}
			}
		}
	}
	matchRenamedInPlace(matches, used)
	return matches
}

func matchRenamedInPlace(matches []int, used []bool) {
	for start := 0; start < len(matches); start++ {
		if matches[start] >= 0 {
			continue
		}
		end := start
		for end < len(matches) && matches[end] < 0 {
			end++
		}
		first, next := 0, len(used)
		if start > 0 {
			first = matches[start-1] + 1
		}
		if end < len(matches) {
			next = matches[end]
		}
		if next-first == end-start && !anyUsed(used[first:next]) {
			for i := start; i < end; i++ {
				matches[i] = first + i - start
				used[matches[i]] = true
			}
		}
		start = end
	}
}

func anyUsed(used []bool) bool {
	for _, taken := range used {
		if taken {
			return true
		}
	}
	return false
}

func orderChanged(matches []int, position int) bool {
	var earlierNow, earlierBefore int
	for i, from := range matches {
		if from < 0 {
			continue
		}
		if i < position {
			earlierNow++
		}
		if from < matches[position] {
			earlierBefore++
		}
	}
	return earlierNow != earlierBefore
}

func rescaledWithTotal(previous, current []QuoteInstallment, matches []int) func(from, to int) bool {
	var openBefore, openAfter int64
	for _, installment := range previous {
		openBefore += installment.Amount
	}
	for i, installment := range current {
		openAfter += installment.Amount
		if from := matches[i]; from >= 0 && installment.Billed {
			openBefore -= previous[from].Amount
			openAfter -= installment.Amount
		}
	}
	rounding := int64(max(len(previous), len(current)))
	return func(from, to int) bool {
		if openBefore <= 0 || openBefore == openAfter || current[to].Billed {
			return false
		}
		expected := roundDiv(previous[from].Amount*openAfter, openBefore)
		return max(expected-current[to].Amount, current[to].Amount-expected) <= rounding
	}
}
