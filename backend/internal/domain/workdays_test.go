package domain

import (
	"slices"
	"strings"
	"testing"
	"time"
)

func TestTaiwanHolidaysAreSortedUniqueDates(t *testing.T) {
	holidays := TaiwanHolidays()
	for i, holiday := range holidays {
		if _, err := time.Parse(time.DateOnly, holiday.Date); err != nil {
			t.Fatalf("holiday %d date %q: %v", i, holiday.Date, err)
		}
		if holiday.Name == "" {
			t.Fatalf("holiday %s has no name", holiday.Date)
		}
		if i > 0 && holidays[i-1].Date >= holiday.Date {
			t.Fatalf("holidays not sorted or duplicated at %s", holiday.Date)
		}
	}
	for _, year := range []string{"2026", "2027"} {
		if !slices.ContainsFunc(holidays, func(h Holiday) bool { return h.Date == year+"-01-01" }) {
			t.Fatalf("missing new year %s", year)
		}
	}
}

func TestTaiwanHolidaysIncludeMakeUpDaysOff(t *testing.T) {
	want := map[string]string{
		"2026-02-20": "小年夜補假",
		"2026-04-06": "清明節補假",
		"2026-10-26": "光復節補假",
		"2027-02-09": "春節補假",
		"2027-04-30": "勞動節補假",
		"2027-12-31": "元旦補假",
	}
	calendar := NewWorkCalendar(nil, false, nil)
	for date, name := range want {
		if got := calendar.OffReason(date); got != name {
			t.Errorf("OffReason(%s) = %q, want %q", date, got, name)
		}
	}
}

func TestWorkCalendarOffReason(t *testing.T) {
	calendar := NewWorkCalendar([]int{0}, false, []string{"2026-12-23", "2026-12-25"})
	cases := map[string]string{
		"2026-12-20": "週日",
		"2026-12-21": "",
		"2026-12-23": ExtraOffDayReason,
		"2026-12-25": "行憲紀念日",
		"2026-12-26": "",
		"bad":        "",
	}
	for date, want := range cases {
		if got := calendar.OffReason(date); got != want {
			t.Errorf("OffReason(%s) = %q, want %q", date, got, want)
		}
	}
	if got := NewWorkCalendar([]int{0}, true, nil).OffReason("2026-12-25"); got != "" {
		t.Errorf("work on holidays still off: %q", got)
	}
}

func TestAddWorkingDaysSkipsOffDays(t *testing.T) {
	calendar := NewWorkCalendar([]int{0}, false, nil)
	cases := []struct {
		from string
		days int
		want string
	}{
		{"2026-12-21", 0, "2026-12-21"},
		{"2026-12-21", 3, "2026-12-24"},
		{"2026-12-21", 4, "2026-12-26"},
		{"2026-12-24", 3, "2026-12-29"},
		{"2027-02-03", 1, "2027-02-11"},
	}
	for _, tc := range cases {
		got, err := calendar.AddWorkingDays(tc.from, tc.days)
		if err != nil || got != tc.want {
			t.Errorf("AddWorkingDays(%s, %d) = %s, %v; want %s", tc.from, tc.days, got, err, tc.want)
		}
	}
	if got, _ := NewWorkCalendar([]int{0, 1, 2, 3, 4, 5, 6}, true, nil).AddWorkingDays("2026-12-21", 2); got != "2026-12-23" {
		t.Errorf("all-off calendar falls back to calendar days, got %s", got)
	}
	if _, err := calendar.AddWorkingDays("nope", 1); err == nil {
		t.Error("want parse error")
	}
}

func TestLaterDaysOffersEachWorkingDayOnce(t *testing.T) {
	calendar := NewWorkCalendar([]int{0}, false, nil)
	cases := []struct {
		name     string
		calendar WorkCalendar
		from     string
		want     []string
	}{
		{"three days and next Monday", calendar, "2026-12-15", []string{"2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"}},
		{"Monday is already one of the three", calendar, "2026-12-24", []string{"2026-12-26", "2026-12-28", "2026-12-29"}},
		{"Monday is closed", NewWorkCalendar([]int{0}, false, []string{"2026-12-21"}), "2026-12-15", []string{"2026-12-16", "2026-12-17", "2026-12-18", "2026-12-22"}},
		{"from a Sunday", calendar, "2026-12-13", []string{"2026-12-14", "2026-12-15", "2026-12-16"}},
		{"nobody works that week", calendar, "2027-02-01", []string{"2027-02-02", "2027-02-03", "2027-02-11"}},
	}
	for _, tc := range cases {
		if got, err := tc.calendar.LaterDays(tc.from); err != nil || !slices.Equal(got, tc.want) {
			t.Errorf("%s: LaterDays(%s) = %v, %v; want %v", tc.name, tc.from, got, err, tc.want)
		}
	}
	if _, err := calendar.LaterDays("nope"); err == nil {
		t.Error("want parse error")
	}
}

func TestWorkingDaysBetweenAndEnd(t *testing.T) {
	calendar := NewWorkCalendar([]int{0, 6}, false, []string{"2026-12-23"})
	if got := calendar.WorkingDaysBetween("2026-12-21", "2026-12-27"); got != 3 {
		t.Errorf("WorkingDaysBetween = %d, want 3", got)
	}
	off := calendar.OffDaysBetween("2026-12-22", "2026-12-26")
	want := []OffDay{{"2026-12-23", ExtraOffDayReason}, {"2026-12-25", "行憲紀念日"}, {"2026-12-26", "週六"}}
	if !slices.Equal(off, want) {
		t.Errorf("OffDaysBetween = %v, want %v", off, want)
	}
	end, err := calendar.EndAfterWorkingDays("2026-12-24", 3)
	if err != nil || end != "2026-12-29" {
		t.Errorf("EndAfterWorkingDays from workday = %s, %v", end, err)
	}
	end, _ = calendar.EndAfterWorkingDays("2026-12-26", 2)
	if end != "2026-12-29" {
		t.Errorf("EndAfterWorkingDays from off day = %s", end)
	}
	end, _ = calendar.EndAfterWorkingDays("2026-12-26", 1)
	if end != "2026-12-26" {
		t.Errorf("single day keeps start, got %s", end)
	}
}

func TestWithOffDatesAddsNoticeDaysWithoutOverridingExistingReasons(t *testing.T) {
	base := NewWorkCalendar([]int{0}, true, []string{"2027-02-08"})
	merged := base.WithOffDates(OffDaysInRange("2027-02-07", "2027-02-09", "春節停工公告"))
	if got := merged.OffReason("2027-02-08"); got != ExtraOffDayReason {
		t.Fatalf("existing reason replaced: %q", got)
	}
	if got := merged.OffReason("2027-02-09"); got != "春節停工公告" {
		t.Fatalf("notice day reason = %q", got)
	}
	if got := merged.OffReason("2027-02-07"); got != "春節停工公告" {
		t.Fatalf("notice day on a weekday off should carry the notice reason, got %q", got)
	}
	if len(base.OffDates) != 1 {
		t.Fatalf("base calendar mutated: %v", base.OffDates)
	}
	end, err := merged.AddWorkingDays("2027-02-05", 2)
	if err != nil || end != "2027-02-10" {
		t.Fatalf("AddWorkingDays = %q, %v", end, err)
	}
	if !slices.IsSortedFunc(merged.OffDates, func(a, b OffDay) int { return strings.Compare(a.Date, b.Date) }) {
		t.Fatalf("off dates not sorted: %v", merged.OffDates)
	}
}

func TestWithOffDatesWithoutDaysKeepsTheCalendar(t *testing.T) {
	base := NewWorkCalendar([]int{0}, false, []string{"2027-03-03"})
	if same := base.WithOffDates(nil); !slices.Equal(same.OffDates, base.OffDates) || !slices.Equal(same.OffWeekdays, base.OffWeekdays) {
		t.Fatalf("calendar changed without days to add: %v", same)
	}
	unsorted := WorkCalendar{OffDates: []OffDay{{Date: "2027-03-04"}, {Date: "2027-03-03"}}}
	if sorted := unsorted.WithOffDates(nil).OffDates; sorted[0].Date != "2027-03-03" || unsorted.OffDates[0].Date != "2027-03-04" {
		t.Fatalf("sorted = %v, original = %v", sorted, unsorted.OffDates)
	}
	if none := (WorkCalendar{}).WithOffDates(nil).OffDates; none == nil {
		t.Fatal("a calendar without off days must still answer an empty list")
	}
}

func TestCrewOffDaysBetweenLetsSundayWorkOverrideOnlyWeeklySunday(t *testing.T) {
	calendar := NewWorkCalendar([]int{0}, false, []string{"2026-12-28"})
	all := calendar.CrewOffDaysBetween("2026-12-24", "2026-12-28", false)
	if want := []OffDay{{"2026-12-25", "行憲紀念日"}, {"2026-12-27", "週日"}, {"2026-12-28", ExtraOffDayReason}}; !slices.Equal(all, want) {
		t.Fatalf("off days = %v, want %v", all, want)
	}
	sunday := calendar.CrewOffDaysBetween("2026-12-24", "2026-12-28", true)
	if want := []OffDay{{"2026-12-25", "行憲紀念日"}, {"2026-12-28", ExtraOffDayReason}}; !slices.Equal(sunday, want) {
		t.Fatalf("sunday-work off days = %v, want %v", sunday, want)
	}
}

func TestHolidayDataIsCurrent(t *testing.T) {
	t.Parallel()
	holidays := []Holiday{{"2026-01-01", "元旦"}, {"2027-12-31", "元旦補假"}}
	taipei := time.FixedZone("Asia/Taipei", 8*60*60)
	cases := []struct {
		name string
		data []Holiday
		now  time.Time
		want bool
	}{
		{"late 2026 with 2027 data", holidays, time.Date(2026, 12, 19, 12, 0, 0, 0, taipei), true},
		{"first half of 2027 needs only 2027", holidays, time.Date(2027, 6, 30, 23, 59, 0, 0, taipei), true},
		{"from July 2027 next year is due", holidays, time.Date(2027, 7, 1, 0, 0, 0, 0, taipei), false},
		{"UTC evening is already July in Taipei", holidays, time.Date(2027, 6, 30, 16, 0, 0, 0, time.UTC), false},
		{"year past the data", holidays, time.Date(2028, 1, 2, 0, 0, 0, 0, taipei), false},
		{"empty data", nil, time.Date(2026, 1, 1, 0, 0, 0, 0, taipei), false},
	}
	for _, tc := range cases {
		if got := HolidayDataIsCurrent(tc.data, tc.now); got != tc.want {
			t.Errorf("%s: current = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestHolidayDataThroughYear(t *testing.T) {
	t.Parallel()
	if got := HolidayDataThroughYear(); got < 2027 {
		t.Fatalf("through year = %d, want at least 2027", got)
	}
}

func TestHolidayDataIsCurrentToday(t *testing.T) {
	t.Parallel()
	now := time.Now().In(Taipei)
	if !HolidayDataIsCurrent(TaiwanHolidays(), now) {
		t.Fatalf("國定假日資料只到 %d 年，今天是 %s，需要補 %d 年的資料（每年 7 月起要有明年資料）。更新步驟見 docs/deploy.md「每年更新國定假日資料」。",
			HolidayDataThroughYear(), now.Format(time.DateOnly), now.Year()+1)
	}
}

func TestFirstCrewWorkingDayHonoursSundayWorkAndRange(t *testing.T) {
	t.Parallel()
	calendar := NewWorkCalendar([]int{0}, false, []string{"2026-12-28"})
	cases := []struct {
		name       string
		from       string
		until      string
		sundayWork bool
		want       string
		found      bool
	}{
		{"sunday skipped", "2026-12-27", "2027-01-03", false, "2026-12-29", true},
		{"sunday worked", "2026-12-27", "2027-01-03", true, "2026-12-27", true},
		{"extra off still off", "2026-12-28", "2026-12-28", true, "", false},
		{"none in range", "2026-12-27", "2026-12-27", false, "", false},
	}
	for _, c := range cases {
		got, found := calendar.FirstCrewWorkingDay(c.from, c.until, c.sundayWork)
		if got != c.want || found != c.found {
			t.Errorf("%s: got %q %v, want %q %v", c.name, got, found, c.want, c.found)
		}
	}
}

func TestCrewEntersOnTheFirstDayWorkIsAllowed(t *testing.T) {
	calendar := NewWorkCalendar([]int{int(time.Sunday)}, false, []string{"2026-12-28"})
	cases := []struct {
		name, startsOn, endsOn string
		sundayWork             bool
		want                   string
	}{
		{"a working day stays", "2026-12-23", "2026-12-24", false, "2026-12-23"},
		{"a Sunday and an off date are skipped", "2026-12-27", "2026-12-30", false, "2026-12-29"},
		{"Sunday work agreed", "2026-12-27", "2026-12-30", true, "2026-12-27"},
		{"a national holiday is skipped", "2026-12-25", "2026-12-26", false, "2026-12-26"},
		{"no working day at all keeps the planned start", "2026-12-27", "2026-12-28", false, "2026-12-27"},
	}
	for _, tt := range cases {
		if got := calendar.CrewEntersOn(tt.startsOn, tt.endsOn, tt.sundayWork); got != tt.want {
			t.Errorf("%s: got %s, want %s", tt.name, got, tt.want)
		}
	}
}

func TestCrewCalendarOpensOnlySundays(t *testing.T) {
	calendar := NewWorkCalendar([]int{0, 6}, false, []string{"2026-12-27"})
	for _, tt := range []struct {
		from       string
		sundayWork bool
		want       string
	}{
		{"2026-12-19", false, "2026-12-21"},
		{"2026-12-19", true, "2026-12-20"},
		{"2026-12-25", true, "2026-12-28"},
		{"2026-12-22", false, "2026-12-22"},
	} {
		if got, err := calendar.ForCrew(tt.sundayWork).NextWorkingDay(tt.from); err != nil || got != tt.want {
			t.Errorf("next working day from %s (Sunday work %v) = %s, %v, want %s", tt.from, tt.sundayWork, got, err, tt.want)
		}
	}
	if !calendar.NobodyWorksBetween("2026-12-25", "2026-12-27") || calendar.NobodyWorksBetween("2026-12-25", "2026-12-28") {
		t.Error("only a range without any working day is one nobody works in")
	}
	always := NewWorkCalendar([]int{0, 1, 2, 3, 4, 5, 6}, true, nil)
	if next, _ := always.NextWorkingDay("2026-12-21"); next != "2026-12-21" || always.NobodyWorksBetween("2026-12-21", "2026-12-21") {
		t.Error("a calendar with every weekday off falls back to calendar days")
	}
}
