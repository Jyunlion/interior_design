package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseMaterialOrders struct {
	Orders []store.MaterialOrder `json:"orders"`
	Trades []tradeStart          `json:"trades"`
}

func (a *api) registerMaterialOrders(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/material-orders":               a.listOpenMaterialOrders,
		"GET /api/cases/{id}/material-orders":    a.listMaterialOrders,
		"POST /api/cases/{id}/material-orders":   a.createMaterialOrder,
		"GET /api/site-materials":                a.listSiteMaterials,
		"PUT /api/material-orders/asked":         a.setMaterialOrdersAsked,
		"PUT /api/material-orders/{id}":          a.updateMaterialOrder,
		"POST /api/material-orders/{id}/arrived": a.markMaterialOrderArrived,
		"POST /api/material-orders/{id}/reopen":  a.reopenMaterialOrder,
		"DELETE /api/material-orders/{id}":       a.deleteMaterialOrder,
		"POST /api/material-orders/{id}/expense": a.createMaterialOrderExpense,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listMaterialOrders(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	orders, err := a.store.ListMaterialOrders(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	schedule, err := a.store.AssignmentsOfCases(r.Context(), []int64{id})
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, caseMaterialOrders{Orders: orders, Trades: firstTradeStarts(schedule)})
}

type openMaterialOrders struct {
	Orders []store.OpenMaterialOrder `json:"orders"`
}

func (a *api) listOpenMaterialOrders(w http.ResponseWriter, r *http.Request) {
	orders, err := a.store.OpenMaterialOrders(r.Context())
	respond(w, http.StatusOK, openMaterialOrders{Orders: orders}, err)
}

func (a *api) listSiteMaterials(w http.ResponseWriter, r *http.Request) {
	materials, err := a.store.SiteMaterials(r.Context())
	respond(w, http.StatusOK, materials, err)
}

type askedMaterialOrders struct {
	Orders []store.MaterialOrder `json:"orders"`
}

func (a *api) setMaterialOrdersAsked(w http.ResponseWriter, r *http.Request) {
	var input store.MaterialOrdersAskedInput
	if !decodeJSON(w, r, &input) {
		return
	}
	orders, err := a.store.SetMaterialOrdersAsked(r.Context(), input)
	respond(w, http.StatusOK, askedMaterialOrders{Orders: orders}, err)
}

func (a *api) createMaterialOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.MaterialOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	order, err := a.store.CreateMaterialOrder(r.Context(), id, input)
	respond(w, http.StatusCreated, order, err)
}

func (a *api) updateMaterialOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.MaterialOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	order, err := a.store.UpdateMaterialOrder(r.Context(), id, input)
	respond(w, http.StatusOK, order, err)
}

func (a *api) markMaterialOrderArrived(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.MarkMaterialOrderArrived(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) reopenMaterialOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	order, err := a.store.ReopenMaterialOrder(r.Context(), id)
	respond(w, http.StatusOK, order, err)
}

func (a *api) deleteMaterialOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteMaterialOrder(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) createMaterialOrderExpense(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ExpenseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	order, err := a.store.CreateMaterialOrderExpense(r.Context(), id, input)
	respond(w, http.StatusCreated, order, err)
}
