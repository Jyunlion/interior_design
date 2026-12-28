package httpapi

import (
	"sort"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const crewNeighborWindowDays = 30

type crewNeighborStatus string

const (
	crewNeighborDone      crewNeighborStatus = "done"
	crewNeighborRework    crewNeighborStatus = "rework"
	crewNeighborConfirmed crewNeighborStatus = "confirmed"
	crewNeighborPending   crewNeighborStatus = "pending"
)

type shareCrewNeighbor struct {
	Trade    string             `json:"trade"`
	StartsOn string             `json:"startsOn"`
	EndsOn   string             `json:"endsOn"`
	Status   crewNeighborStatus `json:"status"`
	Previous bool               `json:"previous"`

	SundayWork bool `json:"sundayWork,omitempty"`
}

func crewNeighbors(self store.CrewAssignment, schedule []store.CrewAssignment) []shareCrewNeighbor {
	from, to := shiftDay(self.StartsOn, -crewNeighborWindowDays), shiftDay(self.EndsOn, crewNeighborWindowDays)
	nearby := []store.CrewAssignment{}
	for _, other := range schedule {
		if other.ID == self.ID || other.CaseID != self.CaseID || other.EndsOn < from || other.StartsOn > to {
			continue
		}
		nearby = append(nearby, other)
	}
	sort.SliceStable(nearby, func(i, j int) bool { return scheduledBefore(nearby[i], nearby[j]) })
	previous := previousTradeIndex(self, nearby)
	neighbors := make([]shareCrewNeighbor, len(nearby))
	for i, other := range nearby {
		neighbors[i] = shareCrewNeighbor{
			Trade: other.Trade, StartsOn: other.StartsOn, EndsOn: other.EndsOn,
			Status: neighborStatus(other), Previous: i == previous, SundayWork: other.SundayWork,
		}
	}
	return neighbors
}

func previousTradeIndex(self store.CrewAssignment, nearby []store.CrewAssignment) int {
	best := -1
	for i, other := range nearby {
		if other.EndsOn > self.StartsOn || other.StartsOn >= self.StartsOn {
			continue
		}
		if best < 0 || other.EndsOn >= nearby[best].EndsOn {
			best = i
		}
	}
	return best
}

func scheduledBefore(a, b store.CrewAssignment) bool {
	if a.StartsOn != b.StartsOn {
		return a.StartsOn < b.StartsOn
	}
	if a.EndsOn != b.EndsOn {
		return a.EndsOn < b.EndsOn
	}
	return a.ID < b.ID
}

type nextTradeNotice struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName"`
	StartsOn     string `json:"startsOn"`
	DoneTrade    string `json:"doneTrade"`
	DoneOn       string `json:"doneOn"`

	DoneAssignmentID int64                    `json:"doneAssignmentId"`
	DoneCrewName     string                   `json:"doneCrewName"`
	PhotosMissing    []store.MissingPhotoItem `json:"photosMissing,omitempty"`
	CoverHolds       []store.CoverHold        `json:"coverHolds,omitempty"`
}

func nextTrade(done store.CrewAssignment, schedule []store.CrewAssignment) *nextTradeNotice {
	if done.DoneAt == nil || done.ReworkOpen() {
		return nil
	}
	finishedOn := finishedDay(done)
	var next *store.CrewAssignment
	for i, other := range schedule {
		if other.ID == done.ID || other.CaseID != done.CaseID || other.DoneAt != nil ||
			other.StartsOn < finishedOn || other.EndsOn <= finishedOn {
			continue
		}
		if next == nil || scheduledBefore(other, *next) {
			next = &schedule[i]
		}
	}
	if next == nil {
		return nil
	}
	return &nextTradeNotice{
		AssignmentID: next.ID, Trade: next.Trade, CrewName: next.CrewName, StartsOn: next.StartsOn,
		DoneTrade: done.Trade, DoneOn: done.DoneAt.In(taipei).Format(time.DateOnly),
		DoneAssignmentID: done.ID, DoneCrewName: done.CrewName, PhotosMissing: done.MissingPhotoItems(), CoverHolds: next.CoverHolds,
	}
}

func finishedDay(done store.CrewAssignment) string {
	return max(done.StartsOn, min(done.EndsOn, done.DoneAt.In(taipei).Format(time.DateOnly)))
}

func neighborStatus(assignment store.CrewAssignment) crewNeighborStatus {
	switch {
	case assignment.ReworkOpen():
		return crewNeighborRework
	case assignment.DoneAt != nil:
		return crewNeighborDone
	case assignment.ConfirmedAt != nil:
		return crewNeighborConfirmed
	default:
		return crewNeighborPending
	}
}

func shiftDay(isoDate string, days int) string {
	day, err := time.Parse(time.DateOnly, isoDate)
	if err != nil {
		return isoDate
	}
	return day.AddDate(0, 0, days).Format(time.DateOnly)
}
