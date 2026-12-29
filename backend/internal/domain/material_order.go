package domain

import "time"

type MaterialOrderWarning string

const (
	MaterialOrderLateForCrew MaterialOrderWarning = "late_for_crew"
	MaterialOrderOverdue     MaterialOrderWarning = "overdue"
)

func MaterialOrderWarnings(expectedOn, arrivedOn, crewStartsOn, today string) []MaterialOrderWarning {
	warnings := []MaterialOrderWarning{}
	if arrivedOn != "" || expectedOn == "" {
		return warnings
	}
	if crewStartsOn != "" && expectedOn > crewStartsOn {
		warnings = append(warnings, MaterialOrderLateForCrew)
	}
	if expectedOn < today {
		warnings = append(warnings, MaterialOrderOverdue)
	}
	return warnings
}

const (
	OrderSoonDays            = 3
	DecideSoonDays           = 3
	OrderWithoutLeadTimeDays = 7
)

func LatestOrderDay(crewStartsOn string, leadDays int) string {
	if crewStartsOn == "" || leadDays <= 0 {
		return ""
	}
	return dayAfter(crewStartsOn, -leadDays)
}

func OrderDue(crewStartsOn, latestOrderOn, today string) bool {
	if crewStartsOn == "" {
		return false
	}
	if latestOrderOn == "" {
		return crewStartsOn <= dayAfter(today, OrderWithoutLeadTimeDays)
	}
	return latestOrderOn <= dayAfter(today, OrderSoonDays)
}

func ClientDecideDay(latestOrderOn string) string {
	if latestOrderOn == "" {
		return ""
	}
	return dayAfter(latestOrderOn, -OrderSoonDays)
}

func DecisionDue(decideBy, today string) bool {
	return decideBy != "" && decideBy <= dayAfter(today, DecideSoonDays)
}

func ChoiceDue(decideBy, ruleDay, crewStartsOn, today string) bool {
	return DecisionDue(decideBy, today) || DecisionDue(ruleDay, today) || OrderDue(crewStartsOn, "", today)
}

func NextDay(day string) string {
	return dayAfter(day, 1)
}

func dayAfter(day string, days int) string {
	parsed, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return parsed.AddDate(0, 0, days).Format(time.DateOnly)
}
