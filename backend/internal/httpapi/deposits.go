package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerDeposits(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/deposits":     a.listDeposits,
		"POST /api/cases/{id}/deposits":    a.createDeposit,
		"PUT /api/deposits/{id}":           a.updateDeposit,
		"DELETE /api/deposits/{id}":        a.deleteDeposit,
		"POST /api/deposits/{id}/refund":   a.refundDeposit,
		"DELETE /api/deposits/{id}/refund": a.undoDepositRefund,
		"POST /api/deposits/{id}/expense":  a.createDepositExpense,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listDeposits(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	deposits, err := a.store.ListDeposits(r.Context(), id)
	respond(w, http.StatusOK, deposits, err)
}

func (a *api) createDeposit(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DepositInput
	if !decodeJSON(w, r, &input) {
		return
	}
	deposit, err := a.store.CreateDeposit(r.Context(), id, input, sentKey(r))
	respond(w, http.StatusCreated, deposit, err)
}

func (a *api) updateDeposit(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DepositInput
	if !decodeJSON(w, r, &input) {
		return
	}
	deposit, err := a.store.UpdateDeposit(r.Context(), id, input)
	respond(w, http.StatusOK, deposit, err)
}

func (a *api) deleteDeposit(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteDeposit(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) refundDeposit(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DepositRefundInput
	if !decodeJSON(w, r, &input) {
		return
	}
	deposit, err := a.store.RefundDeposit(r.Context(), id, input)
	respond(w, http.StatusOK, deposit, err)
}

func (a *api) undoDepositRefund(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	deposit, err := a.store.UndoDepositRefund(r.Context(), id)
	respond(w, http.StatusOK, deposit, err)
}

func (a *api) createDepositExpense(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ExpenseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	deposit, err := a.store.CreateDepositExpense(r.Context(), id, input)
	respond(w, http.StatusCreated, deposit, err)
}
