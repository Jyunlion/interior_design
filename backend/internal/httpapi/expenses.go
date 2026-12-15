package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerExpenses(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/expenses":  a.listExpenses,
		"POST /api/cases/{id}/expenses": a.createExpense,
		"PUT /api/expenses/{id}":        a.updateExpense,
		"DELETE /api/expenses/{id}":     a.deleteExpense,
		"POST /api/expenses/paid":       a.markExpensesPaid,
		"GET /api/payables/due":         a.listDuePayables,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listExpenses(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	expenses, err := a.store.ListExpenses(r.Context(), id)
	respond(w, http.StatusOK, expenses, err)
}

func (a *api) createExpense(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ExpenseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	expense, err := a.store.CreateExpense(r.Context(), id, input)
	respond(w, http.StatusCreated, expense, err)
}

func (a *api) updateExpense(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ExpenseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	expense, err := a.store.UpdateExpense(r.Context(), id, input)
	respond(w, http.StatusOK, expense, err)
}

func (a *api) deleteExpense(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteExpense(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type markExpensesPaidResponse struct {
	Updated int64 `json:"updated"`
}

func (a *api) markExpensesPaid(w http.ResponseWriter, r *http.Request) {
	var input store.MarkExpensesPaidInput
	if !decodeJSON(w, r, &input) {
		return
	}
	updated, err := a.store.MarkExpensesPaid(r.Context(), input)
	respond(w, http.StatusOK, markExpensesPaidResponse{Updated: updated}, err)
}

func (a *api) listDuePayables(w http.ResponseWriter, r *http.Request) {
	payables, err := a.store.ListDuePayables(r.Context())
	respond(w, http.StatusOK, payables, err)
}
