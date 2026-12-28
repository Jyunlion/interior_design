package domain

type OpenDesignWork struct {
	Scheduled bool
	LeftOn    []string
	Reached   DesignStepKind
}

func (work OpenDesignWork) ReadyOn(calendar WorkCalendar, today string) (string, error) {
	if !work.Scheduled {
		return calendar.AddWorkingDays(today, usualDesignDaysAfter(work.Reached))
	}
	if len(work.LeftOn) == 0 {
		return today, nil
	}
	first, last := work.LeftOn[0], work.LeftOn[len(work.LeftOn)-1]
	if first >= today {
		return last, nil
	}
	return calendar.ShiftLike(last, first, today)
}

func usualDesignDaysAfter(reached DesignStepKind) int {
	if reached == DesignStepCustom {
		return defaultDaysOf(DesignStepQuote)
	}
	return defaultDaysOf(DesignStepQuote) - defaultDaysOf(reached)
}

func OrderPassed(latestOrderOn, today string) bool {
	return latestOrderOn != "" && latestOrderOn < today
}

func LatestOrderDayOfDecision(decideBy string) string {
	if decideBy == "" {
		return ""
	}
	return dayAfter(decideBy, OrderSoonDays)
}
