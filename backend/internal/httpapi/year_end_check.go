package httpapi

import "net/http"

func (a *api) yearEndCheck(w http.ResponseWriter, r *http.Request) {
	check, err := a.store.YearEndCheck(r.Context(), r.URL.Query().Get("year"))
	respond(w, http.StatusOK, check, err)
}
