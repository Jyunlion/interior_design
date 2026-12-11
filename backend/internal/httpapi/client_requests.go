package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerClientRequests(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/client-requests":    a.listClientRequests,
		"POST /api/client-requests/{id}/convert": a.convertClientRequest,
		"POST /api/client-requests/{id}/decline": a.declineClientRequest,
		"POST /api/client-requests/{id}/reopen":  a.reopenClientRequest,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/requests", a.limitShareWrite(a.submitClientRequest))
}

func (a *api) listClientRequests(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	requests, err := a.store.ListClientRequests(r.Context(), id)
	respond(w, http.StatusOK, requests, err)
}

func (a *api) convertClientRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	request, err := a.store.ConvertClientRequest(r.Context(), id)
	respond(w, http.StatusOK, request, err)
}

func (a *api) declineClientRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientRequestReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	request, err := a.store.DeclineClientRequest(r.Context(), id, input)
	respond(w, http.StatusOK, request, err)
}

func (a *api) submitClientRequest(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, store.Case.CanRequestChange, "完工驗收後請改用報修")
	if !ok {
		return
	}
	var input store.ClientRequestInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.CreateClientRequest(r.Context(), link.CaseID, input, requester(r, input.Name)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

func (a *api) reopenClientRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	request, err := a.store.ReopenClientRequest(r.Context(), id)
	respond(w, http.StatusOK, request, err)
}
