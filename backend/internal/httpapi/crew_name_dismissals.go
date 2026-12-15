package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCrewNameDismissals(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/crew-name-dismissals", a.requireDesigner(a.listCrewNameDismissals))
	mux.HandleFunc("POST /api/crew-name-dismissals", a.requireDesigner(a.dismissCrewName))
}

func (a *api) listCrewNameDismissals(w http.ResponseWriter, r *http.Request) {
	names, err := a.store.ListCrewNameDismissals(r.Context())
	respond(w, http.StatusOK, names, err)
}

func (a *api) dismissCrewName(w http.ResponseWriter, r *http.Request) {
	var input store.CrewNameDismissalInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.DismissCrewName(r.Context(), input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
