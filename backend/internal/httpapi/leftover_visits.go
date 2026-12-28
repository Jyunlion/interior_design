package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerLeftoverVisits(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/leftover-visits":           a.getLeftoverVisits,
		"POST /api/cases/{id}/leftover-visits/call-off": a.changeLeftoverVisits(a.store.CallOffVisits),
		"POST /api/cases/{id}/leftover-visits/undo":     a.changeLeftoverVisits(a.store.UndoCallOffVisits),
		"POST /api/cases/{id}/leftover-visits/told":     a.changeLeftoverVisits(a.store.RecordVisitsToldOff),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) getLeftoverVisits(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	visits, err := a.store.LeftoverVisits(r.Context(), id)
	respond(w, http.StatusOK, visits, err)
}

func (a *api) changeLeftoverVisits(change func(context.Context, int64, store.VisitsCalledOffInput) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var input store.VisitsCalledOffInput
		if !decodeJSON(w, r, &input) {
			return
		}
		if err := change(r.Context(), id, input); err != nil {
			writeStoreError(w, err)
			return
		}
		visits, err := a.store.LeftoverVisits(r.Context(), id)
		respond(w, http.StatusOK, visits, err)
	}
}
