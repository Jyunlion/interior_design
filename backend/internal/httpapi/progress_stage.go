package httpapi

import (
	"context"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type stagePhase string

const (
	stageNotStarted stagePhase = "not_started"
	stageWorking    stagePhase = "working"
	stageFinished   stagePhase = "finished"
	stageAccepted   stagePhase = "accepted"
)

type shareStage struct {
	Phase        stagePhase          `json:"phase"`
	StartsOn     string              `json:"startsOn,omitempty"`
	FirstEntryOn string              `json:"firstEntryOn,omitempty"`
	Current      []shareScheduleItem `json:"current"`
	Next         []shareScheduleItem `json:"next"`
	Percent      int                 `json:"percent"`
}

func progressStage(c store.Case, assignments []store.CrewAssignment, today string) *shareStage {
	stage := &shareStage{Current: []shareScheduleItem{}, Next: []shareScheduleItem{}}
	if c.AcceptedAt != nil {
		stage.Phase, stage.Percent = stageAccepted, 100
		return stage
	}
	if len(assignments) == 0 {
		if c.StartOn > today {
			stage.Phase, stage.StartsOn = stageNotStarted, c.StartOn
			return stage
		}
		return nil
	}
	stage.Percent = completedDayPercent(assignments)
	if stage.Percent == 100 {
		stage.Phase = stageFinished
		return stage
	}
	nextStart := ""
	for _, assignment := range assignments {
		if assignment.DoneAt != nil {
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
	stage.Phase = stageWorking
	if stage.Percent == 0 && len(stage.Current) == 0 && earliestStart(assignments) > today {
		stage.Phase, stage.FirstEntryOn = stageNotStarted, earliestStart(assignments)
		if c.StartOn > today {
			stage.StartsOn = c.StartOn
		}
		stage.Next = []shareScheduleItem{}
	}
	return stage
}

func (a *api) designerCaseStage(ctx context.Context, c store.Case) (*shareStage, error) {
	assignments, err := a.store.ListCaseSchedule(ctx, c.ID)
	if err != nil {
		return nil, err
	}
	return progressStage(c, assignments, a.store.Now().In(taipei).Format(time.DateOnly)), nil
}

func completedDayPercent(assignments []store.CrewAssignment) int {
	total, done := 0, 0
	for _, assignment := range assignments {
		days := scheduledDays(assignment.StartsOn, assignment.EndsOn)
		total += days
		if assignment.DoneAt != nil {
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
