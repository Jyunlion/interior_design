package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type warrantyItemsRequest struct {
	Items []store.WarrantyItemInput `json:"items"`
}

func (a *api) registerWarrantyItems(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/warranty-items": a.listWarrantyItems,
		"PUT /api/cases/{id}/warranty-items": a.replaceWarrantyItems,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listWarrantyItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	items, err := a.store.ListWarrantyItems(r.Context(), id)
	respond(w, http.StatusOK, items, err)
}

func (a *api) replaceWarrantyItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request warrantyItemsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	items, err := a.store.ReplaceWarrantyItems(r.Context(), id, request.Items)
	respond(w, http.StatusOK, items, err)
}
