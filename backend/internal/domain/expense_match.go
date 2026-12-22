package domain

import (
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

func (c ExpenseCandidate) optionGap(date string) (int, bool) {
	if !c.Paid {
		return c.payableGap(date)
	}
	gap, ok := c.recordedGap(date)
	return gap, ok && gap <= ExpensePossibleWindowDays
}

type payeeMentions struct {
	named [][]bool
	any   []bool
}

func findPayeeMentions(withdrawals []BankWithdrawal, candidates []ExpenseCandidate) payeeMentions {
	mentions := payeeMentions{named: make([][]bool, len(withdrawals)), any: make([]bool, len(withdrawals))}
	for i, w := range withdrawals {
		mentions.named[i] = make([]bool, len(candidates))
		memo := strings.ToLower(w.Memo)
		for j, c := range candidates {
			if c.Amount != w.Amount {
				continue
			}
			if _, ok := c.optionGap(w.Date); ok && mentionsPerson(memo, c.Payee) {
				mentions.named[i][j], mentions.any[i] = true, true
			}
		}
	}
	return mentions
}

func MatchWithdrawals(withdrawals []BankWithdrawal, candidates []ExpenseCandidate) []WithdrawalMatch {
	matches := make([]WithdrawalMatch, len(withdrawals))
	used := make([]bool, len(candidates))
	mentions := findPayeeMentions(withdrawals, candidates)
	type pair struct{ line, candidate, gap int }
	pairs := []pair{}
	for i, w := range withdrawals {
		for j, c := range candidates {
			if !c.Paid || c.Amount != w.Amount || (mentions.any[i] && !mentions.named[i][j]) {
				continue
			}
			if gap, ok := c.recordedGap(w.Date); ok && gap <= ExpenseRecordedWindowDays {
				pairs = append(pairs, pair{i, j, gap})
			}
		}
	}
	sort.SliceStable(pairs, func(a, b int) bool {
		if namedA, namedB := mentions.any[pairs[a].line], mentions.any[pairs[b].line]; namedA != namedB {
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
		if matches[i].Recorded != nil {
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
		named := mentions.named[i]
		sort.SliceStable(possible, func(a, b int) bool {
			if namedA, namedB := named[possible[a].Candidate], named[possible[b].Candidate]; namedA != namedB {
				return namedA
			}
			return possible[a].DayGap < possible[b].DayGap
		})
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
