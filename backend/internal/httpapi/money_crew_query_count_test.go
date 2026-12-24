package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type moneyCrewCase struct {
	caseID       int64
	paymentToken string
}

func (tc *testClient) moneyCrewCase(crewName string) moneyCrewCase {
	tc.t.Helper()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(caseID, 60000, 40000)
	tc.requestPayment(milestones[0].ID)
	tc.recordPayment(milestones[0].ID, 60000, "2026-12-03", "")
	requested := tc.requestPayment(milestones[1].ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID),
		store.ExpenseInput{SpentOn: "2026-12-05", Payee: crewName, Trade: "水電", Amount: 20000, Paid: true}, http.StatusCreated, nil)
	tc.claimOnNewLink(caseID, "水電", crewName, crewName, 3000, "代墊材料")
	tc.newIntake("新客", "")
	return moneyCrewCase{caseID: caseID, paymentToken: requested.ShareToken}
}

func TestMoneyAndCrewPagesQueryCountsDoNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "工作室", "issuesInvoices": true}, http.StatusOK, nil)
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}, Phone: "0912-345-678"}, http.StatusCreated, &ming)
	var statement struct {
		Token string `json:"token"`
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", ming.ID), nil, http.StatusOK, &statement)
	first := tc.moneyCrewCase("阿明")

	paths := []string{
		"/api/cases",
		"/api/client-intakes",
		"/api/day-reminders?day=2026-12-16",
		"/api/receivables",
		"/api/uninvoiced-payments",
		"/api/crew-contacts",
		"/api/crew-book",
		fmt.Sprintf("/api/crew-contacts/%d", ming.ID),
		fmt.Sprintf("/api/cases/%d/crew-claims", first.caseID),
		fmt.Sprintf("/api/cases/%d/payments", first.caseID),
		"/api/share/" + first.paymentToken,
		"/api/share/" + statement.Token,
	}
	queriesOf := func(path string) int64 {
		tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "觸發快取更新"}, http.StatusCreated, nil)
		before := counter.count.Load()
		tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	few := map[string]int64{}
	for _, path := range paths {
		few[path] = queriesOf(path)
	}

	for range 3 {
		tc.moneyCrewCase("阿明")
	}
	tc.moneyCrewCase("明哥")

	for _, path := range paths {
		if many := queriesOf(path); many != few[path] {
			t.Fatalf("GET %s ran %d queries with one case and %d with five", path, few[path], many)
		}
	}
}
