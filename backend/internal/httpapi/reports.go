package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) monthlyReport(w http.ResponseWriter, r *http.Request) {
	report, err := a.store.MonthlyReport(r.Context(), r.URL.Query().Get("month"))
	respond(w, http.StatusOK, report, err)
}

func (a *api) cashFlow(w http.ResponseWriter, r *http.Request) {
	days := store.DefaultCashFlowDays
	if raw := r.URL.Query().Get("days"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil {
			parsed = 0
		}
		days = parsed
	}
	flow, err := a.store.CashFlow(r.Context(), days)
	respond(w, http.StatusOK, flow, err)
}

func (a *api) workload(w http.ResponseWriter, r *http.Request) {
	load, err := a.store.Workload(r.Context())
	respond(w, http.StatusOK, load, err)
}

func (a *api) saveCashBalance(w http.ResponseWriter, r *http.Request) {
	var input store.CashBalanceInput
	if !decodeJSON(w, r, &input) {
		return
	}
	balance, err := a.store.SaveCashBalance(r.Context(), input)
	respond(w, http.StatusOK, balance, err)
}

func (a *api) annualSummary(w http.ResponseWriter, r *http.Request) {
	summary, err := a.store.AnnualSummary(r.Context(), r.URL.Query().Get("year"))
	respond(w, http.StatusOK, summary, err)
}
