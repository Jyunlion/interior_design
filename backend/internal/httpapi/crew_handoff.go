package httpapi

import (
	"context"
	"net/http"
	"slices"
	"sort"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const maxCrewHandoffsShown = 5

type shareCrewHandoff struct {
	Trade    string  `json:"trade"`
	CrewName string  `json:"crewName"`
	DoneOn   string  `json:"doneOn"`
	Note     string  `json:"note"`
	PhotoIDs []int64 `json:"photoIds"`
}

type shareOwnHandoff struct {
	Note     string  `json:"note"`
	PhotoIDs []int64 `json:"photoIds"`
}

func ownHandoff(assignment store.CrewAssignment) *shareOwnHandoff {
	if assignment.Handoff == nil {
		return nil
	}
	return &shareOwnHandoff{Note: assignment.Handoff.Note, PhotoIDs: assignment.Handoff.PhotoIDs}
}

func handsOffTo(from, to store.CrewAssignment) bool {
	if from.ID == to.ID || from.CaseID != to.CaseID || from.DoneAt == nil || from.Handoff == nil || from.Handoff.HiddenAt != nil {
		return false
	}
	return to.StartsOn >= from.EndsOn || to.StartsOn > from.StartsOn
}

func previousHandoffs(self store.CrewAssignment, schedule []store.CrewAssignment) []shareCrewHandoff {
	earlier := []store.CrewAssignment{}
	for _, other := range schedule {
		if handsOffTo(other, self) {
			earlier = append(earlier, other)
		}
	}
	sort.SliceStable(earlier, func(i, j int) bool {
		if earlier[i].EndsOn != earlier[j].EndsOn {
			return earlier[i].EndsOn > earlier[j].EndsOn
		}
		return earlier[i].DoneAt.After(*earlier[j].DoneAt)
	})
	handoffs := []shareCrewHandoff{}
	for _, other := range earlier[:min(len(earlier), maxCrewHandoffsShown)] {
		handoffs = append(handoffs, shareCrewHandoff{
			Trade: other.Trade, CrewName: other.CrewName, DoneOn: other.DoneAt.In(taipei).Format(time.DateOnly),
			Note: other.Handoff.Note, PhotoIDs: other.Handoff.PhotoIDs,
		})
	}
	return handoffs
}

func (a *api) crewHandoffPhotoVisible(ctx context.Context, link store.ShareLink, photo store.Photo) bool {
	if photo.CrewHandoffID == nil || photo.CaseID != link.CaseID {
		return false
	}
	if *photo.CrewHandoffID == link.TargetID {
		return true
	}
	self, err := a.store.GetCrewAssignment(ctx, link.TargetID)
	if err != nil || self.CaseID != link.CaseID {
		return false
	}
	from, err := a.store.GetCrewAssignment(ctx, *photo.CrewHandoffID)
	return err == nil && handsOffTo(from, self) && slices.Contains(from.Handoff.PhotoIDs, photo.ID)
}

func (a *api) setCrewHandoffHidden(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewHandoffHiddenInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.SetCrewHandoffHidden(r.Context(), id, input)
	respond(w, http.StatusOK, assignment, err)
}
