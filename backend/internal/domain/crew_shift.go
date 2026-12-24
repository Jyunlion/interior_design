package domain

import "time"

type VisitSpan struct {
	ID         int64
	StartsOn   string
	EndsOn     string
	SundayWork bool
}

type VisitMove struct {
	From VisitSpan
	To   VisitSpan
}

func (m VisitMove) endedBefore(day string) bool {
	return m.From.EndsOn < day
}

func (m VisitMove) NowReaches(day string) bool {
	return m.endedBefore(day) && m.To.EndsOn >= day
}

func (c WorkCalendar) WorkdaysLater(from, to string) int {
	if to <= from {
		return 0
	}
	return c.countShiftDays(datesBetween(from, to))
}

func (c WorkCalendar) ShiftLaterVisits(first VisitMove, later []VisitSpan) ([]VisitMove, error) {
	days := c.WorkdaysLater(first.From.EndsOn, first.To.EndsOn)
	moves := []VisitMove{first}
	for _, visit := range later {
		moved, err := c.shiftVisit(visit, days, moves)
		if err != nil {
			return nil, err
		}
		moves = append(moves, VisitMove{From: visit, To: moved})
	}
	return moves[1:], nil
}

func (c WorkCalendar) shiftVisit(visit VisitSpan, days int, earlier []VisitMove) (VisitSpan, error) {
	calendar := c.ForCrew(visit.SundayWork)
	startsOn, err := c.AddWorkingDays(visit.StartsOn, days)
	if err != nil {
		return visit, err
	}
	for _, move := range earlier {
		if move.endedBefore(visit.StartsOn) && move.To.EndsOn >= startsOn {
			if startsOn, err = nextDay(move.To.EndsOn); err != nil {
				return visit, err
			}
		}
	}
	moved := visit
	if moved.StartsOn, err = calendar.NextWorkingDay(startsOn); err != nil {
		return visit, err
	}
	moved.EndsOn, err = calendar.endKeepingLength(visit, moved.StartsOn)
	return moved, err
}

func (c WorkCalendar) endKeepingLength(visit VisitSpan, startsOn string) (string, error) {
	if days := c.WorkingDaysBetween(visit.StartsOn, visit.EndsOn); days > 0 {
		return c.EndAfterWorkingDays(startsOn, days)
	}
	start, err := time.Parse(time.DateOnly, startsOn)
	if err != nil {
		return "", err
	}
	return start.AddDate(0, 0, max(0, len(datesBetween(visit.StartsOn, visit.EndsOn))-1)).Format(time.DateOnly), nil
}

func nextDay(day string) (string, error) {
	parsed, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return "", err
	}
	return parsed.AddDate(0, 0, 1).Format(time.DateOnly), nil
}
