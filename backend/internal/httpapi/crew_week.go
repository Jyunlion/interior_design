package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) crewWeek(w http.ResponseWriter, r *http.Request) {
	week, err := a.store.CrewWeek(r.Context(), r.URL.Query().Get("from"))
	respond(w, http.StatusOK, week, err)
}

func (a *api) ensureCrewWeekLinks(w http.ResponseWriter, r *http.Request) {
	var input store.CrewWeekLinksInput
	if !decodeJSON(w, r, &input) {
		return
	}
	week, err := a.store.EnsureCrewWeekLinks(r.Context(), input)
	respond(w, http.StatusOK, week, err)
}

func (a *api) recordCrewDatesTold(w http.ResponseWriter, r *http.Request) {
	var input store.CrewDatesToldInput
	if !decodeJSON(w, r, &input) {
		return
	}
	told, err := a.store.RecordCrewDatesTold(r.Context(), input)
	respond(w, http.StatusOK, told, err)
}

func (a *api) forgetCrewDatesTold(w http.ResponseWriter, r *http.Request) {
	var input store.CrewDatesUntoldInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.ForgetCrewDatesTold(r.Context(), input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
