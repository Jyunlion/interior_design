package domain

import (
	"sort"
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
	Amount        int64
	Paid          bool
	SpentOn       string
	PaidOn        string
	ExpectedPayOn string
}

type ExpenseOption struct {
	Candidate int
	DayGap    int
}

type WithdrawalMatch struct {
	Status   ExpenseMatchStatus
	Recorded *ExpenseOption
	Possible []ExpenseOption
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

func MatchWithdrawals(withdrawals []BankWithdrawal, candidates []ExpenseCandidate) []WithdrawalMatch {
	matches := make([]WithdrawalMatch, len(withdrawals))
	used := make([]bool, len(candidates))
	type pair struct{ line, candidate, gap int }
	pairs := []pair{}
	for i, w := range withdrawals {
		for j, c := range candidates {
			if !c.Paid || c.Amount != w.Amount {
				continue
			}
			if gap, ok := c.recordedGap(w.Date); ok && gap <= ExpenseRecordedWindowDays {
				pairs = append(pairs, pair{i, j, gap})
			}
		}
	}
	sort.SliceStable(pairs, func(a, b int) bool { return pairs[a].gap < pairs[b].gap })
	for _, p := range pairs {
		if matches[p.line].Recorded != nil || used[p.candidate] {
			continue
		}
		used[p.candidate] = true
		matches[p.line] = WithdrawalMatch{Status: ExpenseRecorded, Recorded: &ExpenseOption{Candidate: p.candidate, DayGap: p.gap}, Possible: []ExpenseOption{}}
	}
	for i, w := range withdrawals {
		if matches[i].Recorded != nil {
			continue
		}
		possible := []ExpenseOption{}
		for j, c := range candidates {
			if used[j] || c.Amount != w.Amount {
				continue
			}
			gap, ok := c.payableGap(w.Date)
			if c.Paid {
				gap, ok = c.recordedGap(w.Date)
				ok = ok && gap <= ExpensePossibleWindowDays
			}
			if ok {
				possible = append(possible, ExpenseOption{Candidate: j, DayGap: gap})
			}
		}
		sort.SliceStable(possible, func(a, b int) bool { return possible[a].DayGap < possible[b].DayGap })
		matches[i] = WithdrawalMatch{Status: ExpenseMissing, Possible: possible}
		if len(possible) > 0 {
			matches[i].Status = ExpensePossible
		}
	}
	return matches
}

func addDays(date string, days int) string {
	parsed, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return date
	}
	return parsed.AddDate(0, 0, days).Format(time.DateOnly)
}
