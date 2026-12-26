package domain

import (
	"slices"
	"sort"
	"strings"
	"time"
)

type ExpenseMatchStatus string

const (
	ExpenseRecorded ExpenseMatchStatus = "recorded"
	ExpensePossible ExpenseMatchStatus = "possible"
	ExpenseMissing  ExpenseMatchStatus = "none"

	ExpenseRecordedWindowDays = 3
	ExpensePossibleWindowDays = 7
)

type ExpenseCandidate struct {
	Payee         string
	Amount        int64
	Paid          bool
	SpentOn       string
	PaidOn        string
	ExpectedPayOn string
	Identity      PayeeIdentity
	StudioCost    bool
}

type ExpenseOption struct {
	Candidate int
	DayGap    int
}

type WithdrawalMatch struct {
	Status    ExpenseMatchStatus
	Recorded  *ExpenseOption
	Together  []ExpenseOption
	Contested bool
	Possible  []ExpenseOption
}

func (c ExpenseCandidate) recordedGap(date string) (int, bool) {
	best, found := 0, false
	for _, on := range []string{c.SpentOn, c.PaidOn} {
		if gap, ok := DayGap(date, on); ok && (!found || gap < best) {
			best, found = gap, true
		}
	}
	return best, found
}

func (c ExpenseCandidate) payableGap(date string) (int, bool) {
	if c.SpentOn == "" || c.SpentOn > addDays(date, ExpenseRecordedWindowDays) {
		return 0, false
	}
	due := c.ExpectedPayOn
	if due == "" {
		due = c.SpentOn
	}
	return DayGap(date, due)
}

func (c ExpenseCandidate) optionGap(date string) (int, bool) {
	if !c.Paid {
		return c.payableGap(date)
	}
	gap, ok := c.recordedGap(date)
	return gap, ok && (gap <= ExpensePossibleWindowDays || c.sameMonthAsStudioCost(date))
}

func (c ExpenseCandidate) sameMonthAsStudioCost(date string) bool {
	return c.StudioCost && len(date) >= len(monthLayout) && strings.HasPrefix(c.SpentOn, date[:len(monthLayout)])
}

func (c ExpenseCandidate) ownNames() []string {
	if len(c.Identity.Aliases) == 0 && len(c.Identity.SharedNames) == 0 {
		return []string{c.Payee}
	}
	return c.Identity.Aliases
}

func (c ExpenseCandidate) couldBe(w BankWithdrawal) bool {
	if c.Amount != w.Amount {
		return false
	}
	_, ok := c.optionGap(w.Date)
	return ok
}

type payeeMentions struct {
	named     []bool
	any       bool
	contested bool
}

func findPayeeMentions(w BankWithdrawal, candidates []ExpenseCandidate) payeeMentions {
	memo := strings.ToLower(w.Memo)
	shared := make([]bool, len(candidates))
	sharedNames := []string{}
	for j, c := range candidates {
		if !c.couldBe(w) {
			continue
		}
		for _, name := range c.Identity.SharedNames {
			if mentionsPerson(memo, name) {
				shared[j] = true
				sharedNames = append(sharedNames, name)
			}
		}
	}
	named := make([]bool, len(candidates))
	crews := map[int64]bool{}
	anyNamed := false
	for j, c := range candidates {
		if !c.couldBe(w) || !mentionsOwnName(memo, c.ownNames(), sharedNames) {
			continue
		}
		named[j], anyNamed = true, true
		if c.Identity.CrewID != 0 {
			crews[c.Identity.CrewID] = true
		}
	}
	if !anyNamed {
		return payeeMentions{named: shared, any: len(sharedNames) > 0, contested: len(sharedNames) > 0}
	}
	return payeeMentions{named: named, any: true, contested: len(crews) > 1}
}

func mentionsOwnName(memo string, names, sharedNames []string) bool {
	return slices.ContainsFunc(names, func(name string) bool {
		if len(sharedNames) == 0 {
			return mentionsPerson(memo, name)
		}
		full := strings.ToLower(name)
		return containsName(memo, full) && !slices.ContainsFunc(sharedNames, func(shared string) bool {
			return strings.Contains(strings.ToLower(shared), full)
		})
	})
}

func MatchWithdrawals(withdrawals []BankWithdrawal, candidates []ExpenseCandidate) []WithdrawalMatch {
	matches := make([]WithdrawalMatch, len(withdrawals))
	used := make([]bool, len(candidates))
	mentions := make([]payeeMentions, len(withdrawals))
	for i, w := range withdrawals {
		mentions[i] = findPayeeMentions(w, candidates)
	}
	type pair struct{ line, candidate, gap int }
	pairs := []pair{}
	for i, w := range withdrawals {
		if mentions[i].contested {
			continue
		}
		for j, c := range candidates {
			if !c.Paid || c.Amount != w.Amount || (mentions[i].any && !mentions[i].named[j]) {
				continue
			}
			if gap, ok := c.recordedGap(w.Date); ok && (gap <= ExpenseRecordedWindowDays || (mentions[i].named[j] && c.sameMonthAsStudioCost(w.Date))) {
				pairs = append(pairs, pair{i, j, gap})
			}
		}
	}
	sort.SliceStable(pairs, func(a, b int) bool {
		if namedA, namedB := mentions[pairs[a].line].any, mentions[pairs[b].line].any; namedA != namedB {
			return namedA
		}
		return pairs[a].gap < pairs[b].gap
	})
	for _, p := range pairs {
		if matches[p.line].Recorded != nil || used[p.candidate] {
			continue
		}
		used[p.candidate] = true
		matches[p.line] = WithdrawalMatch{Status: ExpenseRecorded, Recorded: &ExpenseOption{Candidate: p.candidate, DayGap: p.gap}, Possible: []ExpenseOption{}}
	}
	for i, w := range withdrawals {
		if matches[i].Recorded != nil || mentions[i].contested {
			continue
		}
		if together := paidTogether(w, candidates, used); len(together) > 0 {
			for _, option := range together {
				used[option.Candidate] = true
			}
			matches[i] = WithdrawalMatch{Status: ExpenseRecorded, Together: together, Possible: []ExpenseOption{}}
		}
	}
	for i, w := range withdrawals {
		if matches[i].Status == ExpenseRecorded {
			continue
		}
		possible := []ExpenseOption{}
		for j, c := range candidates {
			if used[j] || c.Amount != w.Amount {
				continue
			}
			if gap, ok := c.optionGap(w.Date); ok {
				possible = append(possible, ExpenseOption{Candidate: j, DayGap: gap})
			}
		}
		named := mentions[i].named
		sort.SliceStable(possible, func(a, b int) bool {
			if namedA, namedB := named[possible[a].Candidate], named[possible[b].Candidate]; namedA != namedB {
				return namedA
			}
			return possible[a].DayGap < possible[b].DayGap
		})
		matches[i] = WithdrawalMatch{Status: ExpenseMissing, Possible: possible, Contested: mentions[i].contested}
		if len(possible) > 0 {
			matches[i].Status = ExpensePossible
		}
	}
	return matches
}

type paymentOfPerson struct {
	crewID int64
	payee  string
	paidOn string
}

func paidTogether(w BankWithdrawal, candidates []ExpenseCandidate, used []bool) []ExpenseOption {
	payments := map[paymentOfPerson][]ExpenseOption{}
	totals := map[paymentOfPerson]int64{}
	order := []paymentOfPerson{}
	for j, c := range candidates {
		gap, ok := DayGap(w.Date, c.PaidOn)
		if used[j] || !c.Paid || c.StudioCost || !ok || gap > ExpenseRecordedWindowDays {
			continue
		}
		payment := paymentOfPerson{crewID: c.Identity.CrewID, paidOn: c.PaidOn}
		if payment.crewID == 0 {
			payment.payee = payeeKey(c.Payee)
		}
		if payments[payment] == nil {
			order = append(order, payment)
		}
		payments[payment] = append(payments[payment], ExpenseOption{Candidate: j, DayGap: gap})
		totals[payment] += c.Amount
	}
	memo := strings.ToLower(w.Memo)
	var best []ExpenseOption
	bestNamed := false
	for _, payment := range order {
		options := payments[payment]
		if len(options) < 2 || totals[payment] != w.Amount {
			continue
		}
		named := mentionsOwnName(memo, candidates[options[0].Candidate].ownNames(), nil)
		if best == nil || (named && !bestNamed) || (named == bestNamed && options[0].DayGap < best[0].DayGap) {
			best, bestNamed = options, named
		}
	}
	return best
}

func addDays(date string, days int) string {
	parsed, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return date
	}
	return parsed.AddDate(0, 0, days).Format(time.DateOnly)
}
