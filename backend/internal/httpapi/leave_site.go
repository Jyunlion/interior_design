package httpapi

import (
	"net/http"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareLeave struct {
	store.LeaveOffer
	Alone  bool              `json:"alone,omitempty"`
	Answer *shareLeaveAnswer `json:"answer,omitempty"`
}

type shareLeaveAnswer struct {
	By   string    `json:"by"`
	At   time.Time `json:"at"`
	Last bool      `json:"last"`
}

func (a *api) registerLeaveSite(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/leave-checks", a.requireDesigner(a.listLeaveChecks))
	mux.HandleFunc("PUT /api/leave-checks", a.requireDesigner(a.replaceLeaveChecks))
	mux.HandleFunc("DELETE /api/leave-checks", a.requireDesigner(a.resetLeaveChecks))
	mux.HandleFunc("PUT /api/cases/{id}/leave-check", a.requireDesigner(a.checkSiteMyself))
	mux.HandleFunc("DELETE /api/cases/{id}/leave-check", a.requireDesigner(a.forgetMySiteCheck))
	mux.HandleFunc("POST /api/share/{token}/leave", a.limitShareWrite(a.leaveSite))
	mux.HandleFunc("POST /api/share/{token}/arrived", a.limitShareWrite(a.arriveOnSite))
}

func (a *api) listLeaveChecks(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ListLeaveChecks(r.Context())
	respondTemplates(w, lists, err, viewLeaveCheck)
}

func (a *api) replaceLeaveChecks(w http.ResponseWriter, r *http.Request) {
	var request workStandardsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	lists, err := a.store.ReplaceLeaveChecks(r.Context(), request.Lists)
	respondTemplates(w, lists, err, viewLeaveCheck)
}

func (a *api) resetLeaveChecks(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ResetLeaveChecks(r.Context())
	respondTemplates(w, lists, err, viewLeaveCheck)
}

func (a *api) checkSiteMyself(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	respondNoContent(w, a.store.CheckSiteMyself(r.Context(), id))
}

func (a *api) forgetMySiteCheck(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	respondNoContent(w, a.store.ForgetMySiteCheck(r.Context(), id))
}

func leavesAlone(self store.CrewAssignment, schedule []store.CrewAssignment, left []int64, day string) bool {
	return !slices.ContainsFunc(schedule, func(other store.CrewAssignment) bool {
		sameCrew := self.CrewName != "" && self.CrewName == other.CrewName
		return other.ID != self.ID && !sameCrew && !slices.Contains(left, other.ID) && other.OnSiteOn(day)
	})
}

func shareLeaveOf(self store.CrewAssignment, schedule []store.CrewAssignment, state store.CrewLeaveState, day string) *shareLeave {
	if !self.AsksLeaveOn(day) {
		return nil
	}
	offer := store.NewLeaveOffer(state.Checks, self.Trade)
	if offer == nil {
		return nil
	}
	shared := &shareLeave{LeaveOffer: *offer, Alone: leavesAlone(self, schedule, state.Left, day)}
	if own := state.Own; own != nil {
		shared.Answer = &shareLeaveAnswer{By: own.By, At: own.At, Last: own.Last}
	}
	return shared
}

func (a *api) leaveSite(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.LeaveInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.LeaveSite(r.Context(), assignment, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) arriveOnSite(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	if err := a.store.ArriveOnSite(r.Context(), assignment); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
