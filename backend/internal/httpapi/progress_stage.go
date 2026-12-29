package httpapi

import (
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type stagePhase string

const (
	stageNotStarted stagePhase = "not_started"
	stageWorking    stagePhase = "working"
	stageFinished   stagePhase = "finished"
	stageAccepted   stagePhase = "accepted"

	stageUnscheduled stagePhase = "unscheduled"
)

type shareStage struct {
	Phase        stagePhase          `json:"phase"`
	StartsOn     string              `json:"startsOn,omitempty"`
	FirstEntryOn string              `json:"firstEntryOn,omitempty"`
	Current      []shareScheduleItem `json:"current"`
	Next         []shareScheduleItem `json:"next"`
	Checking     []string            `json:"checking,omitempty"`
	Percent      *int                `json:"percent,omitempty"`

	Design clientDesignStage `json:"design,omitempty"`
}

func progressStage(c store.Case, assignments []store.CrewAssignment, scope store.ConstructionScope, contractSigned bool, today string) *shareStage {
	stage := &shareStage{Current: []shareScheduleItem{}, Next: []shareScheduleItem{}}
	if c.AcceptedAt != nil {
		stage.Phase = stageAccepted
		return stage
	}
	if len(assignments) == 0 {
		if scope.FinishedAt != nil {
			stage.Phase = stageFinished
			return stage
		}
		if c.StartOn > today {
			stage.Phase, stage.StartsOn = stageNotStarted, c.StartOn
			return stage
		}
		return nil
	}
	reported := 0
	nextStart := ""
	for _, assignment := range assignments {
		if scope.DeclaredDone(assignment) {
			reported++
			continue
		}
		if assignment.DoneAt == nil && !assignment.HasWorkingDay() {
			continue
		}
		if assignment.DoneAt != nil {
			reported++
			if assignment.DoneConfirmedAt == nil && !slices.Contains(stage.Checking, assignment.Trade) {
				stage.Checking = append(stage.Checking, assignment.Trade)
			}
			continue
		}
		item := shareScheduleItem{Trade: assignment.Trade, StartsOn: assignment.StartsOn, EndsOn: assignment.EndsOn}
		switch {
		case assignment.StartsOn <= today && today <= assignment.EndsOn:
			stage.Current = append(stage.Current, item)
		case assignment.StartsOn > today && (nextStart == "" || assignment.StartsOn < nextStart):
			nextStart = assignment.StartsOn
			stage.Next = []shareScheduleItem{item}
		case assignment.StartsOn > today && assignment.StartsOn == nextStart:
			stage.Next = append(stage.Next, item)
		}
	}
	if reported == len(assignments) && len(stage.Checking) == 0 {
		stage.Phase = stageFinished
		if len(scope.UnscheduledTrades) > 0 {
			stage.Phase = stageUnscheduled
		}
		return stage
	}
	if reported == 0 && !scope.Began && len(stage.Current) == 0 && earliestStart(assignments) > today {
		stage.Phase, stage.FirstEntryOn = stageNotStarted, nextStart
		if c.StartOn > today {
			stage.StartsOn = c.StartOn
		}
		stage.Next = []shareScheduleItem{}
		return stage
	}
	stage.Phase = stageWorking
	if contractSigned && len(scope.UnscheduledTrades) == 0 {
		percent := confirmedDayPercent(assignments, scope)
		stage.Percent = &percent
	}
	return stage
}

func confirmedDayPercent(assignments []store.CrewAssignment, scope store.ConstructionScope) int {
	total, done := 0, 0
	for _, assignment := range assignments {
		days := scheduledDays(assignment.StartsOn, assignment.EndsOn)
		total += days
		if scope.DeclaredDone(assignment) || (assignment.DoneAt != nil && assignment.DoneConfirmedAt != nil) {
			done += days
		}
	}
	if total == 0 {
		return 0
	}
	return done * 100 / total
}

func scheduledDays(startsOn, endsOn string) int {
	start, errStart := time.Parse(time.DateOnly, startsOn)
	end, errEnd := time.Parse(time.DateOnly, endsOn)
	if errStart != nil || errEnd != nil || end.Before(start) {
		return 1
	}
	return int(end.Sub(start).Hours()/24) + 1
}

func earliestStart(assignments []store.CrewAssignment) string {
	earliest := assignments[0].StartsOn
	for _, assignment := range assignments[1:] {
		earliest = min(earliest, assignment.StartsOn)
	}
	return earliest
}
