package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerInvoiceInfo(mux *http.ServeMux) {
	mux.HandleFunc("PUT /api/cases/{id}/invoice-info", a.requireDesigner(a.setCaseInvoiceInfo))
	mux.HandleFunc("PUT /api/share/{token}/invoice-info", a.limitShareWrite(a.setShareInvoiceInfo))
}

func (a *api) setCaseInvoiceInfo(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.InvoiceInfoInput
	if !decodeJSON(w, r, &input) {
		return
	}
	c, err := a.store.SetCaseInvoiceInfo(r.Context(), id, input, store.InvoiceInfoByDesigner)
	respond(w, http.StatusOK, c, err)
}

func (a *api) setShareInvoiceInfo(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.SharePayment {
		writeError(w, http.StatusBadRequest, "invoice_info_not_accepted", "這個連結不能填發票資訊")
		return
	}
	studio, err := a.store.GetStudio(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if !studio.IssuesInvoices {
		writeError(w, http.StatusBadRequest, "invoice_info_not_accepted", "設計師沒有開立發票，不用填發票資訊")
		return
	}
	var input store.InvoiceInfoInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.BuyerType == store.InvoiceBuyerNone {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇個人或公司")
		return
	}
	if _, err := a.store.SetCaseInvoiceInfo(r.Context(), link.CaseID, input, store.InvoiceInfoByClient); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func shareInvoiceInfo(c store.Case) *store.InvoiceInfoInput {
	if c.InvoiceInfo == nil {
		return nil
	}
	info := c.InvoiceInfo.ForClient()
	return &info
}
