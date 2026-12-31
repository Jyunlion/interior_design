package httpapi

import (
	"io"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerTransferReports(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/transfer-reports/{id}/record", a.requireDesigner(a.recordTransferReport))
	mux.HandleFunc("POST /api/transfer-reports/{id}/dismiss", a.requireDesigner(a.dismissTransferReport))
	mux.HandleFunc("POST /api/transfer-batches/{id}/record", a.requireDesigner(a.recordTransferBatch))
	mux.HandleFunc("POST /api/transfer-batches/{id}/dismiss", a.requireDesigner(a.dismissTransferBatch))
	mux.HandleFunc("POST /api/share/{token}/transfer", a.limitShareWrite(a.reportTransfer))
	mux.HandleFunc("POST /api/share/{token}/transfer-photos", a.limitShareWrite(a.uploadTransferPhoto))
}

func (a *api) uploadTransferPhoto(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if !a.acceptsTransfer(w, r, link, "這個連結不能上傳轉帳截圖") {
		return
	}
	a.receiveSharedPhoto(w, r, chooseReceiptPrompt, func(contentType string, file io.Reader) (int64, error) {
		photo, err := a.saveTransferPhoto(r, link, contentType, file)
		return photo.ID, err
	})
}

func (a *api) reportTransfer(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if !a.acceptsTransfer(w, r, link, "這個連結不能回報匯款") {
		return
	}
	var input store.TransferReportInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.saveTransferReport(r, link, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

func (a *api) acceptsTransfer(w http.ResponseWriter, r *http.Request, link store.ShareLink, refusal string) bool {
	switch link.Kind {
	case store.SharePayment:
		return true
	case store.ShareSettlement:
		record, err := a.store.GetSettlement(r.Context(), link.TargetID)
		if err != nil {
			writeStoreError(w, err)
			return false
		}
		if !settlementTakesTransfers(record) {
			writeError(w, http.StatusConflict, "settlement_not_confirmed", "請先確認最新版結算單，再回報匯款")
			return false
		}
		return true
	default:
		writeError(w, http.StatusBadRequest, "not_payment", refusal)
		return false
	}
}

func (a *api) saveTransferPhoto(r *http.Request, link store.ShareLink, contentType string, file io.Reader) (store.Photo, error) {
	if link.Kind == store.ShareSettlement {
		return a.store.SaveSettlementTransferPhoto(r.Context(), link.CaseID, contentType, file)
	}
	return a.store.SaveTransferPhoto(r.Context(), link.TargetID, contentType, file)
}

func (a *api) saveTransferReport(r *http.Request, link store.ShareLink, input store.TransferReportInput) error {
	if link.Kind == store.ShareSettlement {
		return a.store.ReportSettlementTransfer(r.Context(), link.CaseID, input, sentKey(r))
	}
	return a.store.ReportTransfer(r.Context(), link.TargetID, input, sentKey(r))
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
	milestone, err := a.store.RecordTransferReport(r.Context(), id, request, sentKey(r))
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

func (a *api) recordTransferBatch(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.TransferBatchInput
	if r.ContentLength != 0 && !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.RecordTransferBatch(r.Context(), id, input)
	respond(w, http.StatusOK, result, err)
}

func (a *api) dismissTransferBatch(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.TransferReportDismissInput
	if r.ContentLength != 0 && !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.DismissTransferBatch(r.Context(), id, input)
	respond(w, http.StatusOK, result, err)
}
