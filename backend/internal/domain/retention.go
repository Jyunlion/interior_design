package domain

import "time"

const MaxRetentionMonths = 24

func RetentionDueOn(acceptedAt time.Time, months int) time.Time {
	return calendarDay(acceptedAt.In(Taipei)).AddDate(0, months, 0)
}

func RetentionIsDue(acceptedAt time.Time, months int, now time.Time) bool {
	return !calendarDay(now.In(Taipei)).Before(RetentionDueOn(acceptedAt, months))
}
