package domain

import "time"

const (
	TodoAnchorStart   = "start"
	TodoAnchorFinish  = "finish"
	MaxTodoDaysBefore = 60
)

type TodoDueOffset struct {
	Anchor     string `json:"anchor"`
	DaysBefore int    `json:"daysBefore"`
}

func (offset TodoDueOffset) Valid() bool {
	if offset.Anchor == "" {
		return offset.DaysBefore == 0
	}
	if offset.Anchor != TodoAnchorStart && offset.Anchor != TodoAnchorFinish {
		return false
	}
	return offset.DaysBefore >= 0 && offset.DaysBefore <= MaxTodoDaysBefore
}

func (offset TodoDueOffset) DueOn(startOn, finishOn string) string {
	anchor := map[string]string{TodoAnchorStart: startOn, TodoAnchorFinish: finishOn}[offset.Anchor]
	day, err := time.Parse(time.DateOnly, anchor)
	if err != nil || !offset.Valid() {
		return ""
	}
	return day.AddDate(0, 0, -offset.DaysBefore).Format(time.DateOnly)
}
