package domain

import (
	"reflect"
	"testing"
)

func dueDates(steps []PlannedDesignStep) []string {
	dates := []string{}
	for _, step := range steps {
		dates = append(dates, step.DueOn)
	}
	return dates
}

func TestDefaultDesignStepsSkipDaysTheCaseCannotUse(t *testing.T) {
	t.Parallel()
	calendar := NewWorkCalendar([]int{0}, false, nil)
	steps, err := DefaultDesignSteps(calendar, "2026-12-20")
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"2026-12-21", "2026-12-28", "2027-01-04", "2027-01-09", "2027-01-18", "2027-01-21"}; !reflect.DeepEqual(dueDates(steps), want) {
		t.Fatalf("due dates = %v, want %v", dueDates(steps), want)
	}
	for _, step := range steps {
		if !step.Kind.Valid() || step.Kind == DesignStepCustom || step.Name == "" {
			t.Fatalf("step = %+v", step)
		}
	}
	everyDay, err := DefaultDesignSteps(NewWorkCalendar([]int{0, 1, 2, 3, 4, 5, 6}, false, nil), "2026-12-20")
	if err != nil || everyDay[0].DueOn != "2026-12-20" || everyDay[1].DueOn != "2026-12-25" {
		t.Fatalf("a calendar without working days falls back to calendar days: %+v, %v", everyDay, err)
	}
	if _, err := DefaultDesignSteps(calendar, "下週"); err == nil {
		t.Fatal("an unreadable start date must fail")
	}
}

func TestShiftLikeMovesByTheSameNumberOfWorkingDays(t *testing.T) {
	t.Parallel()
	calendar := NewWorkCalendar([]int{0}, false, nil)
	for name, tc := range map[string]struct{ date, from, to, want string }{
		"later over a holiday and Sunday": {"2026-12-24", "2026-12-21", "2026-12-23", "2026-12-28"},
		"earlier over a Sunday":           {"2026-12-15", "2026-12-10", "2026-12-08", "2026-12-12"},
		"onto a day off adds nothing":     {"2026-12-15", "2026-12-12", "2026-12-13", "2026-12-15"},
		"unchanged":                       {"2026-12-15", "2026-12-12", "2026-12-12", "2026-12-15"},
	} {
		if got, err := calendar.ShiftLike(tc.date, tc.from, tc.to); err != nil || got != tc.want {
			t.Errorf("%s: got %s, %v; want %s", name, got, err, tc.want)
		}
	}
	allOff := NewWorkCalendar([]int{0, 1, 2, 3, 4, 5, 6}, true, nil)
	if got, err := allOff.ShiftLike("2026-12-15", "2026-12-10", "2026-12-08"); err != nil || got != "2026-12-13" {
		t.Errorf("all off: got %s, %v", got, err)
	}
}
