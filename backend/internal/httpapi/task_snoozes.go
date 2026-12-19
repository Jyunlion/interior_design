package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerTaskSnoozes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/task-snoozes", a.requireDesigner(a.listTaskSnoozes))
	mux.HandleFunc("PUT /api/task-snoozes", a.requireDesigner(a.snoozeTask))
	mux.HandleFunc("POST /api/task-snoozes/clear", a.requireDesigner(a.clearTaskSnooze))
}

func (a *api) listTaskSnoozes(w http.ResponseWriter, r *http.Request) {
	snoozes, err := a.store.ListTaskSnoozes(r.Context())
	respond(w, http.StatusOK, snoozes, err)
}

func (a *api) snoozeTask(w http.ResponseWriter, r *http.Request) {
	var input store.TaskSnoozeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SnoozeTask(r.Context(), input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) clearTaskSnooze(w http.ResponseWriter, r *http.Request) {
	var input store.TaskSnoozeClearInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.ClearTaskSnooze(r.Context(), input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
