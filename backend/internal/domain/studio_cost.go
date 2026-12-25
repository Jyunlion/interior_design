package domain

import (
	"slices"
	"time"
)

const (
	StudioCostOnce   = 0
	monthLayout      = "2006-01"
	longestMonthDays = 31
)

var studioCostIntervals = []int{StudioCostOnce, 1, 2, 3, 12}

type StudioCostTerms struct {
	Name        string `json:"name"`
	Amount      int64  `json:"amount"`
	Day         int    `json:"day"`
	EveryMonths int    `json:"everyMonths"`
	FromMonth   string `json:"fromMonth"`
	LastMonth   string `json:"lastMonth"`
}

type StudioCostDue struct {
	Month       string `json:"month"`
	On          string `json:"on"`
	Name        string `json:"name"`
	Amount      int64  `json:"amount"`
	UsualAmount int64  `json:"usualAmount"`
}

type StudioCostPlan struct {
	Versions   []StudioCostTerms
	StoppedOn  string
	MonthsPaid map[string]int64
}

func StudioCostIntervalAllowed(everyMonths int) bool {
	return slices.Contains(studioCostIntervals, everyMonths)
}

func StudioCostDayAllowed(day int) bool {
	return day >= 1 && day <= longestMonthDays
}

func MonthOfDay(day time.Time) string {
	return day.Format(monthLayout)
}

func (t StudioCostTerms) dueIn(month time.Time) (time.Time, bool) {
	from, err := time.Parse(monthLayout, t.FromMonth)
	if err != nil || month.Before(from) || (t.LastMonth != "" && MonthOfDay(month) > t.LastMonth) {
		return time.Time{}, false
	}
	since := (month.Year()-from.Year())*12 + int(month.Month()-from.Month())
	if t.EveryMonths == StudioCostOnce && since != 0 || t.EveryMonths != StudioCostOnce && since%t.EveryMonths != 0 {
		return time.Time{}, false
	}
	lastDay := month.AddDate(0, 1, -1).Day()
	return month.AddDate(0, 0, min(t.Day, lastDay)-1), true
}

func (p StudioCostPlan) dueIn(month time.Time) (StudioCostDue, bool) {
	name := MonthOfDay(month)
	for _, terms := range slices.Backward(p.Versions) {
		if terms.FromMonth > name {
			continue
		}
		day, due := terms.dueIn(month)
		on := day.Format(time.DateOnly)
		if !due || (p.StoppedOn != "" && on > p.StoppedOn) {
			return StudioCostDue{}, false
		}
		amount, changed := p.MonthsPaid[name]
		if !changed {
			amount = terms.Amount
		}
		return StudioCostDue{Month: name, On: on, Name: terms.Name, Amount: amount, UsualAmount: terms.Amount}, true
	}
	return StudioCostDue{}, false
}

func (p StudioCostPlan) DueBetween(from, to time.Time) []StudioCostDue {
	due := []StudioCostDue{}
	if len(p.Versions) == 0 {
		return due
	}
	first, err := time.Parse(monthLayout, p.Versions[0].FromMonth)
	if err != nil {
		return due
	}
	month := time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC)
	if month.Before(first) {
		month = first
	}
	start, end := from.Format(time.DateOnly), to.Format(time.DateOnly)
	for ; month.Format(time.DateOnly) <= end; month = month.AddDate(0, 1, 0) {
		if found, ok := p.dueIn(month); ok && found.On >= start && found.On <= end {
			due = append(due, found)
		}
	}
	return due
}

func (p StudioCostPlan) DueInMonth(month string) (StudioCostDue, bool) {
	start, err := time.Parse(monthLayout, month)
	if err != nil {
		return StudioCostDue{}, false
	}
	return p.dueIn(start)
}
