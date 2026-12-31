package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerSettlements(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/settlement":       a.getSettlement,
		"POST /api/cases/{id}/settlement":      a.issueSettlement,
		"POST /api/cases/{id}/settlement/rest": a.addSettlementRest,
		"POST /api/settlements/{id}/reminded":  a.recordSettlementReminder,
		"POST /api/cases/{id}/refunds":         a.createClientRefund,
		"POST /api/refunds/{id}/delete":        a.deleteClientRefund,
		"PATCH /api/refunds/{id}":              a.updateClientRefundInvoice,
		"GET /api/overpayments":                a.listOpenOverpayments,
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
	record, err := a.store.IssueSettlement(r.Context(), id, r.URL.Query().Get("leaveOutReported") == "true")
	respond(w, http.StatusOK, record, err)
}

func (a *api) addSettlementRest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	milestone, err := a.store.AddSettlementRest(r.Context(), id)
	respond(w, http.StatusCreated, milestone, err)
}

func (a *api) recordSettlementReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	record, err := a.store.RecordSettlementReminder(r.Context(), id)
	respond(w, http.StatusOK, record, err)
}

func (a *api) listOpenOverpayments(w http.ResponseWriter, r *http.Request) {
	open, err := a.store.OpenOverpayments(r.Context())
	respond(w, http.StatusOK, open, err)
}

func (a *api) createClientRefund(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientRefundInput
	if !decodeJSON(w, r, &input) {
		return
	}
	refund, err := a.store.CreateClientRefund(r.Context(), id, input, sentKey(r))
	respond(w, http.StatusCreated, refund, err)
}

func (a *api) updateClientRefundInvoice(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientRefundInvoiceInput
	if !decodeJSON(w, r, &input) {
		return
	}
	refund, err := a.store.UpdateClientRefundInvoice(r.Context(), id, input)
	respond(w, http.StatusOK, refund, err)
}

func (a *api) deleteClientRefund(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientRefundDeleteInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.DeleteClientRefund(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func shareSettlement(record store.SettlementRecord) *store.SettlementRecord {
	record = record.ForClient()
	record.ShareToken = ""
	return &record
}

func settlementTakesTransfers(record store.SettlementRecord) bool {
	return record.ConfirmedAt != nil && !record.Superseded
}
