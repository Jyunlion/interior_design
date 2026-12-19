package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type invoiceShareView struct {
	Kind               store.ShareKind         `json:"kind"`
	InvoiceInfoEnabled bool                    `json:"invoiceInfoEnabled"`
	InvoiceInfo        *store.InvoiceInfoInput `json:"invoiceInfo"`
}

func (tc *testClient) issueInvoices(on bool) {
	tc.t.Helper()
	tc.do(http.MethodPut, "/api/studio", store.Studio{IssuesInvoices: on, TargetMarginPercent: 20}, http.StatusOK, nil)
}

func TestDesignerSetsAndClearsCaseInvoiceInfo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	path := fmt.Sprintf("/api/cases/%d/invoice-info", caseID)

	var c store.Case
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.InvoiceInfo != nil {
		t.Fatalf("new case invoice info = %+v, want nil", c.InvoiceInfo)
	}

	tc.do(http.MethodPut, path, store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerCompany, BuyerName: " 木與光股份有限公司 ", TaxID: "22099131", Carrier: "/ABC1234"}, http.StatusOK, &c)
	info := c.InvoiceInfo
	if info == nil || info.BuyerName != "木與光股份有限公司" || info.TaxID != "22099131" || info.Carrier != "" || info.Source != store.InvoiceInfoByDesigner || info.UpdatedAt == nil {
		t.Fatalf("company info = %+v", info)
	}

	for _, bad := range []store.InvoiceInfoInput{
		{BuyerType: store.InvoiceBuyerCompany, BuyerName: "木與光", TaxID: "22099132"},
		{BuyerType: store.InvoiceBuyerCompany, BuyerName: "", TaxID: "22099131"},
		{BuyerType: store.InvoiceBuyerCompany, BuyerName: strings.Repeat("木", 61), TaxID: "22099131"},
		{BuyerType: store.InvoiceBuyerPersonal, BuyerName: "王小明", Carrier: "ABC1234"},
		{BuyerType: "school"},
	} {
		tc.do(http.MethodPut, path, bad, http.StatusBadRequest, nil)
	}

	tc.do(http.MethodPut, path, store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerPersonal, BuyerName: "王小明", TaxID: "22099131", Carrier: "/abc.+-1"}, http.StatusOK, &c)
	if c.InvoiceInfo == nil || c.InvoiceInfo.Carrier != "/ABC.+-1" || c.InvoiceInfo.TaxID != "" || c.InvoiceInfo.BuyerType != store.InvoiceBuyerPersonal {
		t.Fatalf("personal info = %+v", c.InvoiceInfo)
	}

	var export map[string]json.RawMessage
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if !strings.Contains(string(export["case"]), "/ABC.+-1") {
		t.Fatalf("case export misses invoice info: %s", export["case"])
	}

	tc.do(http.MethodPut, path, store.InvoiceInfoInput{}, http.StatusOK, &c)
	if c.InvoiceInfo != nil {
		t.Fatalf("cleared info = %+v", c.InvoiceInfo)
	}
	tc.do(http.MethodPut, "/api/cases/999999/invoice-info", store.InvoiceInfoInput{}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPut, path, store.InvoiceInfoInput{}, http.StatusUnauthorized, nil)
}

func TestClientFillsInvoiceInfoOnPaymentLinkOnlyWhenStudioIssuesInvoices(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, milestones := tc.requestedMilestoneFor("陳先生", 105000, 20000)
	token := milestones[0].ShareToken
	client := tc.anonymous()
	company := store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerCompany, BuyerName: "陳氏股份有限公司", TaxID: "10458574"}

	var view invoiceShareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.InvoiceInfoEnabled || view.InvoiceInfo != nil {
		t.Fatalf("view without invoicing = %+v", view)
	}
	client.do(http.MethodPut, "/api/share/"+token+"/invoice-info", company, http.StatusBadRequest, nil)

	tc.issueInvoices(true)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if !view.InvoiceInfoEnabled || view.InvoiceInfo != nil {
		t.Fatalf("empty invoicing view = %+v", view)
	}
	client.do(http.MethodPut, "/api/share/"+token+"/invoice-info", store.InvoiceInfoInput{}, http.StatusBadRequest, nil)
	client.do(http.MethodPut, "/api/share/"+token+"/invoice-info", store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerCompany, BuyerName: "陳氏", TaxID: "12345678"}, http.StatusBadRequest, nil)
	client.do(http.MethodPut, "/api/share/"+token+"/invoice-info", company, http.StatusOK, &view)
	if view.Kind != store.SharePayment || view.InvoiceInfo == nil || view.InvoiceInfo.TaxID != "10458574" {
		t.Fatalf("view after client fill = %+v", view)
	}
	raw := client.rawGet("/api/share/" + token)
	if strings.Contains(raw, `"source"`) || strings.Contains(raw, `"updatedAt"`) {
		t.Fatalf("share view exposes invoice bookkeeping: %s", raw)
	}

	var c store.Case
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.InvoiceInfo == nil || c.InvoiceInfo.Source != store.InvoiceInfoByClient || c.InvoiceInfo.BuyerName != "陳氏股份有限公司" {
		t.Fatalf("designer sees %+v", c.InvoiceInfo)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	client.do(http.MethodPut, "/api/share/"+progress.Token+"/invoice-info", company, http.StatusBadRequest, nil)
	var progressView invoiceShareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &progressView)
	if progressView.InvoiceInfoEnabled || progressView.InvoiceInfo != nil {
		t.Fatalf("progress link view = %+v", progressView)
	}
	client.do(http.MethodPut, "/api/share/not-a-token/invoice-info", company, http.StatusNotFound, nil)
}

func TestUninvoicedPaymentsCarryTheCaseInvoiceInfo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "clientName": "林小姐"}, http.StatusCreated, &created)
	milestone := tc.setMilestones(created.ID, 105000)[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestone.ID), store.PaymentInput{PaidAmount: 105000, PaidOn: "2026-12-03"}, http.StatusOK, nil)

	list := tc.uninvoiced("")
	if len(list) != 1 || list[0].InvoiceInfo != nil || list[0].ClientName != "林小姐" {
		t.Fatalf("uninvoiced before info = %+v", list)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/invoice-info", created.ID), store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerPersonal, BuyerName: "林小姐", Carrier: "/ABC1234"}, http.StatusOK, nil)
	list = tc.uninvoiced("")
	if len(list) != 1 || list[0].InvoiceInfo == nil || list[0].InvoiceInfo.Carrier != "/ABC1234" || list[0].InvoiceInfo.Source != store.InvoiceInfoByDesigner {
		t.Fatalf("uninvoiced after info = %+v", list)
	}
}
