package httpapi

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) matchExpenseStatement(text string) store.ExpenseStatementMatch {
	tc.t.Helper()
	var match store.ExpenseStatementMatch
	tc.do(http.MethodPost, "/api/bank-statements/match-expenses", store.BankStatementInput{Text: text}, http.StatusOK, &match)
	return match
}

const sampleCardStatement = "消費日 入帳日 消費明細 新臺幣金額\n" +
	"12/03 12/05 特力屋 1,200\n" +
	"12/08 12/09 冠軍建材 12,600\n" +
	"12/10 12/11 全國電子 8,800\n" +
	"12/12 12/12 本期繳款 -20,000\n"

func TestExpenseStatementMatchesRecordedExpensesAndUnpaidPayables(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 14, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	recorded := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "特力屋", Amount: 1200, Paid: true, PaidOn: "2026-12-05"})
	payable := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "冠軍建材", Trade: "泥作", Amount: 12600})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-28", Payee: "特力屋", Amount: 1200, Paid: true, PaidOn: "2026-11-28"})

	match := tc.matchExpenseStatement(sampleCardStatement)
	if match.IgnoredLines != 1 || len(match.Lines) != 3 {
		t.Fatalf("match = %+v", match)
	}
	first, second, third := match.Lines[0], match.Lines[1], match.Lines[2]
	if first.Status != domain.ExpenseRecorded || first.Recorded == nil || first.Recorded.ID != recorded.ID || first.Recorded.DayGap != 2 || first.Recorded.CaseName != "王宅" {
		t.Fatalf("first line = %+v recorded %+v", first, first.Recorded)
	}
	if second.Status != domain.ExpensePossible || len(second.Possible) != 1 || second.Possible[0].ID != payable.ID || second.Possible[0].Paid || second.Possible[0].Trade != "泥作" {
		t.Fatalf("second line = %+v", second)
	}
	if third.Status != domain.ExpenseMissing || third.Merchant != "全國電子" || third.Date != "2026-12-10" || third.Amount != 8800 || len(third.Possible) != 0 {
		t.Fatalf("third line = %+v", third)
	}

	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{payable.ID}, PaidOn: second.Date}, http.StatusOK, nil)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: third.Date, Payee: third.Merchant, Trade: "家電", Amount: third.Amount, Paid: true, PaidOn: third.Date})

	again := tc.matchExpenseStatement(sampleCardStatement)
	for i, line := range again.Lines {
		if line.Status != domain.ExpenseRecorded {
			t.Fatalf("line %d after recording = %+v", i, line)
		}
	}
}

func TestExpenseStatementListsThePayeeNamedInTheMemoFirst(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 16, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	closer := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-16", Payee: "大華木作", Trade: "木作", Amount: 35000})
	named := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-02", Payee: "阿明水電", Trade: "水電", Amount: 35000})
	line := tc.matchExpenseStatement("2026/12/16 跨行轉出 35,000 1,315,000 非常非常非常長的銀行摘要文字會被截短顯示所以姓名要從整列原文找才行 網路銀行約定轉帳交易序號 阿明水電").Lines[0]
	if line.Status != domain.ExpensePossible || len(line.Possible) != 2 || line.Possible[0].ID != named.ID || line.Possible[1].ID != closer.ID {
		t.Fatalf("line = %+v", line)
	}
}

func TestExpenseStatementRejectsEmptyAndOversizedText(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/bank-statements/match-expenses", store.BankStatementInput{Text: "x"}, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPost, "/api/bank-statements/match-expenses", store.BankStatementInput{Text: " \n"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/bank-statements/match-expenses", store.BankStatementInput{Text: strings.Repeat("1", domain.MaxBankStatementBytes+1)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/bank-statements/match-expenses", map[string]string{"text": "a", "extra": "b"}, http.StatusBadRequest, nil)
	if match := tc.matchExpenseStatement("信用卡帳單\n沒有日期的列"); len(match.Lines) != 0 {
		t.Fatalf("lines = %+v", match.Lines)
	}
}

func TestExpenseStatementQueryCountDoesNotGrowWithLinesOrExpenses(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 14, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "特力屋", Amount: 1200, Paid: true, PaidOn: "2026-12-05"})
	queries := func(text string) int64 {
		before := counter.count.Load()
		tc.matchExpenseStatement(text)
		return counter.count.Load() - before
	}
	few := queries("2026/12/05 特力屋 1,200")
	for _, name := range []string{"林宅", "張宅", "陳宅"} {
		other := tc.newCase(name)
		tc.addExpense(other, store.ExpenseInput{SpentOn: "2026-12-06", Payee: "冠軍建材", Amount: 5000})
		tc.addExpense(other, store.ExpenseInput{SpentOn: "2026-12-06", Payee: "阿明", Amount: 6000, Paid: true, PaidOn: "2026-12-07"})
	}
	many := queries(strings.Repeat("2026/12/05 特力屋 1,200\n2026/12/07 冠軍建材 5,000\n", 20))
	if many != few || few > 3 {
		t.Fatalf("POST /api/bank-statements/match-expenses ran %d queries with one expense and %d with many (budget 3)", few, many)
	}
}
