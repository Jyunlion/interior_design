package httpapi

import (
	"context"
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerLaborReceipts(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/labor-receipts/draft":          a.draftLaborReceipt,
		"POST /api/labor-receipts":               a.createLaborReceipt,
		"GET /api/labor-receipts/{id}":           a.getLaborReceipt,
		"PUT /api/labor-receipts/{id}":           a.updateLaborReceipt,
		"DELETE /api/labor-receipts/{id}":        a.deleteLaborReceipt,
		"POST /api/labor-receipts/{id}/returned": a.markLaborReceiptWith(a.store.ReturnLaborReceipt),
		"POST /api/labor-receipts/{id}/waiting":  a.markLaborReceiptWith(a.store.AwaitLaborReceipt),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) draftLaborReceipt(w http.ResponseWriter, r *http.Request) {
	expenseID, err := strconv.ParseInt(r.URL.Query().Get("expense"), 10, 64)
	if err != nil {
		writeStoreError(w, store.ErrNotFound)
		return
	}
	desk, err := a.store.LaborReceiptDraft(r.Context(), expenseID)
	respond(w, http.StatusOK, desk, err)
}

func (a *api) createLaborReceipt(w http.ResponseWriter, r *http.Request) {
	var input store.LaborReceiptInput
	if !decodeJSON(w, r, &input) {
		return
	}
	desk, err := a.store.CreateLaborReceipt(r.Context(), input)
	respond(w, http.StatusCreated, desk, err)
}

func (a *api) getLaborReceipt(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	desk, err := a.store.LaborReceiptDesk(r.Context(), id)
	respond(w, http.StatusOK, desk, err)
}

func (a *api) updateLaborReceipt(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.LaborReceiptInput
	if !decodeJSON(w, r, &input) {
		return
	}
	desk, err := a.store.UpdateLaborReceipt(r.Context(), id, input)
	respond(w, http.StatusOK, desk, err)
}

func (a *api) deleteLaborReceipt(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteLaborReceipt(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) markLaborReceiptWith(mark func(context.Context, int64) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		if err := mark(r.Context(), id); err != nil {
			writeStoreError(w, err)
			return
		}
		desk, err := a.store.LaborReceiptDesk(r.Context(), id)
		respond(w, http.StatusOK, desk, err)
	}
}
