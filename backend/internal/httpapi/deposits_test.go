package httpapi

import (
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) addDeposit(caseID int64, input map[string]any) store.Deposit {
	tc.t.Helper()
	var deposit store.Deposit
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/deposits", caseID), input, http.StatusCreated, &deposit)
	return deposit
}

func (tc *testClient) rawGet(path string) string {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	if response.StatusCode != http.StatusOK {
		tc.t.Fatalf("GET %s: %d %s", path, response.StatusCode, body)
	}
	return string(body)
}

func (tc *testClient) ledgerRows(month string) [][]string {
	tc.t.Helper()
	rows, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(tc.rawGet("/api/ledger.csv?month="+month), "\xef\xbb\xbf"))).ReadAll()
	if err != nil {
		tc.t.Fatal(err)
	}
	return rows[1:]
}

func TestDepositRecordEditRefundAndDelete(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	path := fmt.Sprintf("/api/cases/%d/deposits", caseID)
	valid := map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-20", "expectedRefundOn": "2027-01-31", "note": "裝修保證金"}
	tc.anonymous().do(http.MethodPost, path, valid, http.StatusUnauthorized, nil)
	for _, patch := range []map[string]any{
		{"payee": " "},
		{"amount": 0},
		{"paidOn": "11/20"},
		{"expectedRefundOn": "2026-11-01"},
		{"interest": 1},
		{"expectedRefundOn": "soon"},
	} {
		body := map[string]any{}
		for k, v := range valid {
			body[k] = v
		}
		for k, v := range patch {
			body[k] = v
		}
		tc.do(http.MethodPost, path, body, http.StatusBadRequest, nil)
	}

	deposit := tc.addDeposit(caseID, valid)
	if deposit.Payee != "管委會" || deposit.Amount != 30000 || deposit.Overdue || deposit.RefundedOn != "" {
		t.Fatalf("created: %+v", deposit)
	}
	if summary := tc.caseSummary(caseID); summary.DepositsOutstanding != 30000 || summary.OverdueDeposits != 0 || summary.ExpenseTotal != 0 {
		t.Fatalf("summary after create: %+v", summary)
	}

	valid["expectedRefundOn"] = "2026-11-30"
	tc.do(http.MethodPut, fmt.Sprintf("/api/deposits/%d", deposit.ID), valid, http.StatusOK, &deposit)
	if !deposit.Overdue {
		t.Fatalf("expected refund date passed should be overdue: %+v", deposit)
	}
	if summary := tc.caseSummary(caseID); summary.OverdueDeposits != 1 {
		t.Fatalf("overdue summary: %+v", summary)
	}

	refund := fmt.Sprintf("/api/deposits/%d/refund", deposit.ID)
	tc.do(http.MethodPost, refund, map[string]any{"refundedOn": "2026-12-02", "refundedAmount": 25000}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, refund, map[string]any{"refundedOn": "2026-11-01", "refundedAmount": 25000}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, refund, map[string]any{"refundedOn": "2026-12-01", "refundedAmount": 30001}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, refund, map[string]any{"refundedOn": "2026-12-01", "refundedAmount": 25000}, http.StatusOK, &deposit)
	if deposit.RefundedOn != "2026-12-01" || deposit.RefundedAmount != 25000 || deposit.Overdue {
		t.Fatalf("refunded: %+v", deposit)
	}
	if summary := tc.caseSummary(caseID); summary.DepositsOutstanding != 0 || summary.OverdueDeposits != 0 {
		t.Fatalf("summary after refund: %+v", summary)
	}
	valid["amount"] = 20000
	tc.do(http.MethodPut, fmt.Sprintf("/api/deposits/%d", deposit.ID), valid, http.StatusBadRequest, nil)

	tc.do(http.MethodDelete, refund, nil, http.StatusOK, &deposit)
	if deposit.RefundedOn != "" || deposit.RefundedAmount != 0 || !deposit.Overdue {
		t.Fatalf("undo refund: %+v", deposit)
	}
	var listed []store.Deposit
	tc.do(http.MethodGet, path, nil, http.StatusOK, &listed)
	if len(listed) != 1 {
		t.Fatalf("listed: %+v", listed)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/deposits/%d", deposit.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/deposits/%d", deposit.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, path, nil, http.StatusOK, &listed)
	if len(listed) != 0 {
		t.Fatalf("after delete: %+v", listed)
	}
}

func TestDepositsShowInMoneyViewsButNotAsExpenses(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	paid := tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-12-01", "expectedRefundOn": "2026-12-20", "note": "裝修保證金"})
	late := tc.addDeposit(caseID, map[string]any{"payee": "房東", "amount": 10000, "paidOn": "2026-11-01", "expectedRefundOn": "2026-11-25"})
	tc.addDeposit(caseID, map[string]any{"payee": "其他", "amount": 2000, "paidOn": "2026-11-02"})
	refunded := tc.addDeposit(caseID, map[string]any{"payee": "停車場", "amount": 5000, "paidOn": "2026-11-03", "expectedRefundOn": "2026-11-28"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/refund", refunded.ID), map[string]any{"refundedOn": "2026-12-01", "refundedAmount": 4200}, http.StatusOK, nil)

	overview := tc.receivables()
	if overview.DepositsOutstanding != 42000 || len(overview.Deposits) != 3 || overview.Deposits[0].DepositID != late.ID || !overview.Deposits[0].Overdue {
		t.Fatalf("receivables deposits: %d %+v", overview.DepositsOutstanding, overview.Deposits)
	}
	if overview.SpentThisMonth != 0 || len(overview.Payables) != 0 || len(overview.Margins) != 0 {
		t.Fatalf("deposits must not count as expenses: %+v", overview)
	}

	flow := tc.cashFlow("", http.StatusOK)
	var deposits []store.CashFlowItem
	for _, week := range flow.Weeks {
		for _, item := range week.Items {
			if item.Kind == store.CashFlowDeposit {
				deposits = append(deposits, item)
			}
		}
	}
	if len(deposits) != 2 || deposits[0].Amount != 10000 || !deposits[0].Overdue || deposits[0].On != "2026-12-01" ||
		deposits[1].Amount != 30000 || deposits[1].On != "2026-12-20" || deposits[1].Direction != store.CashIn || deposits[1].Estimated {
		t.Fatalf("cash flow deposits: %+v", deposits)
	}

	token := tc.calendarFeedToken(http.MethodPost)
	_, feed := tc.anonymous().getCalendar(calendarPath(token), "", http.StatusOK)
	if !strings.Contains(feed, fmt.Sprintf("UID:deposit-%d-refund", paid.ID)) || !strings.Contains(feed, "DTSTART;VALUE=DATE:20261220") ||
		strings.Contains(feed, fmt.Sprintf("deposit-%d-refund", refunded.ID)) {
		t.Fatalf("calendar feed missing deposit refund:\n%s", feed)
	}

	kinds := []string{}
	for _, row := range tc.ledgerRows("2026-12") {
		kinds = append(kinds, row[0]+"|"+row[1]+"|"+row[3]+"|"+row[6]+"|"+row[7]+"|"+row[8])
	}
	want := "2026-12-01|押金支付|管委會|30000|已付|裝修保證金,2026-12-01|押金退還|停車場|4200|已退|被扣 800 元"
	if strings.Join(kinds, ",") != want {
		t.Fatalf("ledger rows = %v", kinds)
	}

	report := tc.monthlyReport("2026-12")
	if report.DepositsPaid != 30000 || report.DepositsRefunded != 4200 || len(report.DepositMoves) != 2 || report.Spent != 0 || report.Received != 0 {
		t.Fatalf("monthly report deposits: %+v", report)
	}
	*tc.clock = tc.clock.Add(24 * time.Hour)
	if november := tc.monthlyReport("2026-11"); november.DepositsPaid != 17000 || november.DepositsRefunded != 0 {
		t.Fatalf("november deposits: %d %d", november.DepositsPaid, november.DepositsRefunded)
	}
}

func TestDepositsNeverReachShareLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.addDeposit(caseID, map[string]any{"payee": "大樓管委會押金", "amount": 31234, "paidOn": "2026-11-01", "expectedRefundOn": "2026-11-20"})
	crewToken := tc.crewLink(caseID, "水電")
	progress := tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), http.StatusOK)
	peer := tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", caseID), http.StatusOK)
	client := tc.anonymous()
	for name, token := range map[string]string{"crew": crewToken, "progress": progress, "peer": peer} {
		body := strings.ReplaceAll(client.rawGet("/api/share/"+token), `"deposits":[]`, "")
		for _, secret := range []string{"大樓管委會押金", "31234", "deposit", "Deposit"} {
			if strings.Contains(body, secret) {
				t.Fatalf("%s link leaks %q: %s", name, secret, body)
			}
		}
	}
	export := tc.rawGet(fmt.Sprintf("/api/cases/%d/export", caseID))
	if !strings.Contains(export, "大樓管委會押金") {
		t.Fatalf("case export should include deposits: %s", export)
	}
}

func TestDeletingACaseRemovesItsDeposits(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	deposit := tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-20"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if overview := tc.receivables(); overview.DepositsOutstanding != 30000 {
		t.Fatalf("archived case deposits should still be waiting for refund: %+v", overview.Deposits)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/deposits/%d", deposit.ID), map[string]any{"payee": "管委會", "amount": 1, "paidOn": "2026-11-20"}, http.StatusNotFound, nil)
}

func TestAcceptedCaseCountsDepositsWithoutRefundDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	noDate := tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-20", "expectedRefundOn": "", "note": ""})
	tc.addDeposit(caseID, map[string]any{"payee": "房東", "amount": 10000, "paidOn": "2026-11-20", "expectedRefundOn": "2027-03-01", "note": ""})
	refunded := tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 5000, "paidOn": "2026-11-20", "expectedRefundOn": "", "note": ""})
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/refund", refunded.ID), map[string]any{"refundedOn": "2026-12-01", "refundedAmount": 5000}, http.StatusOK, nil)
	if summary := tc.caseSummary(caseID); summary.DepositsMissingRefundDate != 0 {
		t.Fatalf("before acceptance: %d", summary.DepositsMissingRefundDate)
	}

	tc.acceptCase(caseID)
	if summary := tc.caseSummary(caseID); summary.DepositsMissingRefundDate != 1 {
		t.Fatalf("after acceptance: %d", summary.DepositsMissingRefundDate)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	if body := tc.anonymous().rawGet("/api/share/" + progress.Token); strings.Contains(body, "depositsMissingRefundDate") {
		t.Fatal("progress share view leaks depositsMissingRefundDate")
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/deposits/%d", noDate.ID),
		map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-20", "expectedRefundOn": "2027-01-31", "note": ""}, http.StatusOK, nil)
	if summary := tc.caseSummary(caseID); summary.DepositsMissingRefundDate != 0 {
		t.Fatalf("after filling the date: %d", summary.DepositsMissingRefundDate)
	}
}
