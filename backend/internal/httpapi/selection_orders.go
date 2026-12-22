package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type createdSelectionOrders struct {
	Orders []store.MaterialOrder `json:"orders"`
}

func (a *api) listSelectionOrders(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	orders, err := a.store.SelectionOrders(r.Context(), id)
	respond(w, http.StatusOK, orders, err)
}

func (a *api) createSelectionOrders(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionOrdersInput
	if !decodeJSON(w, r, &input) {
		return
	}
	orders, err := a.store.CreateSelectionOrders(r.Context(), id, input)
	respond(w, http.StatusCreated, createdSelectionOrders{Orders: orders}, err)
}

func (a *api) setSelectionsCrewSupplied(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionCrewSuppliedInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SetSelectionsCrewSupplied(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) setSelectionLeadDays(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionLeadDaysInput
	if !decodeJSON(w, r, &input) {
		return
	}
	material, err := a.store.SetSelectionLeadDays(r.Context(), id, input)
	respond(w, http.StatusOK, material, err)
}
