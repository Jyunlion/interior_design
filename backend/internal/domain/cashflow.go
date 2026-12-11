package domain

import (
	"strings"
	"time"
)

const retentionNameMarker = "保固"

func RetentionLikeMilestone(name string, retentionMonths int) bool {
	return retentionMonths > 0 || strings.Contains(name, retentionNameMarker)
}

func ScheduleSpread(startOn, finishOn string, count int) ([]time.Time, bool) {
	start, startErr := time.Parse(time.DateOnly, startOn)
	finish, finishErr := time.Parse(time.DateOnly, finishOn)
	if startErr != nil || finishErr != nil || finish.Before(start) || count == 0 {
		return nil, false
	}
	return SpreadDays(start, finish, count), true
}

func WeekStart(day time.Time) time.Time {
	sinceMonday := (int(day.Weekday()) + 6) % 7
	return day.AddDate(0, 0, -sinceMonday)
}

func SpreadDays(start, finish time.Time, count int) []time.Time {
	days := make([]time.Time, count)
	span := int64(finish.Sub(start).Hours() / 24)
	for i := range days {
		if count == 1 {
			days[i] = start
			continue
		}
		days[i] = start.AddDate(0, 0, int(roundDiv(span*int64(i), int64(count-1))))
	}
	return days
}

func SplitByWeights(total int64, weights []int64) []int64 {
	shares := make([]int64, len(weights))
	var weightSum int64
	for _, weight := range weights {
		weightSum += weight
	}
	if weightSum <= 0 {
		return shares
	}
	var allocated, weightSoFar int64
	for i, weight := range weights {
		weightSoFar += weight
		cumulative := roundDiv(total*weightSoFar, weightSum)
		shares[i] = cumulative - allocated
		allocated = cumulative
	}
	return shares
}
