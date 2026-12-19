package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCashFlowPlacesUnpaidExpensesOnExpectedPayDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 8, 17, 0, 0, 0, time.UTC)
	lin := tc.newCase("林宅")
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 1000, ExpectedPayOn: "2026-12-05"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿華", Amount: 2000, ExpectedPayOn: "2026-12-20"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-02", Payee: "阿強", Amount: 4000})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿志", Amount: 8000, ExpectedPayOn: "2027-03-01"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿德", Amount: 16000, Paid: true, PaidOn: "2026-12-03"})

	flow := tc.cashFlow("", http.StatusOK)
	got := map[string]string{}
	for _, item := range cashFlowItemsOf(flow, store.CashFlowPayable) {
		got[item.Label] = fmt.Sprintf("%s<-%s overdue=%t expected=%t", item.On, item.OriginalOn, item.Overdue, item.ExpectedPay)
	}
	want := map[string]string{
		"阿明": "2026-12-09<-2026-12-05 overdue=true expected=true",
		"阿華": "2026-12-20<-2026-12-20 overdue=false expected=true",
		"阿強": "2026-12-09<-2026-12-02 overdue=false expected=false",
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("payables in forecast = %v, want %v", got, want)
	}
	if flow.ConfirmedOut != 7000 {
		t.Errorf("confirmed out = %d, want 7000 without the payment beyond the window", flow.ConfirmedOut)
	}
}
