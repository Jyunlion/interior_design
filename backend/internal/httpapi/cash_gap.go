package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) caseCashGap(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	gap, err := a.store.CaseCashGap(r.Context(), id)
	respond(w, http.StatusOK, gap, err)
}

func (a *api) changeInstallmentTerms(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.InstallmentTermsInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.ChangeInstallmentTerms(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	a.listPayments(w, r)
}
