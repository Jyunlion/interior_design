package httpapi

import (
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) recordPayment(id, amount int64, paidOn, receiptNo string) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", id), store.PaymentInput{PaidAmount: amount, PaidOn: paidOn, ReceiptNo: receiptNo}, http.StatusOK, &milestone)
	return milestone
}

func (tc *testClient) receivables() store.ReceivablesOverview {
	tc.t.Helper()
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	return overview
}

func (tc *testClient) ledgerIncome(month string) [][]string {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + "/api/ledger.csv?month=" + month)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatal(err)
	}
	rows, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(body), "\xef\xbb\xbf"))).ReadAll()
	if err != nil {
		tc.t.Fatal(err)
	}
	income := [][]string{}
	for _, row := range rows[1:] {
		if row[1] == "收入" {
			income = append(income, row)
		}
	}
	return income
}

func TestPartialPaymentKeepsShortfallReceivable(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(34920)
	milestone := tc.setMilestones(caseID, 34920)[0]
	tc.requestPayment(milestone.ID)

	partial := tc.recordPayment(milestone.ID, 30000, "2026-12-03", "AB-1")
	if partial.Status != domain.PaymentPartial || partial.PaidAmount != 30000 || partial.PaidAt != nil || partial.ReceiptNo != "AB-1" {
		t.Fatalf("after partial payment: status=%s paid=%d paidAt=%v receipt=%q", partial.Status, partial.PaidAmount, partial.PaidAt, partial.ReceiptNo)
	}
	if len(partial.Payments) != 1 || partial.Payments[0].Amount != 30000 || partial.Payments[0].PaidOn != "2026-12-03" || partial.Payments[0].ReceiptNo != "AB-1" {
		t.Fatalf("payments after partial = %+v", partial.Payments)
	}
	if partial.DueOn == "" {
		t.Fatalf("partial payment lost its due date")
	}

	overview := tc.receivables()
	if overview.Outstanding != 4920 || overview.Overdue != 0 || overview.Unbilled != 0 || overview.CollectedThisMonth != 30000 {
		t.Fatalf("receivables outstanding/overdue/unbilled/collected = %d/%d/%d/%d, want 4920/0/0/30000",
			overview.Outstanding, overview.Overdue, overview.Unbilled, overview.CollectedThisMonth)
	}
	if len(overview.Receivables) != 1 || overview.Receivables[0].Amount != 4920 || overview.Receivables[0].PaidAmount != 30000 || overview.Receivables[0].Status != domain.PaymentPartial {
		t.Fatalf("receivables = %+v", overview.Receivables)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", milestone.ID), nil, http.StatusConflict, nil)
	var renumbered store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/receipt-no", milestone.ID), receiptNoRequest{ReceiptNo: "AB-1a"}, http.StatusOK, &renumbered)
	if renumbered.ReceiptNo != "AB-1a" || renumbered.Payments[0].ReceiptNo != "AB-1a" {
		t.Fatalf("receipt number on partial payment = %+v", renumbered)
	}

	paid := tc.recordPayment(milestone.ID, 4920, "2026-12-05", "AB-2")
	if paid.Status != domain.PaymentPaid || paid.PaidAmount != 34920 || paid.PaidAt == nil || paid.ReceiptNo != "AB-2" || len(paid.Payments) != 2 {
		t.Fatalf("after second payment: %+v", paid)
	}
	if got := paid.PaidAt.In(domain.Taipei).Format(time.DateOnly); got != "2026-12-05" {
		t.Fatalf("paidAt = %s, want 2026-12-05", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestone.ID), store.PaymentInput{PaidAmount: 1, PaidOn: "2026-12-06"}, http.StatusConflict, nil)

	overview = tc.receivables()
	if overview.Outstanding != 0 || overview.CollectedThisMonth != 34920 || len(overview.Collections) != 2 {
		t.Fatalf("after full payment outstanding/collected/collections = %d/%d/%+v", overview.Outstanding, overview.CollectedThisMonth, overview.Collections)
	}

	income := tc.ledgerIncome("2026-12")
	if len(income) != 2 || income[0][0] != "2026-12-03" || income[1][0] != "2026-12-05" {
		t.Fatalf("ledger income rows = %v", income)
	}

	var report store.MonthlyReport
	tc.do(http.MethodGet, "/api/reports/monthly?month=2026-12", nil, http.StatusOK, &report)
	if report.Received != 34920 || len(report.Collections) != 2 || report.Collections[0].PaidAmount != 30000 || report.Collections[0].ReceiptNo != "AB-1a" || report.Collections[1].ReceiptNo != "AB-2" {
		t.Fatalf("monthly report received=%d collections=%+v", report.Received, report.Collections)
	}
}

func TestPartialPaymentAcrossMonthsInReports(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 11, 20, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(100000)
	milestone := tc.setMilestones(caseID, 100000)[0]
	tc.requestPayment(milestone.ID)
	tc.recordPayment(milestone.ID, 60000, "2026-11-25", "")
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	tc.recordPayment(milestone.ID, 40000, "2026-12-08", "")

	var november store.MonthlyReport
	tc.do(http.MethodGet, "/api/reports/monthly?month=2026-11", nil, http.StatusOK, &november)
	if november.Received != 60000 || november.Outstanding != 40000 || len(november.Receivables) != 1 || november.Receivables[0].PaidAmount != 60000 {
		t.Fatalf("november received/outstanding = %d/%d receivables %+v", november.Received, november.Outstanding, november.Receivables)
	}
	var december store.MonthlyReport
	tc.do(http.MethodGet, "/api/reports/monthly?month=2026-12", nil, http.StatusOK, &december)
	if december.Received != 40000 || december.Outstanding != 0 {
		t.Fatalf("december received/outstanding = %d/%d", december.Received, december.Outstanding)
	}
	if overview := tc.receivables(); overview.CollectedThisMonth != 40000 || overview.CollectedLastMonth != 60000 {
		t.Fatalf("collected this/last = %d/%d", overview.CollectedThisMonth, overview.CollectedLastMonth)
	}
}

func TestPartialPaymentOverdueRemainder(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(34920)
	milestone := tc.setMilestones(caseID, 34920)[0]
	tc.requestPayment(milestone.ID)
	tc.recordPayment(milestone.ID, 30000, "2026-12-03", "")

	*tc.clock = tc.clock.Add(time.Duration(domain.PaymentDueDays+2) * 24 * time.Hour)
	tc.login()
	if listed := tc.milestones(caseID)[0]; listed.Status != domain.PaymentOverdue || listed.PaidAmount != 30000 {
		t.Fatalf("overdue partial = %s/%d", listed.Status, listed.PaidAmount)
	}
	overview := tc.receivables()
	if overview.Outstanding != 4920 || overview.Overdue != 4920 {
		t.Fatalf("outstanding/overdue = %d/%d, want 4920/4920", overview.Outstanding, overview.Overdue)
	}
	if summary := tc.caseSummary(caseID); summary.OverduePaymentsCount != 1 || summary.PaidTotal != 30000 {
		t.Fatalf("case summary overdue/paid = %d/%d", summary.OverduePaymentsCount, summary.PaidTotal)
	}
}

func TestWaiveShortfallClosesMilestone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(34920)
	milestone := tc.setMilestones(caseID, 34920)[0]
	path := fmt.Sprintf("/api/payments/%d/waive-shortfall", milestone.ID)
	tc.do(http.MethodPost, path, nil, http.StatusConflict, nil)
	tc.requestPayment(milestone.ID)
	tc.do(http.MethodPost, path, nil, http.StatusConflict, nil)
	tc.recordPayment(milestone.ID, 30000, "2026-12-03", "")
	tc.anonymous().do(http.MethodPost, path, nil, http.StatusUnauthorized, nil)

	*tc.clock = time.Date(2026, 12, 6, 2, 0, 0, 0, time.UTC)
	var waived store.PaymentMilestone
	tc.do(http.MethodPost, path, nil, http.StatusOK, &waived)
	if waived.Status != domain.PaymentPaid || waived.WaivedAmount != 4920 || waived.PaidAmount != 30000 || waived.PaidAt == nil {
		t.Fatalf("waived = %+v", waived)
	}
	if got := waived.PaidAt.In(domain.Taipei).Format(time.DateOnly); got != "2026-12-06" {
		t.Fatalf("waived paidAt = %s, want the day it was closed", got)
	}
	tc.do(http.MethodPost, path, nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/payments/999999/waive-shortfall", nil, http.StatusNotFound, nil)

	overview := tc.receivables()
	if overview.Outstanding != 0 || overview.Unbilled != 0 || overview.CollectedThisMonth != 30000 {
		t.Fatalf("after waiver outstanding/unbilled/collected = %d/%d/%d", overview.Outstanding, overview.Unbilled, overview.CollectedThisMonth)
	}
	if settlement := tc.settlementOverview(caseID).Current; settlement.Balance != 0 || settlement.WaivedTotal != 4920 || settlement.PaidTotal != 30000 {
		t.Fatalf("settlement after waiver paid/waived/balance = %d/%d/%d", settlement.PaidTotal, settlement.WaivedTotal, settlement.Balance)
	}
}

func TestOverpaymentClosesMilestone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(34920)
	milestone := tc.setMilestones(caseID, 34920)[0]
	paid := tc.recordPayment(milestone.ID, 35000, "2026-12-03", "")
	if paid.Status != domain.PaymentPaid || paid.PaidAmount != 35000 || paid.WaivedAmount != 0 {
		t.Fatalf("overpaid = %+v", paid)
	}
}

func TestClientSeesPartialPayment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.discountedCase()
	ms := tc.setMilestones(caseID, 300000, 200000)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	requested := tc.requestPayment(ms[0].ID)
	tc.recordPayment(ms[0].ID, 250000, "2026-12-03", "AB-1")

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusOK, &view)
	if view.Payment == nil || view.Payment.Status != domain.PaymentPartial || view.Payment.PaidAmount != 250000 || len(view.Payment.Payments) != 1 {
		t.Fatalf("payment share view = %+v", view.Payment)
	}

	money, _ := tc.progressMoney(progress.Token)
	line := money.Construction.Lines[0]
	if line.Status != domain.PaymentPartial || line.PaidAmount != 250000 || line.PaidOn != "2026-12-03" || line.DueOn == "" || line.Token == "" {
		t.Fatalf("money line = %+v", line)
	}
	if money.Construction.Paid != 250000 || money.Construction.Remaining != 250000 {
		t.Fatalf("construction paid/remaining = %d/%d", money.Construction.Paid, money.Construction.Remaining)
	}
	todos := tc.progressTodos(progress.Token)
	if !strings.Contains(todoSummary(todos), "payment|第 1 期|50000|") {
		t.Fatalf("todos = %s", todoSummary(todos))
	}

	overview := tc.settlementOverview(caseID)
	if overview.Current.PaidTotal != 250000 || overview.Current.Balance != 250000 {
		t.Fatalf("settlement paid/balance = %d/%d", overview.Current.PaidTotal, overview.Current.Balance)
	}
}

func TestEachPaymentOfAnInstallmentIsItsOwnCollection(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestone := tc.setMilestones(caseID, 100000)[0]
	tc.recordPayment(milestone.ID, 30000, "2026-12-01", "")
	paid := tc.recordPayment(milestone.ID, 20000, "2026-12-01", "")
	recorded := map[int64]bool{paid.Payments[0].ID: true, paid.Payments[1].ID: true}

	collections, report := tc.receivables().Collections, tc.monthlyReport("2026-12").Collections
	if len(collections) != 2 || !recorded[collections[0].PaymentID] || !recorded[collections[1].PaymentID] || collections[0].PaymentID == collections[1].PaymentID {
		t.Fatalf("collections = %+v", collections)
	}
	if len(report) != 2 || !recorded[report[0].PaymentID] || !recorded[report[1].PaymentID] || report[0].PaymentID == report[1].PaymentID {
		t.Fatalf("report collections = %+v", report)
	}
}
