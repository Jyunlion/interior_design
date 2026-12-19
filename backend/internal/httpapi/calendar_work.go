package httpapi

import (
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	calendarOffDaysListed = 10
	weekdayInitials       = "日一二三四五六"
)

func offDayTimes(days []domain.OffDay) []time.Time {
	times := make([]time.Time, 0, len(days))
	for _, day := range days {
		times = append(times, parseDay(day.Date))
	}
	return times
}

func workCalendarDescriptionLines(workHours string, offDays []domain.OffDay) []string {
	lines := []string{}
	if workHours != "" {
		lines = append(lines, "可施工時間："+workHours)
	}
	if len(offDays) > 0 {
		lines = append(lines, "不能施工："+offDaysDescription(offDays))
	}
	return lines
}

func offDaysDescription(days []domain.OffDay) string {
	shown := []string{}
	for _, day := range days[:min(len(days), calendarOffDaysListed)] {
		date := parseDay(day.Date)
		label := fmt.Sprintf("%d/%d（%s）", date.Month(), date.Day(), string([]rune(weekdayInitials)[date.Weekday()]))
		if !strings.HasPrefix(day.Reason, "週") {
			label += day.Reason
		}
		shown = append(shown, label)
	}
	text := strings.Join(shown, "、")
	if len(days) > calendarOffDaysListed {
		text += fmt.Sprintf("等 %d 天", len(days))
	}
	return text
}
