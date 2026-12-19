package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseListSummaryMatchesDetail(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	milestones := tc.setMilestones(caseID, 60000, 52000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[1].ID), store.PaymentInput{PaidAmount: 52000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "門關不緊"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Item: "地磚", Spec: "霧面灰"}, http.StatusCreated, nil)
	var pending store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "取消吊櫃", "items": []map[string]any{item("木作", "吊櫃", "式", -1000, 8000)},
	}, http.StatusCreated, &pending)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", pending.ID), nil, http.StatusOK, nil)

	*tc.clock = tc.clock.Add(8 * 24 * time.Hour)
	tc.login()

	var detail store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	want := store.CaseSummary{
		ConfirmedQuoteTotal:  100000,
		ApprovedChangeTotal:  12000,
		PendingChangeTotal:   -8000,
		ContractTotal:        112000,
		ChangeOrderPercent:   4,
		PaidTotal:            52000,
		OverduePaymentsCount: 1,
		SignedDocumentsCount: 2,
		OpenPunchItems:       1,
		PendingSelections:    1,
		ChangeWaitingDays:    new(8),
		ClientTodos:          2,
		OverdueClientTodos:   1,
		PaymentOverdueDays:   1,
		PaymentOverdueCount:  1,
	}
	if !reflect.DeepEqual(detail.Summary, want) {
		t.Fatalf("detail summary = %+v, want %+v", detail.Summary, want)
	}
	var list []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &list)
	if len(list) != 1 || !reflect.DeepEqual(list[0].Summary, want) {
		t.Fatalf("list summary = %+v", list)
	}
}
