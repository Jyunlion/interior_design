package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) setCrewDoneConfirmed(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewDoneConfirmInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.SetCrewDoneConfirmed(r.Context(), id, input)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) requestCrewRework(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewReworkInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.RequestCrewRework(r.Context(), id, input)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) reportCrewReworkDone(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewReworkDoneInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReportCrewReworkDone(r.Context(), assignment.ID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
