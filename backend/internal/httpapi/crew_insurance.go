package httpapi

import (
	"context"
	"errors"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCrewInsurance(mux *http.ServeMux) {
	mux.HandleFunc("PUT /api/crew-contacts/{id}/insurance", a.requireDesigner(a.setCrewInsurance))
	mux.HandleFunc("POST /api/share/{token}/insurance", a.limitShareWrite(a.crewSetsInsurance))
}

func (a *api) setCrewInsurance(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewInsuranceInput
	if !decodeJSON(w, r, &input) {
		return
	}
	contact, err := a.store.SetCrewInsurance(r.Context(), id, input)
	respond(w, http.StatusOK, contact, err)
}

func (a *api) crewSetsInsurance(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	token := r.PathValue("token")
	exists, err := a.store.CrewScheduleExists(r.Context(), token)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if !exists {
		writeScheduleLinkGone(w)
		return
	}
	var input store.CrewInsuranceInput
	if !decodeJSON(w, r, &input) {
		return
	}
	err = a.store.SetCrewInsuranceByScheduleToken(r.Context(), token, input)
	if errors.Is(err, store.ErrNotFound) {
		writeScheduleLinkGone(w)
		return
	}
	if err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildCrewScheduleView(r.Context(), token)
	respond(w, http.StatusOK, view, err)
}

type scheduledCrew struct {
	store.CrewAssignment
	Insurance *store.CrewAssignmentInsurance `json:"insurance,omitempty"`
}

func (a *api) crewInsuranceOf(ctx context.Context, assignments []store.CrewAssignment) (map[int64]store.CrewAssignmentInsurance, error) {
	ids := make([]int64, len(assignments))
	for i, assignment := range assignments {
		ids[i] = assignment.ID
	}
	return a.store.CrewInsuranceByAssignment(ctx, ids)
}

func insuranceFor(found map[int64]store.CrewAssignmentInsurance, id int64) *store.CrewAssignmentInsurance {
	if insurance, ok := found[id]; ok {
		return &insurance
	}
	return nil
}

func (a *api) withCrewInsurance(ctx context.Context, assignments []store.CrewAssignment) ([]scheduledCrew, error) {
	found, err := a.crewInsuranceOf(ctx, assignments)
	if err != nil {
		return nil, err
	}
	entries := make([]scheduledCrew, len(assignments))
	for i, assignment := range assignments {
		entries[i] = scheduledCrew{CrewAssignment: assignment, Insurance: insuranceFor(found, assignment.ID)}
	}
	return entries, nil
}

func writeScheduleLinkGone(w http.ResponseWriter) {
	writeError(w, http.StatusNotFound, "link_not_found", "連結已失效，請向設計師索取新連結")
}
