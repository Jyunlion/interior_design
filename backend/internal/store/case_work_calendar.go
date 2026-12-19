package store

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxExtraOffDates  = 60
	maxWorkHoursRunes = 100
)

var defaultOffWeekdays = []int{0}

func (input CaseInput) normalizedWorkCalendar() (CaseInput, error) {
	if input.OffWeekdays == nil {
		input.OffWeekdays = append([]int{}, defaultOffWeekdays...)
	}
	weekdays := []int{}
	for _, day := range input.OffWeekdays {
		if day < 0 || day > 6 {
			return input, fmt.Errorf("%w: off weekdays must be 0-6", ErrInvalid)
		}
		if !slices.Contains(weekdays, day) {
			weekdays = append(weekdays, day)
		}
	}
	slices.Sort(weekdays)
	input.OffWeekdays = weekdays
	dates := []string{}
	for _, raw := range input.ExtraOffDates {
		day := strings.TrimSpace(raw)
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return input, fmt.Errorf("%w: extra off dates must be YYYY-MM-DD", ErrInvalid)
		}
		if !slices.Contains(dates, day) {
			dates = append(dates, day)
		}
	}
	if len(dates) > maxExtraOffDates {
		return input, fmt.Errorf("%w: at most %d extra off dates", ErrInvalid, maxExtraOffDates)
	}
	slices.Sort(dates)
	input.ExtraOffDates = dates
	input.WorkHours = strings.TrimSpace(input.WorkHours)
	if utf8.RuneCountInString(input.WorkHours) > maxWorkHoursRunes {
		return input, fmt.Errorf("%w: work hours must be at most %d characters", ErrInvalid, maxWorkHoursRunes)
	}
	return input, nil
}

func encodeOffWeekdays(days []int) string {
	parts := make([]string, len(days))
	for i, day := range days {
		parts[i] = strconv.Itoa(day)
	}
	return strings.Join(parts, ",")
}

func decodeOffWeekdays(text string) []int {
	days := []int{}
	for part := range strings.SplitSeq(text, ",") {
		if day, err := strconv.Atoi(strings.TrimSpace(part)); err == nil {
			days = append(days, day)
		}
	}
	return days
}

func encodeDates(dates []string) string {
	return strings.Join(dates, ",")
}

func decodeDates(text string) []string {
	dates := []string{}
	for part := range strings.SplitSeq(text, ",") {
		if part = strings.TrimSpace(part); part != "" {
			dates = append(dates, part)
		}
	}
	return dates
}

type workCalendarScan struct {
	offWeekdays string
	extraOff    string
	noticeOff   string
}

func (w *workCalendarScan) targets(c *Case) []any {
	return []any{&w.offWeekdays, &c.WorkOnHolidays, &w.extraOff, &c.WorkHours, &w.noticeOff}
}

func (w workCalendarScan) apply(c *Case) {
	c.OffWeekdays = decodeOffWeekdays(w.offWeekdays)
	c.ExtraOffDates = decodeDates(w.extraOff)
	c.noticeOffDays = decodeStopNoticeOffDays(w.noticeOff)
}

const workCalendarColumns = `off_weekdays, work_on_holidays, extra_off_dates, work_hours, ` + stopNoticeOffColumn

func (c Case) Calendar() domain.WorkCalendar {
	return domain.NewWorkCalendar(c.OffWeekdays, c.WorkOnHolidays, c.ExtraOffDates).WithOffDates(c.noticeOffDays)
}

func (s *Store) caseCalendar(ctx context.Context, q scopeQueryer, caseID int64) (domain.WorkCalendar, error) {
	if c, ok := loadedCase(ctx, caseID); ok {
		return c.Calendar(), nil
	}
	var c Case
	var scan workCalendarScan
	err := q.QueryRowContext(ctx, `SELECT `+workCalendarColumns+` FROM cases WHERE id = ?`, caseID).Scan(scan.targets(&c)...)
	if err != nil {
		return domain.WorkCalendar{}, notFoundIfNoRows(err)
	}
	scan.apply(&c)
	return c.Calendar(), nil
}

type crewCalendarScan struct {
	offWeekdays    string
	workOnHolidays bool
	extraOff       string
	noticeOff      string
}

func (w crewCalendarScan) workCalendar() domain.WorkCalendar {
	return domain.NewWorkCalendar(decodeOffWeekdays(w.offWeekdays), w.workOnHolidays, decodeDates(w.extraOff)).WithOffDates(decodeStopNoticeOffDays(w.noticeOff))
}

func (w crewCalendarScan) offDays(start, end string, sundayWork bool) []domain.OffDay {
	return w.workCalendar().CrewOffDaysBetween(start, end, sundayWork)
}
