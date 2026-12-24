package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) setCaseCover(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CaseCoverInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SetCaseCover(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	detail, err := a.caseWithSummary(r.Context(), id)
	respond(w, http.StatusOK, detail, err)
}
