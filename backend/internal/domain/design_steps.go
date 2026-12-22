package domain

import (
	"slices"
	"time"
)

type DesignStepKind string

const (
	DesignStepCustom   DesignStepKind = ""
	DesignStepMeasure  DesignStepKind = "measure"
	DesignStepLayout   DesignStepKind = "layout"
	DesignStepProposal DesignStepKind = "proposal"
	DesignStepRevision DesignStepKind = "revision"
	DesignStepDrawings DesignStepKind = "drawings"
	DesignStepQuote    DesignStepKind = "quote"
)

type PlannedDesignStep struct {
	Kind  DesignStepKind
	Name  string
	DueOn string
}

var defaultDesignSteps = []struct {
	kind        DesignStepKind
	name        string
	workingDays int
}{
	{DesignStepMeasure, "丈量", 0},
	{DesignStepLayout, "平面配置", 5},
	{DesignStepProposal, "提案與風格", 10},
	{DesignStepRevision, "依意見修圖", 15},
	{DesignStepDrawings, "施工圖", 22},
	{DesignStepQuote, "報價與簽約", 25},
}

func (kind DesignStepKind) Valid() bool {
	if kind == DesignStepCustom {
		return true
	}
	for _, step := range defaultDesignSteps {
		if step.kind == kind {
			return true
		}
	}
	return false
}

func DefaultDesignSteps(calendar WorkCalendar, startOn string) ([]PlannedDesignStep, error) {
	start, err := time.Parse(time.DateOnly, startOn)
	if err != nil {
		return nil, err
	}
	dayBefore := start.AddDate(0, 0, -1).Format(time.DateOnly)
	steps := make([]PlannedDesignStep, 0, len(defaultDesignSteps))
	for _, step := range defaultDesignSteps {
		dueOn, err := calendar.AddWorkingDays(dayBefore, step.workingDays+1)
		if err != nil {
			return nil, err
		}
		steps = append(steps, PlannedDesignStep{Kind: step.kind, Name: step.name, DueOn: dueOn})
	}
	return steps, nil
}

func (c WorkCalendar) ShiftLike(date, movedFrom, movedTo string) (string, error) {
	if movedTo >= movedFrom {
		days := c.countShiftDays(datesBetween(movedFrom, movedTo))
		return c.AddWorkingDays(date, days)
	}
	backwards := datesBetween(movedTo, movedFrom)
	slices.Reverse(backwards)
	return c.subtractWorkingDays(date, c.countShiftDays(backwards))
}

func (c WorkCalendar) countShiftDays(dates []string) int {
	count := 0
	for _, date := range dates[min(1, len(dates)):] {
		if c.allOff() || c.OffReason(date) == "" {
			count++
		}
	}
	return count
}

func (c WorkCalendar) subtractWorkingDays(from string, days int) (string, error) {
	day, err := time.Parse(time.DateOnly, from)
	if err != nil {
		return "", err
	}
	for counted, step := 0, 0; counted < days && step < maxWorkdaySearch; step++ {
		day = day.AddDate(0, 0, -1)
		if c.allOff() || c.OffReason(day.Format(time.DateOnly)) == "" {
			counted++
		}
	}
	return day.Format(time.DateOnly), nil
}
