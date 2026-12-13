package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type measurementsRequest struct {
	Items []store.MeasurementInput `json:"items"`
}

func (a *api) registerMeasurements(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/measurements": a.listMeasurements,
		"PUT /api/cases/{id}/measurements": a.replaceMeasurements,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listMeasurements(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	items, err := a.store.ListMeasurements(r.Context(), id)
	respond(w, http.StatusOK, items, err)
}

func (a *api) replaceMeasurements(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request measurementsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	items, err := a.store.ReplaceMeasurements(r.Context(), id, request.Items)
	respond(w, http.StatusOK, items, err)
}
