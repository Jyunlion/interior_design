package domain

import (
	"strconv"
	"time"
)

type Holiday struct {
	Date string `json:"date"`
	Name string `json:"name"`
}

var taiwanHolidays = []Holiday{
	{"2026-01-01", "元旦"},
	{"2026-02-15", "小年夜"},
	{"2026-02-16", "除夕"},
	{"2026-02-17", "春節"},
	{"2026-02-18", "春節"},
	{"2026-02-19", "春節"},
	{"2026-02-20", "小年夜補假"},
	{"2026-02-27", "和平紀念日補假"},
	{"2026-02-28", "和平紀念日"},
	{"2026-04-03", "兒童節補假"},
	{"2026-04-04", "兒童節"},
	{"2026-04-05", "清明節"},
	{"2026-04-06", "清明節補假"},
	{"2026-05-01", "勞動節"},
	{"2026-06-19", "端午節"},
	{"2026-09-25", "中秋節"},
	{"2026-09-28", "教師節"},
	{"2026-10-09", "國慶日補假"},
	{"2026-10-10", "國慶日"},
	{"2026-10-25", "光復節"},
	{"2026-10-26", "光復節補假"},
	{"2026-12-25", "行憲紀念日"},
	{"2027-01-01", "元旦"},
	{"2027-02-04", "小年夜"},
	{"2027-02-05", "除夕"},
	{"2027-02-06", "春節"},
	{"2027-02-07", "春節"},
	{"2027-02-08", "春節"},
	{"2027-02-09", "春節補假"},
	{"2027-02-10", "春節補假"},
	{"2027-02-28", "和平紀念日"},
	{"2027-03-01", "和平紀念日補假"},
	{"2027-04-04", "兒童節"},
	{"2027-04-05", "清明節"},
	{"2027-04-06", "兒童節補假"},
	{"2027-04-30", "勞動節補假"},
	{"2027-05-01", "勞動節"},
	{"2027-06-09", "端午節"},
	{"2027-09-15", "中秋節"},
	{"2027-09-28", "教師節"},
	{"2027-10-10", "國慶日"},
	{"2027-10-11", "國慶日補假"},
	{"2027-10-25", "光復節"},
	{"2027-12-24", "行憲紀念日補假"},
	{"2027-12-25", "行憲紀念日"},
	{"2027-12-31", "元旦補假"},
}

func TaiwanHolidays() []Holiday {
	return append([]Holiday(nil), taiwanHolidays...)
}

func HolidayDataThroughYear() int {
	return holidayDataThroughYear(taiwanHolidays)
}

func holidayDataThroughYear(holidays []Holiday) int {
	through := 0
	for _, holiday := range holidays {
		year, err := strconv.Atoi(holiday.Date[:4])
		if err == nil && year > through {
			through = year
		}
	}
	return through
}

const nextYearHolidayDataDueMonth = time.July

func HolidayDataIsCurrent(holidays []Holiday, now time.Time) bool {
	local := now.In(Taipei)
	required := local.Year()
	if local.Month() >= nextYearHolidayDataDueMonth {
		required++
	}
	return holidayDataThroughYear(holidays) >= required
}
