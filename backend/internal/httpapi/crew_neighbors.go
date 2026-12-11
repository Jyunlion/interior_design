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
	crewNeighborConfirmed crewNeighborStatus = "confirmed"
	crewNeighborPending   crewNeighborStatus = "pending"
)

type shareCrewNeighbor struct {
	Trade    string             `json:"trade"`
	StartsOn string             `json:"startsOn"`
	EndsOn   string             `json:"endsOn"`
	Status   crewNeighborStatus `json:"status"`
	Previous bool               `json:"previous"`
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
	sort.SliceStable(nearby, func(i, j int) bool {
		if nearby[i].StartsOn != nearby[j].StartsOn {
			return nearby[i].StartsOn < nearby[j].StartsOn
		}
		if nearby[i].EndsOn != nearby[j].EndsOn {
			return nearby[i].EndsOn < nearby[j].EndsOn
		}
		return nearby[i].ID < nearby[j].ID
	})
	previous := previousTradeIndex(self, nearby)
	neighbors := make([]shareCrewNeighbor, len(nearby))
	for i, other := range nearby {
		neighbors[i] = shareCrewNeighbor{
			Trade: other.Trade, StartsOn: other.StartsOn, EndsOn: other.EndsOn,
			Status: neighborStatus(other), Previous: i == previous,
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

func neighborStatus(assignment store.CrewAssignment) crewNeighborStatus {
	switch {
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
