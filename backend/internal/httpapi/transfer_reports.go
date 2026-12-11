package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerTransferReports(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/transfer-reports/{id}/record", a.requireDesigner(a.recordTransferReport))
	mux.HandleFunc("POST /api/transfer-reports/{id}/dismiss", a.requireDesigner(a.dismissTransferReport))
	mux.HandleFunc("POST /api/share/{token}/transfer", a.limitShareWrite(a.reportTransfer))
}

func (a *api) reportTransfer(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.SharePayment {
		writeError(w, http.StatusBadRequest, "not_payment", "這個連結不能回報匯款")
		return
	}
	var input store.TransferReportInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.ReportTransfer(r.Context(), link.TargetID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

func (a *api) recordTransferReport(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request store.PaymentInput
	if !decodeJSON(w, r, &request) {
		return
	}
	milestone, err := a.store.RecordTransferReport(r.Context(), id, request)
	respond(w, http.StatusOK, milestone, err)
}

func (a *api) dismissTransferReport(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.TransferReportDismissInput
	if r.ContentLength != 0 && !decodeJSON(w, r, &input) {
		return
	}
	milestone, err := a.store.DismissTransferReport(r.Context(), id, input)
	respond(w, http.StatusOK, milestone, err)
}
