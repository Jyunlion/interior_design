package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerDrawingSet(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/cases/{id}/drawing-set", a.requireDesigner(a.drawingSet))
	mux.HandleFunc("PUT /api/cases/{id}/drawing-set/sheet", a.requireDesigner(changeDrawingSet(a.store.SkipDrawingSheet)))
	mux.HandleFunc("PUT /api/cases/{id}/drawing-set/pick", a.requireDesigner(changeDrawingSet(a.store.PickDrawingSheet)))
	mux.HandleFunc("PUT /api/cases/{id}/drawing-set/reminder", a.requireDesigner(changeDrawingSet(a.store.SetDrawingReminder)))
}

func (a *api) drawingSet(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	set, err := a.store.DrawingSet(r.Context(), id)
	respond(w, http.StatusOK, set, err)
}

func changeDrawingSet[Input any](change func(context.Context, int64, Input) (store.DrawingSet, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var input Input
		if decodeJSON(w, r, &input) {
			set, err := change(r.Context(), id, input)
			respond(w, http.StatusOK, set, err)
		}
	}
}
