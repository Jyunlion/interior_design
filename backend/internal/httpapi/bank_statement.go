package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) matchBankStatement(w http.ResponseWriter, r *http.Request) {
	var input store.BankStatementInput
	if !decodeJSON(w, r, &input) {
		return
	}
	match, err := a.store.MatchBankStatement(r.Context(), input)
	respond(w, http.StatusOK, match, err)
}

func (a *api) matchExpenseStatement(w http.ResponseWriter, r *http.Request) {
	var input store.BankStatementInput
	if !decodeJSON(w, r, &input) {
		return
	}
	match, err := a.store.MatchExpenseStatement(r.Context(), input)
	respond(w, http.StatusOK, match, err)
}
