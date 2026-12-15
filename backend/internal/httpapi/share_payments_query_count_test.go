package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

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
		{tc, fmt.Sprintf("/api/cases/%d/client-todos", caseID), 21},
		{anonymous, "/api/share/" + progressToken, 51},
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
