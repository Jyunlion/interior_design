package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type sentWeeklyReport struct {
	store.WeeklyReports
	Token string `json:"token"`
}

func (a *api) registerWeeklyReports(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/weekly-reports":         listAction(a.store.CaseWeeklyReports),
		"POST /api/cases/{id}/weekly-reports":        a.sendWeeklyReport,
		"DELETE /api/weekly-reports/{id}":            listAction(a.store.WithdrawWeeklyReport),
		"PUT /api/cases/{id}/weekly-report-reminder": listInput(a.store.SetWeeklyReportReminder),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) sendWeeklyReport(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.WeeklyReportInput
	if !decodeJSON(w, r, &input) {
		return
	}
	reports, token, err := a.store.SendWeeklyReport(r.Context(), id, input)
	respond(w, http.StatusOK, sentWeeklyReport{WeeklyReports: reports, Token: token}, err)
}
