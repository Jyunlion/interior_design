package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerPunch(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/punch-items":          a.listPunchItems,
		"POST /api/cases/{id}/punch-items":         a.createPunchItem,
		"PUT /api/punch-items/{id}":                a.updatePunchItem,
		"POST /api/punch-items/{id}/fixed":         a.markPunchItemFixed,
		"POST /api/punch-items/{id}/reopen":        a.reopenPunchItem,
		"DELETE /api/punch-items/{id}":             a.deletePunchItem,
		"POST /api/cases/{id}/acceptance-link":     a.acceptanceLink,
		"POST /api/cases/{id}/acceptance-reminded": a.recordAcceptanceReminder,
		"POST /api/cases/{id}/punch-dispatch":      a.dispatchPunchTrade,
		"GET /api/cases/{id}/punch-rooms":          a.listPunchRooms,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listPunchItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	items, err := a.store.ListPunchItems(r.Context(), id)
	respond(w, http.StatusOK, items, err)
}

func (a *api) listPunchRooms(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	rooms, err := a.store.PunchRooms(r.Context(), id)
	respond(w, http.StatusOK, rooms, err)
}

func (a *api) createPunchItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PunchItemInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.CreatePunchItem(r.Context(), id, input)
	respond(w, http.StatusCreated, item, err)
}

func (a *api) updatePunchItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PunchItemInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.UpdatePunchItem(r.Context(), id, input)
	respond(w, http.StatusOK, item, err)
}

func (a *api) markPunchItemFixed(w http.ResponseWriter, r *http.Request) {
	a.setPunchItemFixed(w, r, true)
}

func (a *api) reopenPunchItem(w http.ResponseWriter, r *http.Request) {
	a.setPunchItemFixed(w, r, false)
}

func (a *api) setPunchItemFixed(w http.ResponseWriter, r *http.Request, fixed bool) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	item, err := a.store.SetPunchItemFixed(r.Context(), id, fixed)
	respond(w, http.StatusOK, item, err)
}

func (a *api) deletePunchItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeletePunchItem(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) acceptanceLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if _, err := a.store.GetCase(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	token, err := a.store.EnsureShareLink(r.Context(), id, store.ShareAcceptance, id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) recordAcceptanceReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	reminder, err := a.store.RecordAcceptanceReminder(r.Context(), id)
	respond(w, http.StatusOK, reminder, err)
}
