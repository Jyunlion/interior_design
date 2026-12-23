package store

import (
	"encoding/json"
	"fmt"
	"strings"
)

type crewEntryDay string

type crewEntryScan struct {
	StartsOn       string `json:"startsOn"`
	EndsOn         string `json:"endsOn"`
	SundayWork     bool   `json:"sundayWork"`
	OffWeekdays    string `json:"offWeekdays"`
	WorkOnHolidays bool   `json:"workOnHolidays"`
	ExtraOff       string `json:"extraOff"`
	NoticeOff      string `json:"noticeOff"`
}

func crewEntryDayOf(assignments string) string {
	return crewEntryDayBetween(assignments, "starts_on", "ends_on")
}

func crewEntryDayBetween(assignments, startsOn, endsOn string) string {
	return strings.ReplaceAll(`(SELECT json_build_object('startsOn', @.`+startsOn+`, 'endsOn', @.`+endsOn+`, 'sundayWork', @.sunday_work,
		'offWeekdays', c.off_weekdays, 'workOnHolidays', c.work_on_holidays, 'extraOff', c.extra_off_dates, 'noticeOff', `+crewStopNoticeOffColumn+`)
		FROM cases c WHERE c.id = @.case_id)`, "@", assignments)
}

func (day *crewEntryDay) UnmarshalJSON(raw []byte) error {
	var scan crewEntryScan
	if err := json.Unmarshal(raw, &scan); err != nil {
		return fmt.Errorf("decode crew entry day: %w", err)
	}
	calendar := crewCalendarScan{offWeekdays: scan.OffWeekdays, workOnHolidays: scan.WorkOnHolidays, extraOff: scan.ExtraOff, noticeOff: scan.NoticeOff}
	*day = crewEntryDay(calendar.workCalendar().CrewEntersOn(scan.StartsOn, scan.EndsOn, scan.SundayWork))
	return nil
}

func (day *crewEntryDay) Scan(value any) error {
	switch raw := value.(type) {
	case nil:
		*day = ""
		return nil
	case string:
		return day.UnmarshalJSON([]byte(raw))
	case []byte:
		return day.UnmarshalJSON(raw)
	default:
		return fmt.Errorf("scan crew entry day: unexpected %T", value)
	}
}

func scanEntryDay(target *string) *crewEntryDay {
	return (*crewEntryDay)(target)
}
