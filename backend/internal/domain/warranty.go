package domain

import "time"

const (
	DefaultWarrantyMonths = 12
	MaxWarrantyMonths     = 120
	WarrantyReminderDays  = 30
)

var Taipei = time.FixedZone("Asia/Taipei", 8*60*60)

type WarrantyStatus string

const (
	WarrantyActive   WarrantyStatus = "active"
	WarrantyExpiring WarrantyStatus = "expiring"
	WarrantyExpired  WarrantyStatus = "expired"
)

type Warranty struct {
	StartsOn string         `json:"startsOn"`
	EndsOn   string         `json:"endsOn"`
	DaysLeft int            `json:"daysLeft"`
	Status   WarrantyStatus `json:"status"`
}

func WarrantyFrom(start time.Time, months int, now time.Time) Warranty {
	startDay := calendarDay(start)
	endDay := startDay.AddDate(0, months, 0)
	daysLeft := int(endDay.Sub(calendarDay(now.In(Taipei))).Hours() / 24)
	status := WarrantyActive
	switch {
	case daysLeft < 0:
		status = WarrantyExpired
	case daysLeft <= WarrantyReminderDays:
		status = WarrantyExpiring
	}
	return Warranty{StartsOn: startDay.Format(time.DateOnly), EndsOn: endDay.Format(time.DateOnly), DaysLeft: daysLeft, Status: status}
}

func calendarDay(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}
