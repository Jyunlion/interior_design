package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCaseKeys(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/keys":                     a.listCaseKeys,
		"POST /api/cases/{id}/keys":                    a.addCaseKey,
		"PUT /api/keys/{id}":                           a.updateCaseKey,
		"DELETE /api/keys/{id}":                        a.deleteCaseKey,
		"POST /api/keys/{id}/moves":                    a.moveCaseKey,
		"DELETE /api/key-moves/{id}":                   a.undoKeyMove,
		"POST /api/cases/{id}/key-handovers":           a.prepareKeyHandover,
		"POST /api/cases/{id}/key-handovers/received":  closeKeyHandover(a.store.ReceiveKeyHandover),
		"POST /api/cases/{id}/key-handovers/cancelled": closeKeyHandover(a.store.CancelKeyHandover),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listCaseKeys(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	keys, err := a.store.CaseKeys(r.Context(), id)
	respond(w, http.StatusOK, keys, err)
}

func (a *api) addCaseKey(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	var input store.CaseKeyInput
	if !ok || !decodeJSON(w, r, &input) {
		return
	}
	keys, err := a.store.AddCaseKey(r.Context(), id, input)
	respond(w, http.StatusCreated, keys, err)
}

func (a *api) updateCaseKey(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	var input store.CaseKeyDetails
	if !ok || !decodeJSON(w, r, &input) {
		return
	}
	keys, err := a.store.UpdateCaseKey(r.Context(), id, input)
	respond(w, http.StatusOK, keys, err)
}

func (a *api) deleteCaseKey(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	keys, err := a.store.DeleteCaseKey(r.Context(), id)
	respond(w, http.StatusOK, keys, err)
}

func (a *api) moveCaseKey(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	var input store.KeyMoveInput
	if !ok || !decodeJSON(w, r, &input) {
		return
	}
	keys, err := a.store.MoveCaseKey(r.Context(), id, input)
	respond(w, http.StatusCreated, keys, err)
}

func (a *api) undoKeyMove(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	keys, err := a.store.UndoKeyMove(r.Context(), id)
	respond(w, http.StatusOK, keys, err)
}

func (a *api) prepareKeyHandover(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	var input store.KeyHandoverInput
	if !ok || !decodeJSON(w, r, &input) {
		return
	}
	keys, err := a.store.PrepareKeyHandover(r.Context(), id, input)
	respond(w, http.StatusCreated, keys, err)
}

func closeKeyHandover(closeWaiting func(context.Context, int64, store.KeyHandoverIDs) ([]store.CaseKey, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		var input store.KeyHandoverIDs
		if !ok || !decodeJSON(w, r, &input) {
			return
		}
		keys, err := closeWaiting(r.Context(), id, input)
		respond(w, http.StatusOK, keys, err)
	}
}
