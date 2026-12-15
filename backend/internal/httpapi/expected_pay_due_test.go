package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) duePayableNotes() []string {
	tc.t.Helper()
	var due []store.Payable
	tc.do(http.MethodGet, "/api/payables/due", nil, http.StatusOK, &due)
	notes := []string{}
	for _, p := range due {
		notes = append(notes, p.Note+" "+p.ExpectedPayOn)
	}
	return notes
}

func TestDuePayablesUseTaipeiDateAndClearWhenPaid(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 9, 16, 30, 0, 0, time.UTC)
	lin := tc.newCase("林宅")
	wang := tc.newCase("王宅")
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 20000, Note: "今天", ExpectedPayOn: "2026-12-10"})
	late := tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿華", Amount: 9000, Note: "過期", ExpectedPayOn: "2026-12-05"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 3000, Note: "明天", ExpectedPayOn: "2026-12-11"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 3000, Note: "沒填"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 3000, Note: "已付", Paid: true, PaidOn: "2026-12-02", ExpectedPayOn: "2026-12-05"})

	if got := fmt.Sprint(tc.duePayableNotes()); got != "[過期 2026-12-05 今天 2026-12-10]" {
		t.Fatalf("due payables on Taipei 12/10: %s", got)
	}
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	expected := map[string]string{}
	for _, p := range overview.Payables {
		expected[p.Note] = p.ExpectedPayOn
	}
	if fmt.Sprint(expected) != fmt.Sprint(map[string]string{"今天": "2026-12-10", "過期": "2026-12-05", "明天": "2026-12-11", "沒填": ""}) {
		t.Fatalf("overview payables expected pay dates: %v", expected)
	}

	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{late.ID}, PaidOn: "2026-12-10"}, http.StatusOK, nil)
	if got := fmt.Sprint(tc.duePayableNotes()); got != "[今天 2026-12-10]" {
		t.Fatalf("paid expense still due: %s", got)
	}
	tc.anonymous().do(http.MethodGet, "/api/payables/due", nil, http.StatusUnauthorized, nil)
}

func TestCrewContactBatchRecordSetsExpectedPayDate(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &ming)
	lin := tc.newCase("林宅")
	first := tc.claimOnNewLink(lin, "水電", "阿明", "阿明", 36000, "配管")
	second := tc.claimOnNewLink(lin, "水電", "阿明", "阿明", 5000, "插座")
	path := fmt.Sprintf("/api/crew-contacts/%d/claims/record", ming.ID)
	ids := []int64{first.ID, second.ID}

	tc.do(http.MethodPost, path, map[string]any{"claimIds": ids, "expectedPayOn": "2026-11-30"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": ids, "expectedPayOn": "12/5"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": ids, "expectedPayOn": "2026-12-05"}, http.StatusOK, nil)

	*tc.clock = time.Date(2026, 12, 5, 1, 0, 0, 0, time.UTC)
	if got := fmt.Sprint(tc.duePayableNotes()); got != "[配管 2026-12-05 插座 2026-12-05]" {
		t.Fatalf("batch recorded expected pay date: %s", got)
	}

	third := tc.claimOnNewLink(lin, "水電", "阿明", "阿明", 800, "材料")
	fourth := tc.claimOnNewLink(lin, "水電", "阿明", "阿明", 900, "五金")
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{third.ID, fourth.ID}, "paid": true, "paidOn": "2026-12-05", "expectedPayOn": "2026-12-05"}, http.StatusOK, nil)
	if got := len(tc.duePayableNotes()); got != 2 {
		t.Fatalf("paid batch should not add expected pay dates, got %d due", got)
	}
}
