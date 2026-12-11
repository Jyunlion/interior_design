package httpapi

import "net/http"

func (a *api) monthlyReport(w http.ResponseWriter, r *http.Request) {
	report, err := a.store.MonthlyReport(r.Context(), r.URL.Query().Get("month"))
	respond(w, http.StatusOK, report, err)
}
