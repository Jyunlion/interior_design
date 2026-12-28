package httpapi

import (
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const weekAheadDays = 7

type shareWeekDay struct {
	Date      string   `json:"date"`
	Trades    []string `json:"trades"`
	OffReason string   `json:"offReason,omitempty"`
	Noisy     bool     `json:"noisy,omitempty"`
}

func weekAhead(c store.Case, assignments []store.CrewAssignment, today time.Time) []shareWeekDay {
	days := []shareWeekDay{}
	from := today.Format(time.DateOnly)
	pending := slices.DeleteFunc(slices.Clone(assignments), func(assignment store.CrewAssignment) bool {
		return assignment.DoneAt != nil || assignment.EndsOn < from
	})
	if c.AcceptedAt != nil || len(pending) == 0 {
		return days
	}
	calendar := caseWorkCalendar(c)
	for offset := range weekAheadDays {
		date := today.AddDate(0, 0, offset).Format(time.DateOnly)
		day := shareWeekDay{Date: date, Trades: tradesComing(calendar, pending, date)}
		if len(day.Trades) == 0 {
			day.OffReason = calendar.OffReason(date)
		}
		days = append(days, day)
	}
	return days
}

func markNoisyDays(plan progressSchedule, c store.Case, notice store.NeighborNoticePlan) {
	if len(plan.WeekAhead) == 0 {
		return
	}
	noise := domain.NoisyTrades(caseWorkCalendar(c), store.NoticeVisits(plan.assignments), notice.Noise, plan.WeekAhead[0].Date)
	coming := domain.ComingNoisyDays(noise)
	for i := range plan.WeekAhead {
		plan.WeekAhead[i].Noisy = slices.Contains(coming, plan.WeekAhead[i].Date)
	}
}

func caseWorkCalendar(c store.Case) domain.WorkCalendar {
	if c.WorkCalendar != nil {
		return *c.WorkCalendar
	}
	return c.Calendar()
}

func tradesComing(calendar domain.WorkCalendar, assignments []store.CrewAssignment, date string) []string {
	trades := []string{}
	for _, assignment := range assignments {
		if date < assignment.StartsOn || date > assignment.EndsOn || slices.Contains(trades, assignment.Trade) {
			continue
		}
		if len(calendar.CrewOffDaysBetween(date, date, assignment.SundayWork)) == 0 {
			trades = append(trades, assignment.Trade)
		}
	}
	return trades
}
