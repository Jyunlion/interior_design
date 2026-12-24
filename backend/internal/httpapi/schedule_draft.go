package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) scheduleDraft(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	draft, err := a.store.ScheduleDraft(r.Context(), id)
	respond(w, http.StatusOK, draft, err)
}

func (a *api) createScheduleDraft(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ScheduleDraftInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.CreateScheduleDraft(r.Context(), id, input)
	respond(w, http.StatusCreated, result, err)
}

func (a *api) deleteScheduleDraft(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteScheduleDraft(r.Context(), id, r.PathValue("key")); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
