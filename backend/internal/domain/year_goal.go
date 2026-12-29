package domain

import (
	"cmp"
	"slices"
	"time"
)

type YearCaseUnsure string

const (
	YearCaseCounted      YearCaseUnsure = ""
	YearCaseFewExpenses  YearCaseUnsure = "few_expenses"
	YearCaseNoCosts      YearCaseUnsure = "no_costs"
	YearCaseNoFinish     YearCaseUnsure = "no_finish"
	YearCaseNoAcceptance YearCaseUnsure = "no_acceptance"
	YearCaseNoQuote      YearCaseUnsure = "no_quote"
)

type YearCaseInput struct {
	ID         int64
	Name       string
	AcceptedOn string
	Archived   bool
	Finished   bool
	FinishOn   string
	Recent     bool
	HasQuote   bool
	DesignFees int64
	Money      CaseProfitInput
}

type YearCase struct {
	CaseID    int64          `json:"caseId"`
	CaseName  string         `json:"caseName"`
	Completed bool           `json:"completed"`
	On        string         `json:"on"`
	Profit    int64          `json:"profit"`
	AtMost    bool           `json:"atMost"`
	Unsure    YearCaseUnsure `json:"unsure,omitempty"`

	CostsIncomplete bool `json:"costsIncomplete"`

	dependable bool
}

type UsualCase struct {
	Profit   int64 `json:"profit"`
	Cases    int   `json:"cases"`
	Finished bool  `json:"finished"`
}

type UsualCaseSource struct {
	CaseID     int64  `json:"caseId"`
	CaseName   string `json:"caseName"`
	AcceptedOn string `json:"acceptedOn"`
	Completed  bool   `json:"completed"`
	Earned     int64  `json:"earned"`
	DesignFees int64  `json:"designFees"`
	AtMost     bool   `json:"atMost"`

	CostsIncomplete bool `json:"costsIncomplete"`
}

type YearCases struct {
	Done     []YearCase `json:"done"`
	InHand   []YearCase `json:"inHand"`
	NextYear []YearCase `json:"nextYear"`
	Unsure   []YearCase `json:"unsure"`
	Usual    UsualCase  `json:"usual"`

	UsualFrom []UsualCaseSource `json:"usualFrom"`
}

func YearCasesOf(cases []YearCaseInput, today string) YearCases {
	year := YearCases{Done: []YearCase{}, InHand: []YearCase{}, NextYear: []YearCase{}, Unsure: []YearCase{}}
	finished, open := []UsualCaseSource{}, []UsualCaseSource{}
	thisYear := today[:4]
	for _, input := range cases {
		found := input.read(today)
		sized := found.Unsure == YearCaseCounted || found.Unsure == YearCaseNoFinish
		if sized && input.Recent && found.dependable {
			finished = append(finished, input.usualSource(found))
		}
		if sized && !found.Completed && !found.AtMost {
			open = append(open, input.usualSource(found))
		}
		switch {
		case input.AcceptedOn != "" && input.AcceptedOn[:4] != thisYear, !input.HasQuote && !input.missesQuote():
		case found.Unsure != YearCaseCounted:
			year.Unsure = append(year.Unsure, found)
		case found.Completed:
			year.Done = append(year.Done, found)
		case found.On[:4] > thisYear:
			year.NextYear = append(year.NextYear, found)
		default:
			year.InHand = append(year.InHand, found)
		}
	}
	for _, listed := range [][]YearCase{year.Done, year.InHand, year.NextYear, year.Unsure} {
		slices.SortStableFunc(listed, func(a, b YearCase) int {
			return cmp.Or(cmp.Compare(a.On, b.On), cmp.Compare(a.CaseID, b.CaseID))
		})
	}
	year.Usual, year.UsualFrom = usualCaseOf(finished, open)
	return year
}

func (input YearCaseInput) missesQuote() bool {
	return input.AcceptedOn != "" && input.DesignFees == 0
}

func (input YearCaseInput) read(today string) YearCase {
	found := YearCase{CaseID: input.ID, CaseName: input.Name, Completed: input.AcceptedOn != "" || input.Archived}
	if !input.HasQuote {
		found.On, found.Unsure = input.AcceptedOn, YearCaseNoQuote
		return found
	}
	profit := CaseProfitOf(input.Money)
	if found.Completed {
		lookback := CaseLookbackOf(input.Money)
		found.On, found.Profit, found.CostsIncomplete = input.AcceptedOn, profit.Revenue-profit.FinishedCost, profit.CostsIncomplete()
		found.dependable = lookback.recordedEnough(profit)
		switch {
		case input.AcceptedOn == "":
			found.Unsure = YearCaseNoAcceptance
		case !found.dependable && !lookback.filledEnough(profit):
			found.Unsure = YearCaseFewExpenses
		}
		return found
	}
	found.Profit = profit.Profit
	found.On, found.AtMost = max(input.FinishOn, today), profit.AtMost
	if input.Finished {
		found.On = today
	}
	switch {
	case profit.Cost <= 0:
		found.Unsure = YearCaseNoCosts
	case !input.Finished && input.FinishOn == "":
		found.On, found.Unsure = "", YearCaseNoFinish
	}
	return found
}

func (l CaseLookback) recordedEnough(profit CaseProfit) bool {
	switch l.Reading {
	case LookbackReadable:
		return true
	case LookbackNothingCost:
		return profit.Cost*100 >= profit.Revenue*leastRecordedPercent
	case LookbackNothingYet, LookbackTooFew:
	}
	return false
}

func (l CaseLookback) filledEnough(profit CaseProfit) bool {
	if l.QuotedCost <= 0 {
		return profit.FinishedCost > 0 && profit.FinishedCost*100 >= profit.Revenue*leastRecordedPercent
	}
	return l.MissingCost == 0 && profit.FinishedCost*100 >= l.QuotedCost*spentEnoughPercent
}

func (input YearCaseInput) usualSource(found YearCase) UsualCaseSource {
	return UsualCaseSource{
		CaseID: input.ID, CaseName: input.Name, AcceptedOn: input.AcceptedOn, Completed: found.Completed,
		Earned: found.Profit + input.DesignFees, DesignFees: input.DesignFees, AtMost: found.AtMost, CostsIncomplete: found.CostsIncomplete,
	}
}

func usualCaseOf(finished, open []UsualCaseSource) (UsualCase, []UsualCaseSource) {
	from, usual := finished, UsualCase{Finished: true}
	if len(finished) < habitCasesNeeded {
		from, usual.Finished = append(finished, open...), false
	}
	if len(from) < habitCasesNeeded {
		return UsualCase{}, []UsualCaseSource{}
	}
	slices.SortStableFunc(from, func(a, b UsualCaseSource) int { return cmp.Compare(b.Earned, a.Earned) })
	earned := make([]int64, 0, len(from))
	for _, source := range from {
		earned = append(earned, source.Earned)
	}
	usual.Cases, usual.Profit = len(from), middleOf(earned)
	return usual, from
}

func FinishOfNewCase(today time.Time, weeks int) time.Time {
	return today.AddDate(0, 0, weeks*7-1)
}
