package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerAwayPeriods(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/away-periods":            a.listAwayPeriods,
		"POST /api/away-periods":           a.createAwayPeriod,
		"GET /api/away-periods/{id}":       listAction(a.store.AwayPlan),
		"PUT /api/away-periods/{id}":       listInput(a.store.UpdateAwayPeriod),
		"DELETE /api/away-periods/{id}":    a.deleteAwayPeriod,
		"POST /api/away-periods/{id}/sent": listInput(a.store.RecordAwaySent),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listAwayPeriods(w http.ResponseWriter, r *http.Request) {
	periods, err := a.store.ListAwayPeriods(r.Context())
	respond(w, http.StatusOK, periods, err)
}

func (a *api) createAwayPeriod(w http.ResponseWriter, r *http.Request) {
	var input store.AwayPeriodInput
	if !decodeJSON(w, r, &input) {
		return
	}
	period, err := a.store.CreateAwayPeriod(r.Context(), input)
	respond(w, http.StatusCreated, period, err)
}

func (a *api) deleteAwayPeriod(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteAwayPeriod(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
