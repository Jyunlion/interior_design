package domain

import (
	"slices"
	"testing"
)

func span(id int64, startsOn, endsOn string) VisitSpan {
	return VisitSpan{ID: id, StartsOn: startsOn, EndsOn: endsOn}
}

func shiftedDates(t *testing.T, calendar WorkCalendar, first VisitMove, later ...VisitSpan) []string {
	t.Helper()
	moves, err := calendar.ShiftLaterVisits(first, later)
	if err != nil {
		t.Fatal(err)
	}
	dates := []string{}
	for _, move := range moves {
		dates = append(dates, move.To.StartsOn+"~"+move.To.EndsOn)
	}
	return dates
}

func TestShiftLaterVisitsMoveByTheSiteWorkingDaysAndKeepTheirLength(t *testing.T) {
	t.Parallel()
	calendar := NewWorkCalendar([]int{0}, false, nil)
	first := VisitMove{From: span(1, "2026-12-21", "2026-12-22"), To: span(1, "2026-12-21", "2026-12-24")}
	got := shiftedDates(t, calendar, first,
		span(2, "2026-12-23", "2026-12-24"),
		span(3, "2026-12-26", "2026-12-26"),
		span(4, "2026-12-30", "2026-12-31"))
	want := []string{"2026-12-26~2026-12-28", "2026-12-29~2026-12-29", "2027-01-02~2027-01-04"}
	if !slices.Equal(got, want) {
		t.Fatalf("dates = %v, want %v", got, want)
	}
}

func TestShiftLaterVisitsStayBehindTheVisitTheyWaitedFor(t *testing.T) {
	t.Parallel()
	calendar := NewWorkCalendar([]int{0}, true, nil)
	first := VisitMove{From: span(1, "2026-12-10", "2026-12-11"), To: span(1, "2026-12-10", "2026-12-17")}
	sundays := VisitSpan{ID: 2, StartsOn: "2026-12-12", EndsOn: "2026-12-13", SundayWork: true}
	got := shiftedDates(t, calendar, first, sundays, span(3, "2026-12-14", "2026-12-14"))
	if want := []string{"2026-12-18~2026-12-19", "2026-12-21~2026-12-21"}; !slices.Equal(got, want) {
		t.Fatalf("dates = %v, want %v", got, want)
	}

	onSunday := VisitSpan{ID: 2, StartsOn: "2026-12-13", EndsOn: "2026-12-13", SundayWork: true}
	afterSaturday := VisitMove{From: span(1, "2026-12-11", "2026-12-12"), To: span(1, "2026-12-11", "2026-12-14")}
	if got := shiftedDates(t, calendar, afterSaturday, onSunday); !slices.Equal(got, []string{"2026-12-15~2026-12-15"}) {
		t.Fatalf("a crew that works Sundays starts on %v while the first one still works", got)
	}
}

func TestWorkdaysLaterCountsOnlyDaysTheSiteWorks(t *testing.T) {
	t.Parallel()
	calendar := NewWorkCalendar([]int{0}, false, nil)
	for name, tc := range map[string]struct {
		from, to string
		want     int
	}{
		"over a holiday and a Sunday": {"2026-12-24", "2026-12-28", 2},
		"onto a day off":              {"2026-12-24", "2026-12-25", 0},
		"earlier":                     {"2026-12-24", "2026-12-22", 0},
	} {
		if got := calendar.WorkdaysLater(tc.from, tc.to); got != tc.want {
			t.Errorf("%s: got %d, want %d", name, got, tc.want)
		}
	}
}
