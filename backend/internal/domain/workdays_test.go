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

func TestHolidayDataCoversNextYear(t *testing.T) {
	t.Parallel()
	holidays := []Holiday{{"2026-01-01", "元旦"}, {"2027-12-31", "元旦補假"}}
	taipei := time.FixedZone("Asia/Taipei", 8*60*60)
	cases := []struct {
		name string
		now  time.Time
		want bool
	}{
		{"mid 2026", time.Date(2026, 12, 19, 12, 0, 0, 0, taipei), true},
		{"last moment of 2026 Taipei", time.Date(2026, 12, 31, 23, 59, 0, 0, taipei), true},
		{"new year 2027 Taipei", time.Date(2027, 1, 1, 0, 0, 0, 0, taipei), false},
		{"UTC evening is already 2027 in Taipei", time.Date(2026, 12, 31, 16, 0, 0, 0, time.UTC), false},
		{"empty data", time.Date(2026, 1, 1, 0, 0, 0, 0, taipei), true},
	}
	for _, tc := range cases {
		data := holidays
		if tc.name == "empty data" {
			data = nil
			tc.want = false
		}
		if got := HolidayDataCoversNextYear(data, tc.now); got != tc.want {
			t.Errorf("%s: covers next year = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestHolidayDataThroughYear(t *testing.T) {
	t.Parallel()
	if got := HolidayDataThroughYear(); got < 2027 {
		t.Fatalf("through year = %d, want at least 2027", got)
	}
}

func TestHolidayDataCoversNextCalendarYear(t *testing.T) {
	t.Parallel()
	now := time.Now().In(Taipei)
	if !HolidayDataCoversNextYear(TaiwanHolidays(), now) {
		t.Fatalf("國定假日資料只到 %d 年，今天是 %s，需要補 %d 年的資料。更新步驟見 docs/deploy.md「每年更新國定假日資料」：把行政院人事行政總處 %d 年辦公日曆表的放假日加進 backend/internal/domain/holidays_tw.go，並更新 workdays_test.go 的補假對照。",
			HolidayDataThroughYear(), now.Format(time.DateOnly), now.Year()+1, now.Year()+1)
	}
}
