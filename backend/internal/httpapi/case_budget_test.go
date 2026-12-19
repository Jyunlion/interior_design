package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseBudgetDetail struct {
	store.CaseWithSummary
	BudgetQuote *store.BudgetQuote `json:"budgetQuote"`
}

func TestCaseBudgetIsSavedAndComparedWithLatestQuote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "budget": 1_200_000}, http.StatusCreated, &created)
	if created.Budget != 1_200_000 {
		t.Fatalf("created budget = %d", created.Budget)
	}
	path := fmt.Sprintf("/api/cases/%d", created.ID)
	var detail caseBudgetDetail
	tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
	if detail.BudgetQuote != nil {
		t.Fatalf("no quote yet, got %+v", detail.BudgetQuote)
	}

	tc.confirmedQuoteVersion(created.ID, item("木作", "櫃體", "式", 1000, 900000))
	second := tc.draftQuoteVersion(created.ID, item("木作", "櫃體", "式", 1000, 1_300_000))
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", second.ID), map[string]any{"items": []map[string]any{item("木作", "櫃體", "式", 1000, 1_300_000)}, "taxRate": 5}, http.StatusOK, nil)

	tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
	want := store.BudgetQuote{QuoteID: second.ID, Version: second.Version, Status: "draft", Total: 1_365_000, TaxRate: 5}
	if detail.BudgetQuote == nil || *detail.BudgetQuote != want {
		t.Fatalf("budgetQuote = %+v, want %+v", detail.BudgetQuote, want)
	}

	tc.do(http.MethodPut, path, map[string]any{"name": "林宅", "budget": 0}, http.StatusOK, nil)
	detail = caseBudgetDetail{}
	tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
	if detail.Budget != 0 || detail.BudgetQuote != nil {
		t.Fatalf("cleared budget still compared: %d %+v", detail.Budget, detail.BudgetQuote)
	}
}

func TestCaseBudgetMustBeInRange(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "budget": -1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "budget": 1_000_000_001}, http.StatusBadRequest, nil)
}

func TestIntakeBudgetCarriesIntoNewCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	var created store.CaseWithSummary
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{"name": "王小姐 大安", "budget": 1_500_000}, http.StatusCreated, &created)
	if created.Budget != 1_500_000 {
		t.Fatalf("case from intake budget = %d", created.Budget)
	}
}

func TestCaseBudgetCountsPendingChangeOrdersBesideContract(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "budget": 1_000_000}, http.StatusCreated, &created)
	tc.confirmedQuoteVersion(created.ID, item("木作", "櫃體", "式", 1000, 900_000))
	tc.approvedChangeOrder(created.ID, "加做書櫃", 1000, 80_000)
	tc.sentChangeOrder(created.ID, "加插座", 0)
	tc.sentChangeOrder(created.ID, "再加插座", 0)
	tc.draftChangeOrder(created.ID, "草稿不算", 1000, 50_000)

	var detail caseBudgetDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", created.ID), nil, http.StatusOK, &detail)
	if detail.BudgetQuote == nil || detail.BudgetQuote.PendingChangeCount != 2 {
		t.Fatalf("budgetQuote = %+v, want 2 pending change orders", detail.BudgetQuote)
	}
	if detail.Summary.ContractTotal != 980_000 || detail.Summary.PendingChangeTotal != 3_000 {
		t.Fatalf("contract %d pending %d", detail.Summary.ContractTotal, detail.Summary.PendingChangeTotal)
	}
}
