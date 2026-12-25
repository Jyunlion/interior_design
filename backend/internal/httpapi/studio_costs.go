package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) listStudioCosts(w http.ResponseWriter, r *http.Request) {
	costs, err := a.store.StudioCosts(r.Context())
	respond(w, http.StatusOK, costs, err)
}

func (a *api) createStudioCost(w http.ResponseWriter, r *http.Request) {
	var input store.StudioCostInput
	if !decodeJSON(w, r, &input) {
		return
	}
	costs, err := a.store.CreateStudioCost(r.Context(), input)
	respond(w, http.StatusCreated, costs, err)
}

func (a *api) setStudioCostMonth(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.StudioCostMonthInput
	if !decodeJSON(w, r, &input) {
		return
	}
	costs, err := a.store.SetStudioCostMonth(r.Context(), id, r.PathValue("month"), input)
	respond(w, http.StatusOK, costs, err)
}
