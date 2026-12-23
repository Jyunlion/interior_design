package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) matchBankStatement(text string) store.BankStatementMatch {
	tc.t.Helper()
	var match store.BankStatementMatch
	tc.do(http.MethodPost, "/api/bank-statements/match", store.BankStatementInput{Text: text}, http.StatusOK, &match)
	return match
}

const sampleStatement = "交易日期\t摘要\t支出\t存入\t餘額\t備註\n" +
	"115/12/10\t跨行轉入\t\t30,000\t1,030,000\t822*****12345\n" +
	"2026/12/11\t轉帳\t\t50,000\t1,080,000\t\n" +
	"2026/12/12\t提款\t3,000\t\t1,077,000\t\n" +
	"2026/12/13\t匯入\t\t77,777\t1,154,777\t\n"

func TestBankStatementSuggestsReportsAndInstallmentsUntilConfirmed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	_, reported := tc.requestedMilestoneFor("陳先生", 30000, 20000)
	_, older := tc.requestedMilestoneFor("林小姐", 50000, 10000)
	*tc.clock = time.Date(2026, 12, 5, 2, 0, 0, 0, time.UTC)
	_, newer := tc.requestedMilestoneFor("張太太", 50000, 10000)
	*tc.clock = time.Date(2026, 12, 14, 2, 0, 0, 0, time.UTC)
	tc.anonymous().do(http.MethodPost, "/api/share/"+reported[0].ShareToken+"/transfer", transferInput(30000, "2026-12-10", "12345"), http.StatusCreated, nil)

	match := tc.matchBankStatement(sampleStatement)
	if match.IgnoredLines != 1 || len(match.Lines) != 3 {
		t.Fatalf("match = %+v", match)
	}
	first, second, third := match.Lines[0], match.Lines[1], match.Lines[2]
	if first.Date != "2026-12-10" || first.Amount != 30000 || first.Tail != "12345" || first.Confidence != domain.DepositAmountTail ||
		first.Suggestion == nil || first.Suggestion.Kind != store.BankMatchReport || first.Suggestion.MilestoneID != reported[0].ID ||
		first.Suggestion.ClientName != "陳先生" || first.Suggestion.AccountLast5 != "12345" {
		t.Fatalf("first line = %+v suggestion %+v", first, first.Suggestion)
	}
	if second.Confidence != domain.DepositAmbiguous || second.Suggestion != nil || len(second.Alternatives) != 2 ||
		second.Alternatives[0].ID != older[0].ID || second.Alternatives[1].ID != newer[0].ID {
		t.Fatalf("second line = %+v suggestion %+v", second, second.Suggestion)
	}
	named := tc.matchBankStatement("2026/12/11 轉帳 50,000 1,080,000 張太太").Lines[0]
	if named.Confidence != domain.DepositAmountOnly || !named.NameMatch || named.Suggestion == nil || named.Suggestion.ID != newer[0].ID {
		t.Fatalf("named line = %+v suggestion %+v", named, named.Suggestion)
	}
	if third.Confidence != domain.DepositNoMatch || third.Suggestion != nil || len(third.Alternatives) != 0 {
		t.Fatalf("third line = %+v", third)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", older[0].ID),
		store.PaymentInput{PaidAmount: second.Amount, PaidOn: second.Date, Method: store.PaymentMethodTransfer}, http.StatusOK, nil)
	var report store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", first.Suggestion.ID),
		store.PaymentInput{PaidAmount: first.Amount, PaidOn: first.Date, AccountLast5: first.Tail}, http.StatusOK, &report)
	if report.Status != domain.PaymentPaid || report.Payments[0].PaidOn != "2026-12-10" {
		t.Fatalf("recorded report = %+v", report)
	}

	again := tc.matchBankStatement(sampleStatement)
	if again.Lines[0].Confidence != domain.DepositRecorded || again.Lines[1].Confidence != domain.DepositRecorded {
		t.Fatalf("after confirming = %+v", again.Lines)
	}
	if first := again.Lines[0].Recorded; first == nil || first.CaseID != reported[0].CaseID || first.ClientName != "陳先生" || first.Name != reported[0].Label {
		t.Fatalf("first recorded payment = %+v", first)
	}
	if second := again.Lines[1].Recorded; second == nil || second.CaseID != older[0].CaseID || second.CaseName == "" || second.ClientName != "林小姐" || again.Lines[2].Recorded != nil {
		t.Fatalf("second recorded payment = %+v, unmatched line = %+v", second, again.Lines[2].Recorded)
	}
	if len(again.Lines[1].Alternatives) != 0 {
		t.Fatalf("recorded line keeps alternatives: %+v", again.Lines[1])
	}
	newerLine := tc.matchBankStatement("2026/12/15 轉入 50,000 2,000,000")
	if newerLine.Lines[0].Suggestion == nil || newerLine.Lines[0].Suggestion.ID != newer[0].ID {
		t.Fatalf("remaining installment = %+v", newerLine.Lines)
	}
}

func TestBankStatementUsesPastAccountTailAndSettlementBatches(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	_, plain := tc.requestedMilestoneFor("路人", 60000, 10000)
	_, ms := tc.requestedMilestoneFor("老客戶", 60000, 10000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID),
		store.PaymentInput{PaidAmount: 1000, PaidOn: "2026-12-01", Method: store.PaymentMethodTransfer, AccountLast5: "67890"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", plain[0].ID),
		store.PaymentInput{PaidAmount: 1000, PaidOn: "2026-12-01", Method: store.PaymentMethodCash}, http.StatusOK, nil)

	match := tc.matchBankStatement("2026/12/09 轉入 59,000 帳號 0001234567890")
	if line := match.Lines[0]; line.Confidence != domain.DepositAmountTail || line.Suggestion == nil || line.Suggestion.ID != ms[0].ID {
		t.Fatalf("tail from past payment = %+v suggestion %+v", line, line.Suggestion)
	}

	caseID, _, token := tc.confirmedSettlementWithRequests()
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/transfer", transferInput(180000, "2026-12-09", "54321"), http.StatusCreated, nil)
	listed := tc.milestones(caseID)
	batch := tc.matchBankStatement("2026/12/09 跨行轉入 180,000 900,000 54321").Lines[0]
	if batch.Confidence != domain.DepositAmountTail || batch.Suggestion == nil || batch.Suggestion.Kind != store.BankMatchBatch ||
		batch.Suggestion.ID != *listed[1].TransferReports[0].BatchID || batch.Suggestion.Amount != 180000 ||
		!strings.Contains(batch.Suggestion.Name, listed[1].Name) || !strings.Contains(batch.Suggestion.Name, listed[2].Name) {
		t.Fatalf("batch line = %+v suggestion %+v", batch, batch.Suggestion)
	}
}

func TestBankStatementRejectsEmptyAndOversizedText(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/bank-statements/match", store.BankStatementInput{Text: "x"}, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPost, "/api/bank-statements/match", store.BankStatementInput{Text: "  \n"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/bank-statements/match", store.BankStatementInput{Text: strings.Repeat("1", domain.MaxBankStatementBytes+1)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/bank-statements/match", map[string]string{"text": "a", "extra": "b"}, http.StatusBadRequest, nil)
	if match := tc.matchBankStatement("帳戶明細\n沒有日期的列"); len(match.Lines) != 0 {
		t.Fatalf("lines = %+v", match.Lines)
	}
}

func TestBankStatementQueryCountDoesNotGrowWithLinesOrReceivables(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	_, ms := tc.requestedMilestoneFor("陳先生", 30000, 20000)
	tc.anonymous().do(http.MethodPost, "/api/share/"+ms[0].ShareToken+"/transfer", transferInput(30000, "2026-12-09", "12345"), http.StatusCreated, nil)
	queries := func(text string) int64 {
		before := counter.count.Load()
		tc.matchBankStatement(text)
		return counter.count.Load() - before
	}
	few := queries("2026/12/09 轉入 30,000 1,000,000")
	for _, name := range []string{"林小姐", "張太太", "王先生"} {
		_, more := tc.requestedMilestoneFor(name, 40000, 10000)
		tc.anonymous().do(http.MethodPost, "/api/share/"+more[0].ShareToken+"/transfer", transferInput(40000, "2026-12-09", "11111"), http.StatusCreated, nil)
	}
	many := queries(strings.Repeat("2026/12/09 轉入 30,000 1,000,000\n2026/12/08 轉入 40,000 1,000,000\n", 20))
	if many != few || few > 5 {
		t.Fatalf("POST /api/bank-statements/match ran %d queries with one receivable and %d with many (budget 5)", few, many)
	}
}

func TestBankStatementSuggestsPartialPaymentWithoutRecordingIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	_, ms := tc.requestedMilestoneFor("陳先生", 100000, 20000)

	line := tc.matchBankStatement("2026/12/10 跨行轉入 40,000 1,000,000").Lines[0]
	if line.Confidence != domain.DepositPartial || line.Suggestion == nil || line.Suggestion.Kind != store.BankMatchMilestone ||
		line.Suggestion.ID != ms[0].ID || line.Suggestion.Amount != 100000 {
		t.Fatalf("partial line = %+v suggestion %+v", line, line.Suggestion)
	}
	if got := tc.milestones(ms[0].CaseID); got[0].PaidAmount != 0 {
		t.Fatalf("suggesting recorded a payment: %+v", got[0])
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID),
		store.PaymentInput{PaidAmount: line.Amount, PaidOn: line.Date, Method: store.PaymentMethodTransfer}, http.StatusOK, nil)
	if got := tc.milestones(ms[0].CaseID); got[0].PaidAmount != 40000 || got[0].Status == domain.PaymentPaid {
		t.Fatalf("partial payment = %+v", got[0])
	}

	again := tc.matchBankStatement("2026/12/10 跨行轉入 40,000 1,000,000\n2026/12/11 轉入 70,000 1,070,000\n2026/12/12 轉入 30,000 1,100,000")
	if again.Lines[0].Confidence != domain.DepositRecorded {
		t.Fatalf("recorded partial = %+v", again.Lines[0])
	}
	if above := again.Lines[1]; above.Confidence != domain.DepositNoMatch || above.Suggestion != nil {
		t.Fatalf("deposit above remaining = %+v", above)
	}
	if next := again.Lines[2]; next.Confidence != domain.DepositPartial || next.Suggestion == nil || next.Suggestion.Amount != 60000 {
		t.Fatalf("second partial = %+v suggestion %+v", next, next.Suggestion)
	}
}
