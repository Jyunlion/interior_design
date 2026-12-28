package domain

import "time"

const nightShiftEnds = 5 * time.Hour

func ShiftDay(at time.Time) string {
	return at.In(Taipei).Add(-nightShiftEnds).Format(time.DateOnly)
}
