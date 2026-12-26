package store

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type crewEntryDay string

type crewEntryScan struct {
	StartsOn       string      `json:"startsOn"`
	EndsOn         string      `json:"endsOn"`
	SundayWork     bool        `json:"sundayWork"`
	OffWeekdays    string      `json:"offWeekdays"`
	WorkOnHolidays bool        `json:"workOnHolidays"`
	ExtraOff       string      `json:"extraOff"`
	NoticeOff      string      `json:"noticeOff"`
	Covered        coveredDays `json:"covered"`
}

func crewEntryDayOf(assignments string) string {
	return crewEntryDayBetween(assignments, "starts_on", "ends_on")
}

func crewEntryDayBetween(assignments, startsOn, endsOn string) string {
	return strings.ReplaceAll(`(SELECT json_build_object('startsOn', @.`+startsOn+`, 'endsOn', @.`+endsOn+`, 'sundayWork', @.sunday_work,
		'offWeekdays', c.off_weekdays, 'workOnHolidays', c.work_on_holidays, 'extraOff', c.extra_off_dates, 'noticeOff', `+crewStopNoticeOffColumn+`, 'covered', `+coveredDaysOf("@")+`)
		FROM cases c WHERE c.id = @.case_id)`, "@", assignments)
}

func crewEntryDayIn(caseTable, assignments string) string {
	return crewEntryDayInBetween(caseTable, assignments, "starts_on", "ends_on")
}

func crewEntryDayInBetween(caseTable, assignments, startsOn, endsOn string) string {
	return strings.NewReplacer("@", assignments, "#", caseTable).Replace(`json_build_object('startsOn', @.` + startsOn + `, 'endsOn', @.` + endsOn + `, 'sundayWork', @.sunday_work,
		'offWeekdays', #.off_weekdays, 'workOnHolidays', #.work_on_holidays, 'extraOff', #.extra_off_dates, 'noticeOff', ` + stopNoticeOffOf("#.id") + `, 'covered', ` + coveredDaysOf("@") + `)`)
}

type crewVisitDays struct {
	entersOn string
	leavesOn string
}

func (scan crewEntryScan) calendar() domain.WorkCalendar {
	return crewCalendarScan{offWeekdays: scan.OffWeekdays, workOnHolidays: scan.WorkOnHolidays, extraOff: scan.ExtraOff, noticeOff: scan.NoticeOff, covered: scan.Covered}.workCalendar()
}

func decodeCrewEntry(raw []byte) (crewEntryScan, error) {
	var scan crewEntryScan
	if err := json.Unmarshal(raw, &scan); err != nil {
		return scan, fmt.Errorf("decode crew visit days: %w", err)
	}
	return scan, nil
}

func (days *crewVisitDays) UnmarshalJSON(raw []byte) error {
	scan, err := decodeCrewEntry(raw)
	if err != nil {
		return err
	}
	calendar := scan.calendar()
	days.entersOn = calendar.CrewEntersOn(scan.StartsOn, scan.EndsOn, scan.SundayWork)
	days.leavesOn = calendar.CrewLeavesOn(scan.StartsOn, scan.EndsOn, scan.SundayWork)
	return nil
}

func (day *crewEntryDay) UnmarshalJSON(raw []byte) error {
	scan, err := decodeCrewEntry(raw)
	if err != nil {
		return err
	}
	*day = crewEntryDay(scan.calendar().CrewEntersOn(scan.StartsOn, scan.EndsOn, scan.SundayWork))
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
