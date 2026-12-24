package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseWithEveryPaymentKind() (int64, string) {
	tc.t.Helper()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(caseID, "追加層板", 1000, 30000)
	milestones := tc.setMilestones(caseID, 60000, 70000)
	tc.requestPayment(milestones[0].ID)
	tc.recordPayment(milestones[0].ID, 60000, "2026-12-03", "")
	tc.requestPayment(milestones[1].ID)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費", "amount": 60000}, http.StatusCreated, &fee)
	tc.requestPayment(fee.ID)
	fridge := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "全國電子", Amount: 32000, Note: "冰箱", Paid: true, Reimbursable: true})
	var advance store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/advances", caseID), store.AdvanceBillInput{ExpenseIDs: []int64{fridge.ID}}, http.StatusCreated, &advance)
	tc.requestPayment(advance.ID)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	return caseID, progress.Token
}

func caseLoads(statements []string) int {
	loads := 0
	for _, statement := range statements {
		if strings.HasPrefix(statement, "SELECT id, name, client_name,") && strings.HasSuffix(statement, " FROM cases WHERE id = $1") {
			loads++
		}
	}
	return loads
}

func TestCasePaymentPagesLoadTheCaseOnceAndStayUnderQueryBudgets(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID, progressToken := tc.caseWithEveryPaymentKind()
	anonymous := tc.anonymous()
	budgets := []struct {
		client     *testClient
		path       string
		maxQueries int
	}{
		{tc, fmt.Sprintf("/api/cases/%d/payments", caseID), 15},
		{tc, fmt.Sprintf("/api/cases/%d/client-todos", caseID), 20},
		{anonymous, "/api/share/" + progressToken, 42},
	}
	for _, budget := range budgets {
		tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "觸發快取更新"}, http.StatusCreated, nil)
		mark := counter.mark()
		budget.client.do(http.MethodGet, budget.path, nil, http.StatusOK, nil)
		statements := counter.since(mark)
		t.Logf("GET %s: %d queries", budget.path, len(statements))
		if loads := caseLoads(statements); loads != 1 {
			t.Errorf("GET %s loaded the case %d times, want once", budget.path, loads)
		}
		if len(statements) > budget.maxQueries {
			t.Errorf("GET %s ran %d queries, budget %d:\n%s", budget.path, len(statements), budget.maxQueries, strings.Join(statements, "\n"))
		}
	}
}

func siteWideMilestoneReads(statements []string) []string {
	return activeMilestoneReads(statements, func(statement string) bool { return !strings.Contains(statement, "c.id = $") })
}

func activeMilestoneReads(statements []string, keep func(string) bool) []string {
	reads := []string{}
	for _, statement := range statements {
		if strings.Contains(statement, "FROM payment_milestones m JOIN cases c ON c.id = m.case_id") &&
			strings.Contains(statement, "c.archived_at IS NULL") && keep(statement) {
			reads = append(reads, statement)
		}
	}
	return reads
}

func countMatching(statements []string, fragment string) int {
	count := 0
	for _, statement := range statements {
		if strings.Contains(statement, fragment) {
			count++
		}
	}
	return count
}

func TestSingleCaseSummaryReadsOnlyThatCaseAndMatchesTheList(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID, progressToken := tc.caseWithEveryPaymentKind()
	otherID, _ := tc.caseWithEveryPaymentKind()
	archivedID := tc.newCase("已封存")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archivedID), nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(30 * 24 * time.Hour)
	tc.login()
	listed := tc.listedCases()
	for _, id := range []int64{caseID, otherID} {
		mark := counter.mark()
		var detail store.CaseWithSummary
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", id), nil, http.StatusOK, &detail)
		if reads := siteWideMilestoneReads(counter.since(mark)); len(reads) > 0 {
			t.Errorf("GET /api/cases/%d read every case's milestones:\n%s", id, strings.Join(reads, "\n"))
		}
		if !reflect.DeepEqual(detail.Summary, listed[id]) {
			t.Errorf("case %d detail summary %+v, list %+v", id, detail.Summary, listed[id])
		}
		if detail.Summary.PaymentOverdueCount == 0 || detail.Summary.PendingTransferReports != 0 {
			t.Errorf("case %d should have overdue payments: %+v", id, detail.Summary)
		}
	}
	mark := counter.mark()
	tc.anonymous().do(http.MethodGet, "/api/share/"+progressToken, nil, http.StatusOK, nil)
	if reads := siteWideMilestoneReads(counter.since(mark)); len(reads) > 0 {
		t.Errorf("progress link read every case's milestones:\n%s", strings.Join(reads, "\n"))
	}
	mark = counter.mark()
	tc.do(http.MethodGet, "/api/cases?archived=true", nil, http.StatusOK, nil)
	if reads := activeMilestoneReads(counter.since(mark), func(string) bool { return true }); len(reads) > 0 {
		t.Errorf("archived list read receivables or retention:\n%s", strings.Join(reads, "\n"))
	}
}

func TestProgressLinkReadsQuotesAndSelectionsOnce(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID, progressToken := tc.caseWithEveryPaymentKind()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, nil)
	mark := counter.mark()
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+progressToken, nil, http.StatusOK, &view)
	statements := counter.since(mark)
	t.Logf("progress link with a selections link: %d queries", len(statements))
	for _, read := range []string{" FROM quotes WHERE case_id = $1 ORDER BY version DESC", "FROM line_items WHERE ", "FROM photos WHERE case_id = $1", "FROM share_links WHERE case_id = $1 AND revoked_at IS NULL",
		" FROM material_selections WHERE case_id = $1 ORDER BY"} {
		if reads := countMatching(statements, read); reads != 1 {
			t.Errorf("progress link ran %q %d times, want once", read, reads)
		}
	}
	if view.Progress == nil || view.Progress.Quote == nil || len(view.Progress.Todos) == 0 {
		t.Fatalf("progress view lost the quote or todos: %+v", view.Progress)
	}
	hasSelections := false
	for _, todo := range view.Progress.Todos {
		hasSelections = hasSelections || todo.Kind == todoSelections
	}
	if !hasSelections {
		t.Errorf("progress todos lost the selections todo: %+v", view.Progress.Todos)
	}
}
