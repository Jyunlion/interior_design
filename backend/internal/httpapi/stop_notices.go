package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerStopNotices(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/stop-notices":            a.listStopNotices,
		"POST /api/stop-notices":           a.createStopNotice,
		"PUT /api/stop-notices/{id}":       a.updateStopNotice,
		"DELETE /api/stop-notices/{id}":    a.deleteStopNotice,
		"POST /api/stop-notices/{id}/sent": a.recordStopNoticeSent,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listStopNotices(w http.ResponseWriter, r *http.Request) {
	notices, err := a.store.ListStopNotices(r.Context())
	respond(w, http.StatusOK, notices, err)
}

func (a *api) createStopNotice(w http.ResponseWriter, r *http.Request) {
	var input store.StopNoticeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	notice, err := a.store.CreateStopNotice(r.Context(), input)
	respond(w, http.StatusCreated, notice, err)
}

func (a *api) updateStopNotice(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.StopNoticeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	notice, err := a.store.UpdateStopNotice(r.Context(), id, input)
	respond(w, http.StatusOK, notice, err)
}

func (a *api) deleteStopNotice(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteStopNotice(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) recordStopNoticeSent(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.StopNoticeSentInput
	if !decodeJSON(w, r, &input) {
		return
	}
	notice, err := a.store.RecordStopNoticeSent(r.Context(), id, input)
	respond(w, http.StatusOK, notice, err)
}
