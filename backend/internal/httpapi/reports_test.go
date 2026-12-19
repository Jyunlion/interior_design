package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) monthlyReport(month string) store.MonthlyReport {
	tc.t.Helper()
	var report store.MonthlyReport
	tc.do(http.MethodGet, "/api/reports/monthly?month="+month, nil, http.StatusOK, &report)
	return report
}

func TestMonthlyReportUsesTaipeiMonthBoundaries(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 11, 20, 2, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木作設計工作室", TaxID: "12345678"}, http.StatusOK, nil)
	held := tc.caseWithConfirmedQuote(1000000)
	heldMs := tc.setMilestones(held, 950000, 50000)
	tc.setRetention(heldMs[1].ID, 1, http.StatusOK)
	tc.acceptCase(held)

	*tc.clock = time.Date(2026, 11, 30, 17, 0, 0, 0, time.UTC)
	tc.login()
	home := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(home, 300000, 400000, 300000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[2].ID), nil, http.StatusOK, nil)

	*tc.clock = time.Date(2027, 1, 5, 2, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-11-30", ReceiptNo: "AB-11111111"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[1].ID), store.PaymentInput{PaidAmount: 400000, PaidOn: "2026-12-01", ReceiptNo: "AB-22222222"}, http.StatusOK, nil)
	other := tc.caseWithConfirmedQuote(150000)
	otherMs := tc.setMilestones(other, 150000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", otherMs[0].ID), store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-31"}, http.StatusOK, nil)
	expensePath := fmt.Sprintf("/api/cases/%d/expenses", home)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "阿明", Trade: "水電", Amount: 80000, Paid: true, PaidOn: "2026-11-30"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 120000, Paid: true, PaidOn: "2026-12-01"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-12-31", Payee: "阿明", Trade: "水電", Amount: 20000, Paid: true, PaidOn: "2026-12-31"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-12-31", Payee: "阿明", Trade: "水電", Amount: 30000}, http.StatusCreated, nil)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2027-01-01", Payee: "阿明", Trade: "水電", Amount: 5000, Paid: true, PaidOn: "2027-01-01"}, http.StatusCreated, nil)

	november := tc.monthlyReport("2026-11")
	if november.From != "2026-11-01" || november.To != "2026-11-30" || november.AsOf != "2026-11-30" {
		t.Errorf("november range = %s..%s as of %s", november.From, november.To, november.AsOf)
	}
	if november.Received != 300000 || november.Spent != 80000 || november.Net != 220000 {
		t.Errorf("november received/spent/net = %d/%d/%d, want 300000/80000/220000", november.Received, november.Spent, november.Net)
	}
	if len(november.Collections) != 1 || november.Collections[0].ReceiptNo != "AB-11111111" || november.Collections[0].PaidOn != "2026-11-30" {
		t.Errorf("november collections = %+v", november.Collections)
	}
	if november.Outstanding != 0 || len(november.Receivables) != 0 {
		t.Errorf("november outstanding = %d %+v, want none: the request came on Taipei 12/1", november.Outstanding, november.Receivables)
	}
	if november.RetentionDue != 0 {
		t.Errorf("november retention due = %d, want 0", november.RetentionDue)
	}
	if november.Studio.Name != "木作設計工作室" {
		t.Errorf("studio = %+v", november.Studio)
	}

	december := tc.monthlyReport("2026-12")
	if december.Received != 550000 || december.Spent != 140000 || december.Net != 410000 || december.Unpaid != 30000 {
		t.Errorf("december received/spent/net/unpaid = %d/%d/%d/%d, want 550000/140000/410000/30000", december.Received, december.Spent, december.Net, december.Unpaid)
	}
	if len(december.Expenses) != 2 || len(december.UnpaidExpenses) != 1 || december.UnpaidExpenses[0].Amount != 30000 {
		t.Errorf("december expenses = %+v unpaid = %+v, want 2 paid and the unpaid one apart", december.Expenses, december.UnpaidExpenses)
	}
	wantCases := []store.ReportCaseCash{
		{CaseID: home, CaseName: "追加減測試", Received: 400000, Spent: 140000, Net: 260000},
		{CaseID: other, CaseName: "追加減測試", Received: 150000, Net: 150000},
	}
	if len(december.Cases) != 2 || december.Cases[0] != wantCases[0] || december.Cases[1] != wantCases[1] {
		t.Errorf("december cases = %+v, want %+v", december.Cases, wantCases)
	}
	wantPayees := []store.ReportPayeeTotal{{Payee: "冠軍建材", Amount: 120000, Count: 1}, {Payee: "阿明", Trade: "水電", Amount: 20000, Count: 1}}
	if len(december.Payees) != 2 || december.Payees[0] != wantPayees[0] || december.Payees[1] != wantPayees[1] {
		t.Errorf("december payees = %+v, want %+v", december.Payees, wantPayees)
	}
	if december.Outstanding != 300000 || december.Overdue != 300000 || len(december.Receivables) != 1 || december.Receivables[0].MilestoneID != ms[2].ID {
		t.Errorf("december outstanding = %d/%d %+v", december.Outstanding, december.Overdue, december.Receivables)
	}
	if december.Receivables[0].Status != domain.PaymentOverdue || december.Receivables[0].DaysOutstanding != 30 {
		t.Errorf("december receivable = %+v, want overdue 30 days", december.Receivables[0])
	}
	if december.RetentionDue != 50000 || len(december.Retention) != 1 || december.Retention[0].DueOn != "2026-12-20" {
		t.Errorf("december retention = %d %+v", december.RetentionDue, december.Retention)
	}

	current := tc.monthlyReport("")
	if current.Month != "2027-01" || current.AsOf != "2027-01-05" || current.Spent != 5000 {
		t.Errorf("current report = %s as of %s spent %d", current.Month, current.AsOf, current.Spent)
	}
}

func TestMonthlyReportCurrentMonthFollowsTaipei(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 31, 16, 30, 0, 0, time.UTC)
	tc.login()
	if report := tc.monthlyReport(""); report.Month != "2027-01" || report.From != "2027-01-01" || report.To != "2027-01-31" {
		t.Errorf("report = %s %s..%s, want January in Taipei", report.Month, report.From, report.To)
	}
}

func TestMonthlyReportRejectsBadMonths(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for _, month := range []string{"2026-13", "12-2026", "2027-01"} {
		var failure errorResponse
		tc.do(http.MethodGet, "/api/reports/monthly?month="+month, nil, http.StatusBadRequest, &failure)
		if failure.Error == "" {
			t.Errorf("month %s: empty error", month)
		}
	}
	tc.anonymous().do(http.MethodGet, "/api/reports/monthly", nil, http.StatusUnauthorized, nil)
}
