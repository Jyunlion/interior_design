package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) settlementShare(token string) shareView {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view
}

func (tc *testClient) settlementOverview(caseID int64) store.SettlementOverview {
	tc.t.Helper()
	var overview store.SettlementOverview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &overview)
	return overview
}

func (tc *testClient) discountedCase() int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "結算測試"}, http.StatusCreated, &c)
	path := fmt.Sprintf("/api/cases/%d/settlement", c.ID)
	if overview := tc.settlementOverview(c.ID); overview.Ready || overview.Latest != nil {
		tc.t.Fatalf("settlement ready without a quote: %+v", overview)
	}
	tc.do(http.MethodPost, path, nil, http.StatusConflict, nil)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	items := []map[string]any{{"trade": "木作", "name": "系統櫃", "unit": "式", "quantityMilli": 1000, "unitPrice": 520000, "unitCost": 300000}}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items, "discount": 20000}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return c.ID
}

func TestSettlementTotalsAndConfirmation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.discountedCase()
	milestones := tc.setMilestones(caseID, 200000, 275000, 25000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 200000, PaidOn: "2026-11-02", ReceiptNo: "AB-1"}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/retention", milestones[2].ID), map[string]int{"retentionMonths": 12}, http.StatusOK, nil)
	tc.approvedChangeOrder(caseID, "追加層板", 1000, 30000)
	tc.approvedChangeOrder(caseID, "取消壁紙", -1000, 12000)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費", "amount": 60000}, http.StatusCreated, &fee)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", fee.ID), store.PaymentInput{PaidAmount: 60000, PaidOn: "2026-10-01"}, http.StatusOK, nil)
	retention := tc.milestones(caseID)[2].Amount

	path := fmt.Sprintf("/api/cases/%d/settlement", caseID)
	tc.anonymous().do(http.MethodPost, path, nil, http.StatusUnauthorized, nil)
	var record store.SettlementRecord
	tc.do(http.MethodPost, path, nil, http.StatusOK, &record)
	s := record.Settlement
	if record.Version != 1 || record.ShareToken == "" || record.Changed {
		t.Fatalf("record: %+v", record)
	}
	if s.Quote.Subtotal != 520000 || s.Quote.Discount != 20000 || s.Quote.Total != 500000 {
		t.Fatalf("quote: %+v", s.Quote)
	}
	if len(s.Changes) != 2 || s.AddedTotal != 30000 || s.DeductedTotal != -12000 || s.ContractTotal != 518000 {
		t.Fatalf("changes: %+v", s)
	}
	if s.PaidTotal != 200000 || len(s.Payments) != 1 || s.Payments[0].ReceiptNo != "AB-1" || s.Payments[0].PaidOn != "2026-11-02" {
		t.Fatalf("payments: %+v", s.Payments)
	}
	if s.Balance != 318000 || s.RetentionHeld != retention || s.DueNow != 318000-retention || len(s.Retention) != 1 {
		t.Fatalf("balance %d retention %d/%d dueNow %d", s.Balance, s.RetentionHeld, retention, s.DueNow)
	}
	if s.DesignFeeTotal != 60000 || s.DesignPaidTotal != 60000 || s.DesignBalance != 0 || s.PaidTotal != 200000 {
		t.Fatalf("design fees mixed into construction: %+v", s)
	}

	response, err := http.Get(tc.server.URL + "/api/share/" + record.ShareToken)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(response.Body)
	_ = response.Body.Close()
	for _, leak := range []string{"unitCost", "300000", record.ShareToken} {
		if strings.Contains(string(raw), leak) {
			t.Fatalf("share view leaks %q: %s", leak, raw)
		}
	}
	var view shareView
	if err := json.Unmarshal(raw, &view); err != nil || view.Kind != store.ShareSettlement || view.Settlement == nil || view.Settlement.Settlement.Balance != 318000 {
		t.Fatalf("share view: %s", raw)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[1].ID), store.PaymentInput{PaidAmount: 305000, PaidOn: "2026-11-28"}, http.StatusOK, nil)
	if latest := tc.settlementOverview(caseID).Latest; latest == nil || !latest.Changed || latest.ConfirmedAt != nil {
		t.Fatalf("payment after issuing should mark the settlement changed: %+v", latest)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "王小明"}, http.StatusConflict, nil)

	var refreshed store.SettlementRecord
	tc.do(http.MethodPost, path, nil, http.StatusOK, &refreshed)
	if refreshed.ID != record.ID || refreshed.Version != 1 || refreshed.ShareToken != record.ShareToken || refreshed.Changed || refreshed.Settlement.Balance != 13000 {
		t.Fatalf("unconfirmed settlement should refresh in place: %+v", refreshed)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": " "}, http.StatusBadRequest, nil)
	image, _ := signaturePNG(t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", confirmRequest{Name: "王小明", Signature: image, Seen: []string{tc.shownPage(record.ShareToken)}}, http.StatusOK, &view)
	if view.Settlement.ConfirmedBy != "王小明" || view.Settlement.ConfirmedAt == nil || !view.Settlement.Signed {
		t.Fatalf("confirmed view: %+v", view.Settlement)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "王小明"}, http.StatusConflict, nil)
	signature, err := http.Get(tc.server.URL + "/api/share/" + record.ShareToken + "/signature")
	if err != nil || signature.StatusCode != http.StatusOK {
		t.Fatalf("settlement signature: %v %v", err, signature)
	}
	_ = signature.Body.Close()
	tc.do(http.MethodPost, path, nil, http.StatusOK, &refreshed)
	if refreshed.ID != record.ID {
		t.Fatalf("unchanged confirmed settlement should be reused: %+v", refreshed)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/receipt-no", milestones[1].ID), map[string]string{"receiptNo": "AB-2"}, http.StatusOK, nil)
	latest := tc.settlementOverview(caseID).Latest
	if latest == nil || !latest.Changed || latest.ConfirmedAt == nil || latest.Settlement.Payments[1].ReceiptNo != "" {
		t.Fatalf("confirmed snapshot must stay frozen and be flagged: %+v", latest)
	}
	var next store.SettlementRecord
	tc.do(http.MethodPost, path, nil, http.StatusOK, &next)
	if next.ID == record.ID || next.Version != 2 || next.ShareToken == record.ShareToken || next.ConfirmedAt != nil || next.Settlement.Payments[1].ReceiptNo != "AB-2" {
		t.Fatalf("changed confirmed settlement needs a new version: %+v", next)
	}
	old := tc.settlementShare(record.ShareToken)
	if !old.Settlement.Superseded || old.Settlement.ConfirmedBy != "王小明" || old.Settlement.Settlement.Balance != 13000 {
		t.Fatalf("old settlement link: %+v", old.Settlement)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+next.ShareToken, nil, http.StatusNotFound, nil)
}
