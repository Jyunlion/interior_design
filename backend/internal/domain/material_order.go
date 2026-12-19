package domain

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
