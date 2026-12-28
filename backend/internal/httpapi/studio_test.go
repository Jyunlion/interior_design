package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestStudioProfileShowsOnShareLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Studio != nil {
		t.Fatalf("studio = %+v, want omitted before it is filled in", view.Studio)
	}

	var empty store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &empty)
	if !empty.IsEmpty() || empty.TargetMarginPercent != store.DefaultTargetMarginPercent {
		t.Fatalf("studio = %+v, want empty with the default target margin", empty)
	}

	var saved store.Studio
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "  木與光設計  ", Phone: "0912-345-678", LineID: "wood.light", TaxID: "12345678"}, http.StatusOK, &saved)
	if saved.Name != "木與光設計" {
		t.Errorf("name = %q, want trimmed", saved.Name)
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計", Phone: "0912-345-678", Address: "台北市大安區", TargetMarginPercent: 25}, http.StatusOK, &saved)
	var reloaded store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &reloaded)
	if reloaded.TargetMarginPercent != 25 {
		t.Errorf("target margin = %d, want 25", reloaded.TargetMarginPercent)
	}

	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	want := store.Studio{Name: "木與光設計", Phone: "0912-345-678", Address: "台北市大安區"}
	if view.Studio == nil || *view.Studio != want {
		t.Errorf("share studio = %+v, want %+v", view.Studio, want)
	}
}

func TestStudioProfileValidation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "x"}, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", store.Studio{TaxID: "1234567A"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/studio", store.Studio{TaxID: "1234567"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/studio", store.Studio{TargetMarginPercent: 81}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/studio", store.Studio{TargetMarginPercent: -1}, http.StatusBadRequest, nil)
	long := make([]rune, 61)
	for i := range long {
		long[i] = '設'
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: string(long)}, http.StatusBadRequest, nil)
}

func TestBankAccountOnlyOnPaymentLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(caseID, 100000)
	var requested store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, &requested)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	bank := store.Studio{Name: "木與光設計", BankName: "台灣銀行 信義分行", BankAccount: "123-456-789012", AccountName: "木與光設計有限公司"}
	tc.do(http.MethodPut, "/api/studio", bank, http.StatusOK, nil)

	var paymentView shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusOK, &paymentView)
	if paymentView.Studio == nil || *paymentView.Studio != bank {
		t.Errorf("payment studio = %+v, want bank account included", paymentView.Studio)
	}
	var progressView shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &progressView)
	if progressView.Studio == nil || *progressView.Studio != (store.Studio{Name: "木與光設計"}) {
		t.Errorf("progress studio = %+v, want no bank account", progressView.Studio)
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{BankAccount: strings.Repeat("1", 31)}, http.StatusBadRequest, nil)
}

func TestSavingOnePartOfTheStudioKeepsTheOthers(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"name": "x"}, http.StatusUnauthorized, nil)
	tc.login()

	var saved store.Studio
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"bankName": "玉山銀行 808", "bankAccount": " 0012345 "}, http.StatusOK, &saved)
	want := store.Studio{BankName: "玉山銀行 808", BankAccount: "0012345", TargetMarginPercent: store.DefaultTargetMarginPercent, QuoteValidDays: store.DefaultQuoteValidDays}
	if saved != want {
		t.Fatalf("first part = %+v, want %+v", saved, want)
	}
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"phone": "0912-345-678", "taxId": ""}, http.StatusOK, nil)
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"targetMarginPercent": 0, "quoteValidDays": 14, "issuesInvoices": true}, http.StatusOK, nil)
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"bankAccount": ""}, http.StatusOK, nil)
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"taxId": "123"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"quoteValidDays": 3}, http.StatusBadRequest, nil)
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"unknown": 1}, http.StatusBadRequest, nil)

	var reloaded store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &reloaded)
	want = store.Studio{BankName: "玉山銀行 808", Phone: "0912-345-678", QuoteValidDays: 14, IssuesInvoices: true}
	if reloaded != want {
		t.Errorf("studio = %+v, want %+v", reloaded, want)
	}
}

func TestStudioPartsSavedAtTheSameTimeAllStay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	patches := []map[string]any{{"name": "木與光"}, {"phone": "0912"}, {"bankAccount": "123"}, {"quoteValidDays": 14}, {"color": "#27415e"}}
	var wait sync.WaitGroup
	for _, patch := range patches {
		wait.Go(func() { tc.do(http.MethodPatch, "/api/studio", patch, http.StatusOK, nil) })
	}
	wait.Wait()
	var studio store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &studio)
	want := store.Studio{Name: "木與光", Phone: "0912", BankAccount: "123", QuoteValidDays: 14, Color: "#27415e", TargetMarginPercent: store.DefaultTargetMarginPercent}
	if studio != want {
		t.Errorf("studio = %+v, want %+v", studio, want)
	}
}
