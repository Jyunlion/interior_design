package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestMonthlyReportListsCasesAcceptedThatMonthWithCosts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 11, 10, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.caseWithCostedQuote(
		marginItem("水電", "全室配線", 1000, 300000, 200000),
		item("油漆", "全室油漆", "式", 1000, 100000),
	)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "加做書櫃", "items": []map[string]any{marginItem("木作", "書櫃", 1000, 50000, 30000)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "未簽", "items": []map[string]any{marginItem("木作", "鞋櫃", 1000, 40000, 25000)},
	}, http.StatusCreated, nil)
	expensePath := fmt.Sprintf("/api/cases/%d/expenses", caseID)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-11-10", Payee: "阿明", Trade: "水電", Amount: 250000, Paid: true, PaidOn: "2026-11-10"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-11-10", Payee: "冠軍建材", Amount: 8000, Paid: true, PaidOn: "2026-11-10", Reimbursable: true}, http.StatusCreated, nil)
	tc.acceptCase(caseID)

	notAccepted := tc.caseWithCostedQuote(marginItem("水電", "配線", 1000, 100000, 50000))

	*tc.clock = time.Date(2026, 11, 30, 17, 0, 0, 0, time.UTC)
	tc.login()
	december := tc.caseWithCostedQuote(marginItem("木作", "櫃子", 1000, 200000, 120000))
	tc.acceptCase(december)

	*tc.clock = time.Date(2026, 12, 15, 2, 0, 0, 0, time.UTC)
	tc.login()
	november := tc.monthlyReport("2026-11")
	if len(november.AcceptedCases) != 1 {
		t.Fatalf("november accepted cases = %+v, want only the case accepted in November (Taipei)", november.AcceptedCases)
	}
	got := november.AcceptedCases[0]
	want := store.ReportAcceptedCase{CaseID: caseID, CaseName: "毛利測試", AcceptedOn: "2026-11-10", ContractTotal: 450000, EstimatedCost: 230000, MissingCostItems: 1, ExpenseTotal: 250000, FinishedCost: 280000, CostsIncomplete: true}
	if got != want {
		t.Errorf("accepted case = %+v, want %+v (signed change order counted, unsigned and reimbursable not)", got, want)
	}

	decemberReport := tc.monthlyReport("2026-12")
	if len(decemberReport.AcceptedCases) != 1 || decemberReport.AcceptedCases[0].CaseID != december || decemberReport.AcceptedCases[0].EstimatedCost != 120000 {
		t.Errorf("december accepted cases = %+v, want case %d accepted on Dec 1 Taipei", decemberReport.AcceptedCases, december)
	}
	for _, c := range append(november.AcceptedCases, decemberReport.AcceptedCases...) {
		if c.CaseID == notAccepted {
			t.Errorf("case %d listed without acceptance", notAccepted)
		}
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if archived := tc.monthlyReport("2026-11"); len(archived.AcceptedCases) != 1 {
		t.Errorf("archived accepted case missing from report: %+v", archived.AcceptedCases)
	}

	if empty := tc.monthlyReport("2026-10"); empty.AcceptedCases == nil || len(empty.AcceptedCases) != 0 {
		t.Errorf("october accepted cases = %#v, want empty list", empty.AcceptedCases)
	}
}
