package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerSettlements(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/settlement":      a.getSettlement,
		"POST /api/cases/{id}/settlement":     a.issueSettlement,
		"POST /api/settlements/{id}/reminded": a.recordSettlementReminder,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) getSettlement(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	overview, err := a.store.Settlement(r.Context(), id)
	respond(w, http.StatusOK, overview, err)
}

func (a *api) issueSettlement(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	record, err := a.store.IssueSettlement(r.Context(), id)
	respond(w, http.StatusOK, record, err)
}

func (a *api) recordSettlementReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	record, err := a.store.RecordSettlementReminder(r.Context(), id)
	respond(w, http.StatusOK, record, err)
}

func shareSettlement(record store.SettlementRecord) *store.SettlementRecord {
	record = record.ForClient()
	record.ShareToken = ""
	return &record
}

func settlementTakesTransfers(record store.SettlementRecord) bool {
	return record.ConfirmedAt != nil && !record.Superseded
}
