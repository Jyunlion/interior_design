package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type peerShareView struct {
	Kind store.ShareKind `json:"kind"`
	Peer struct {
		Case       store.CaseWithSummary `json:"case"`
		Quotes     []store.Quote         `json:"quotes"`
		Expenses   []store.Expense       `json:"expenses"`
		Signatures []store.Signature     `json:"signatures"`
	} `json:"peer"`
}

func (tc *testClient) peerLink(method, path string, wantStatus int) string {
	tc.t.Helper()
	var response shareLinkResponse
	tc.do(method, path, nil, wantStatus, &response)
	return response.Token
}

func TestPeerLinkShowsTheWholeCaseWithoutClientLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.costedCase("2026-12-01", "2027-02-01")
	receipt := tc.uploadPhoto(caseID)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-02", Payee: "冠軍建材", Amount: 38000, PhotoIDs: []int64{receipt.ID}})
	progress := tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), http.StatusOK)
	otherCase := tc.newCase("王宅")
	otherPhoto := tc.uploadPhoto(otherCase)

	path := fmt.Sprintf("/api/cases/%d/peer-link", caseID)
	if token := tc.peerLink(http.MethodGet, path, http.StatusOK); token != "" {
		t.Fatalf("peer link before sharing: %q", token)
	}
	token := tc.peerLink(http.MethodPost, path, http.StatusOK)
	if again := tc.peerLink(http.MethodPost, path, http.StatusOK); again != token {
		t.Fatalf("second create made a new link: %q vs %q", again, token)
	}
	if listed := tc.peerLink(http.MethodGet, path, http.StatusOK); listed != token {
		t.Fatalf("listed peer link %q, want %q", listed, token)
	}

	peer := tc.anonymous()
	peer.do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)
	var raw json.RawMessage
	peer.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &raw)
	var view peerShareView
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if view.Kind != store.SharePeer || view.Peer.Case.ID != caseID || len(view.Peer.Quotes) != 1 || len(view.Peer.Expenses) != 1 {
		t.Fatalf("peer view: %s", raw)
	}
	if view.Peer.Quotes[0].Items[0].UnitCost != 300000 || view.Peer.Case.Summary.ExpenseTotal != 38000 {
		t.Fatalf("peer view hides designer numbers: %s", raw)
	}
	if len(view.Peer.Signatures) != 0 || strings.Contains(string(raw), progress) || strings.Contains(strings.ToLower(string(raw)), "token\"") {
		t.Fatalf("peer view leaks client links or signatures: %s", raw)
	}
	quoteToken := tc.store.ActiveShareToken(t.Context(), store.ShareQuote, view.Peer.Quotes[0].ID)
	if quoteToken == "" || strings.Contains(string(raw), quoteToken) {
		t.Fatalf("quote link %q missing or leaked: %s", quoteToken, raw)
	}

	peer.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", token, receipt.ID), nil, http.StatusOK, nil)
	peer.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", token, otherPhoto.ID), nil, http.StatusNotFound, nil)
}

func TestPeerLinkRefusesEveryShareWrite(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", caseID), http.StatusOK)

	idPlaceholder := regexp.MustCompile(`\{[a-z]+\}`)
	for _, route := range shareWriteRoutes(t) {
		path := strings.ReplaceAll(route.path, "{token}", token)
		tc.anonymous().do(route.method, idPlaceholder.ReplaceAllString(path, "1"), map[string]string{"name": "同業"}, http.StatusForbidden, nil)
	}
}

func TestPeerLinkRenewAndRevoke(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	path := fmt.Sprintf("/api/cases/%d/peer-link", caseID)
	first := tc.peerLink(http.MethodPost, path, http.StatusOK)
	peer := tc.anonymous()
	peer.do(http.MethodGet, "/api/share/"+first, nil, http.StatusOK, nil)
	renewed := tc.peerLink(http.MethodPost, path+"/renew", http.StatusOK)
	if renewed == first || renewed == "" {
		t.Fatalf("renew kept %q", renewed)
	}
	peer.do(http.MethodGet, "/api/share/"+first, nil, http.StatusNotFound, nil)
	peer.do(http.MethodGet, "/api/share/"+renewed, nil, http.StatusOK, nil)

	tc.peerLink(http.MethodDelete, path, http.StatusOK)
	peer.do(http.MethodGet, "/api/share/"+renewed, nil, http.StatusNotFound, nil)
	if token := tc.peerLink(http.MethodGet, path, http.StatusOK); token != "" {
		t.Fatalf("revoked link still listed: %q", token)
	}
	tc.do(http.MethodPost, "/api/cases/999999/peer-link", nil, http.StatusNotFound, nil)
}

func TestPeerLinkDoesNotSayTheClientIsLate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.costedCase("2026-12-01", "2027-02-01")
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: []store.MilestoneInput{{Name: "開工", Amount: 400000}, {Name: "完工", Amount: 600000}}}, http.StatusOK, &payments)
	for _, milestone := range payments.Milestones {
		tc.requestPayment(milestone.ID)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", payments.Milestones[1].ID), store.PaymentInput{PaidAmount: 1000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	*tc.clock = tc.clock.AddDate(0, 0, 40)
	tc.login()
	var own store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &own)
	if own.Summary.PaymentOverdueCount == 0 {
		t.Fatalf("the designer must still see the overdue payment: %+v", own.Summary)
	}

	token := tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", caseID), http.StatusOK)
	_, raw := tc.anonymous().fetch("/api/share/" + token)
	var view struct {
		Peer struct {
			Payments []store.PaymentMilestone `json:"payments"`
			Case     store.CaseWithSummary    `json:"case"`
		} `json:"peer"`
	}
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	if view.Peer.Payments[0].Status != domain.PaymentRequested || view.Peer.Payments[1].Status != domain.PaymentPartial {
		t.Fatalf("peer payments = %+v", view.Peer.Payments)
	}
	if summary := view.Peer.Case.Summary; summary.PaymentOverdueCount != 0 || summary.PaymentOverdueDays != 0 || summary.OverduePaymentsCount != 0 || strings.Contains(string(raw), `"status":"overdue"`) {
		t.Fatalf("peer summary = %+v", summary)
	}
}
