package domain

import (
	"cmp"
	"slices"
	"time"
)

const ExtraOffDayReason = "不施工日"

const maxWorkdaySearch = 3660

var weekdayReasons = [7]string{"週日", "週一", "週二", "週三", "週四", "週五", "週六"}

type OffDay struct {
	Date   string `json:"date"`
	Reason string `json:"reason"`
}

type WorkCalendar struct {
	OffWeekdays []int    `json:"offWeekdays"`
	OffDates    []OffDay `json:"offDates"`
}

func NewWorkCalendar(offWeekdays []int, workOnHolidays bool, extraOffDates []string) WorkCalendar {
	calendar := WorkCalendar{OffWeekdays: append([]int{}, offWeekdays...), OffDates: make([]OffDay, 0, len(taiwanHolidays)+len(extraOffDates))}
	if !workOnHolidays {
		for _, holiday := range taiwanHolidays {
			calendar.OffDates = append(calendar.OffDates, OffDay{Date: holiday.Date, Reason: holiday.Name})
		}
	}
	for _, date := range extraOffDates {
		if !slices.ContainsFunc(calendar.OffDates, func(day OffDay) bool { return day.Date == date }) {
			calendar.OffDates = append(calendar.OffDates, OffDay{Date: date, Reason: ExtraOffDayReason})
		}
	}
	slices.SortFunc(calendar.OffDates, earlierOffDay)
	return calendar
}

func earlierOffDay(a, b OffDay) int {
	return cmp.Compare(a.Date, b.Date)
}

func (c WorkCalendar) OffReason(date string) string {
	for _, day := range c.OffDates {
		if day.Date == date {
			return day.Reason
		}
	}
	parsed, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return ""
	}
	weekday := int(parsed.Weekday())
	if slices.Contains(c.OffWeekdays, weekday) {
		return weekdayReasons[weekday]
	}
	return ""
}

func (c WorkCalendar) ForCrew(sundayWork bool) WorkCalendar {
	if !sundayWork {
		return c
	}
	weekdays := slices.DeleteFunc(slices.Clone(c.OffWeekdays), func(weekday int) bool { return weekday == int(time.Sunday) })
	return WorkCalendar{OffWeekdays: weekdays, OffDates: c.OffDates}
}

func (c WorkCalendar) NextWorkingDay(from string) (string, error) {
	if c.allOff() || c.OffReason(from) == "" {
		return from, nil
	}
	return c.AddWorkingDays(from, 1)
}

func (c WorkCalendar) NobodyWorksBetween(start, end string) bool {
	return !c.allOff() && c.WorkingDaysBetween(start, end) == 0
}

func (c WorkCalendar) allOff() bool {
	return len(c.OffWeekdays) >= 7
}

func (c WorkCalendar) AddWorkingDays(from string, days int) (string, error) {
	start, err := time.Parse(time.DateOnly, from)
	if err != nil {
		return "", err
	}
	if c.allOff() {
		return start.AddDate(0, 0, days).Format(time.DateOnly), nil
	}
	day := start
	for counted, step := 0, 0; counted < days && step < maxWorkdaySearch; step++ {
		day = day.AddDate(0, 0, 1)
		if c.OffReason(day.Format(time.DateOnly)) == "" {
			counted++
		}
	}
	return day.Format(time.DateOnly), nil
}

const laterChoices = 3

func (c WorkCalendar) LaterDays(from string) ([]string, error) {
	start, err := time.Parse(time.DateOnly, from)
	if err != nil {
		return nil, err
	}
	days := make([]string, 0, laterChoices+1)
	for later := 1; later <= laterChoices; later++ {
		day, err := c.AddWorkingDays(from, later)
		if err != nil {
			return nil, err
		}
		days = append(days, day)
	}
	monday := start.AddDate(0, 0, 7-(int(start.Weekday())+6)%7)
	first, err := c.NextWorkingDay(monday.Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	if first > days[laterChoices-1] && first < monday.AddDate(0, 0, 7).Format(time.DateOnly) {
		days = append(days, first)
	}
	return days, nil
}

func (c WorkCalendar) WorkingDaysBetween(start, end string) int {
	count := 0
	for _, date := range datesBetween(start, end) {
		if c.OffReason(date) == "" {
			count++
		}
	}
	return count
}

func (c WorkCalendar) OffDaysBetween(start, end string) []OffDay {
	days := []OffDay{}
	for _, date := range datesBetween(start, end) {
		if reason := c.OffReason(date); reason != "" {
			days = append(days, OffDay{Date: date, Reason: reason})
		}
	}
	return days
}

func (c WorkCalendar) EndAfterWorkingDays(start string, days int) (string, error) {
	first, err := time.Parse(time.DateOnly, start)
	if err != nil {
		return "", err
	}
	if days <= 1 {
		return start, nil
	}
	if c.allOff() {
		return first.AddDate(0, 0, days-1).Format(time.DateOnly), nil
	}
	day := first
	counted := 0
	if c.OffReason(start) == "" {
		counted = 1
	}
	for step := 0; counted < days && step < maxWorkdaySearch; step++ {
		day = day.AddDate(0, 0, 1)
		if c.OffReason(day.Format(time.DateOnly)) == "" {
			counted++
		}
	}
	return day.Format(time.DateOnly), nil
}

func datesBetween(start, end string) []string {
	first, errStart := time.Parse(time.DateOnly, start)
	last, errEnd := time.Parse(time.DateOnly, end)
	if errStart != nil || errEnd != nil || last.Before(first) {
		return nil
	}
	dates := []string{}
	for day := first; !day.After(last) && len(dates) < maxWorkdaySearch; day = day.AddDate(0, 0, 1) {
		dates = append(dates, day.Format(time.DateOnly))
	}
	return dates
}

func (c WorkCalendar) WithOffDates(days []OffDay) WorkCalendar {
	if len(days) == 0 && c.OffDates != nil && slices.IsSortedFunc(c.OffDates, earlierOffDay) {
		return c
	}
	merged := WorkCalendar{OffWeekdays: c.OffWeekdays, OffDates: append([]OffDay{}, c.OffDates...)}
	for _, day := range days {
		if !slices.ContainsFunc(merged.OffDates, func(existing OffDay) bool { return existing.Date == day.Date }) {
			merged.OffDates = append(merged.OffDates, day)
		}
	}
	slices.SortFunc(merged.OffDates, earlierOffDay)
	return merged
}

func OffDaysInRange(start, end, reason string) []OffDay {
	days := []OffDay{}
	for _, date := range datesBetween(start, end) {
		days = append(days, OffDay{Date: date, Reason: reason})
	}
	return days
}

func WorkingDaysWithin(start, end string, offDays []OffDay) (first, last string) {
	for _, date := range datesBetween(start, end) {
		if slices.ContainsFunc(offDays, func(off OffDay) bool { return off.Date == date }) {
			continue
		}
		if first == "" {
			first = date
		}
		last = date
	}
	return first, last
}

func (c WorkCalendar) CrewOffDaysBetween(start, end string, sundayWork bool) []OffDay {
	return c.ForCrew(sundayWork).OffDaysBetween(start, end)
}

func (c WorkCalendar) FirstCrewWorkingDay(from, until string, sundayWork bool) (string, bool) {
	calendar := c.ForCrew(sundayWork)
	for _, date := range datesBetween(from, until) {
		if calendar.OffReason(date) == "" {
			return date, true
		}
	}
	return "", false
}

func (c WorkCalendar) CrewEntersOn(startsOn, endsOn string, sundayWork bool) string {
	if day, ok := c.FirstCrewWorkingDay(startsOn, endsOn, sundayWork); ok {
		return day
	}
	return startsOn
}

func (c WorkCalendar) CrewLeavesOn(startsOn, endsOn string, sundayWork bool) string {
	for _, date := range slices.Backward(datesBetween(startsOn, endsOn)) {
		if len(c.CrewOffDaysBetween(date, date, sundayWork)) == 0 {
			return date
		}
	}
	return endsOn
}

func (c WorkCalendar) CrewWorkingDaysBetween(start, end string, sundayWork bool) int {
	return len(datesBetween(start, end)) - len(c.CrewOffDaysBetween(start, end, sundayWork))
}
