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

type defaultDesignStep struct {
	kind        DesignStepKind
	name        string
	workingDays int
}

const shortestDesignDays = 4

var defaultDesignSteps = []defaultDesignStep{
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

func DesignEndAfter(startOn string, days int) string {
	start, err := time.Parse(time.DateOnly, startOn)
	if err != nil || days <= 0 {
		return ""
	}
	return start.AddDate(0, 0, days).Format(time.DateOnly)
}

func defaultDaysOf(kind DesignStepKind) int {
	return defaultDesignSteps[slices.IndexFunc(defaultDesignSteps, func(step defaultDesignStep) bool { return step.kind == kind })].workingDays
}

func (c WorkCalendar) designDaysUntil(startOn, endOn string) int {
	if endOn == "" {
		return defaultDaysOf(DesignStepDrawings)
	}
	days := c.WorkingDaysBetween(startOn, endOn)
	if c.allOff() {
		days = len(datesBetween(startOn, endOn))
	}
	return max(days-1, shortestDesignDays)
}

func workingDaysWithin(designDays int, step defaultDesignStep) int {
	usual := defaultDaysOf(DesignStepDrawings)
	if step.workingDays > usual {
		return designDays + step.workingDays - usual
	}
	return (step.workingDays*designDays*2 + usual) / (usual * 2)
}

func DefaultDesignSteps(calendar WorkCalendar, startOn, designEndOn string) ([]PlannedDesignStep, error) {
	start, err := time.Parse(time.DateOnly, startOn)
	if err != nil {
		return nil, err
	}
	designDays := calendar.designDaysUntil(startOn, designEndOn)
	dayBefore := start.AddDate(0, 0, -1).Format(time.DateOnly)
	steps := make([]PlannedDesignStep, 0, len(defaultDesignSteps))
	for _, step := range defaultDesignSteps {
		dueOn, err := calendar.AddWorkingDays(dayBefore, workingDaysWithin(designDays, step)+1)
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
