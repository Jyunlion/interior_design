package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestRecentlyPaidExpensesForPaymentNotice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 11, 2, 0, 0, 0, time.UTC)
	home := tc.newCase("王宅")
	office := tc.newCase("林宅")
	add := func(caseID int64, input store.ExpenseInput) store.Expense {
		var expense store.Expense
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), input, http.StatusCreated, &expense)
		return expense
	}
	first := add(home, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 30000})
	second := add(office, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "阿明", Trade: "水電", Amount: 15000})
	add(home, store.ExpenseInput{SpentOn: "2026-12-02", Payee: "阿明", Trade: "水電", Amount: 5000})
	add(home, store.ExpenseInput{SpentOn: "2026-10-01", Payee: "阿明", Amount: 9000, Paid: true, PaidOn: "2026-11-10"})
	add(home, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "建材行", Amount: 7000, Paid: true, PaidOn: "2026-11-11"})

	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{first.ID, second.ID}}, http.StatusOK, nil)

	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if len(overview.RecentlyPaid) != 3 {
		t.Fatalf("recently paid = %+v", overview.RecentlyPaid)
	}
	latest := overview.RecentlyPaid[0]
	if latest.ExpenseID != first.ID || latest.PaidOn != "2026-12-11" || latest.CaseName != "王宅" || latest.Trade != "水電" || latest.SpentOn != "2026-12-01" {
		t.Fatalf("latest paid = %+v", latest)
	}
	if overview.RecentlyPaid[1].ExpenseID != second.ID || overview.RecentlyPaid[2].Payee != "建材行" || overview.RecentlyPaid[2].PaidOn != "2026-11-11" {
		t.Fatalf("recently paid order = %+v", overview.RecentlyPaid)
	}
	for _, payable := range overview.Payables {
		if payable.PaidOn != "" {
			t.Fatalf("unpaid payable has paid date: %+v", payable)
		}
	}

	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}}, http.StatusCreated, &ming)
	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), nil, http.StatusOK, &detail)
	if len(detail.RecentPaid) != 2 || detail.RecentPaid[0].ExpenseID != first.ID || detail.RecentPaid[1].ExpenseID != second.ID {
		t.Fatalf("crew recent paid = %+v", detail.RecentPaid)
	}

	var stranger store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅"}, http.StatusCreated, &stranger)
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", stranger.ID), nil, http.StatusOK, &detail)
	if detail.RecentPaid == nil || len(detail.RecentPaid) != 0 {
		t.Fatalf("stranger recent paid = %+v", detail.RecentPaid)
	}
}
