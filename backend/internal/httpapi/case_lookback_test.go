package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) lookbackOf(caseID int64) store.CaseLookback {
	tc.t.Helper()
	var lookback store.CaseLookback
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/lookback", caseID), nil, http.StatusOK, &lookback)
	return lookback
}

func tilesByArea(cost int64) map[string]any {
	return map[string]any{"trade": "泥作", "name": "浴室貼磚", "unit": "坪", "quantityMilli": 10000, "unitPrice": 5000, "unitCost": cost}
}

func (tc *testClient) finishedTiling(spent int64) int64 {
	tc.t.Helper()
	caseID := tc.taxedCase(tilesByArea(3000))
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿土", Trade: "泥作", Amount: spent, Note: "貼磚工資"})
	tc.acceptCase(caseID)
	return caseID
}

func (tc *testClient) catalogCost(name string) int64 {
	tc.t.Helper()
	var items []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog", nil, http.StatusOK, &items)
	for _, item := range items {
		if item.Name == name {
			return item.UnitCost
		}
	}
	tc.t.Fatalf("%q is not in the item library", name)
	return 0
}

func TestCaseLookbackAgreesWithTheProfitPages(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.taxedCase(tilesByArea(3000), marginItem("木作", "衣櫃", 1000, 100000, 60000))
	tc.decidedChangeOrder(caseID, "加做書桌", "", true, marginItem("木作", "書桌", 1000, 30000, 20000))
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-01", AgreedPay: agreedPay(30000)})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿土", Amount: 33600})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-02", Payee: "阿木", Trade: "木作", Amount: 90000})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-02", Payee: "全國電子", Trade: "家電", Amount: 32000, Reimbursable: true})
	tc.acceptCase(caseID)

	lookback, profit, margin := tc.lookbackOf(caseID), tc.profitOf(caseID), tc.marginOf(caseID)
	if lookback.Report == nil || lookback.Report.Profit != profit.Profit || lookback.Spent != margin.ExpenseTotal || lookback.QuotedCost != margin.EstimatedCost {
		t.Fatalf("lookback = %+v, want the totals of %+v and %+v", lookback, profit, margin)
	}
	wood, tiling := lookback.Trades[0], lookback.Trades[1]
	if wood.Trade != "木作" || wood.Gap != 10000 || wood.Recovered != 20000 || lookback.Absorbed != 13600 || lookback.Recovered != 20000 {
		t.Errorf("wood = %+v, absorbed %d, recovered %d", wood, lookback.Absorbed, lookback.Recovered)
	}
	if len(tiling.Expenses) != 1 || tiling.Expenses[0].Payee != "阿土" || tiling.Expenses[0].Amount != 33600 {
		t.Errorf("the payment without a trade is not under the trade of its crew: %+v", tiling)
	}
	if wood.Refusal != domain.LearnNoItems || len(wood.Changes) != 0 {
		t.Errorf("lump sums teach nothing: %+v", wood)
	}
	tc.do(http.MethodGet, "/api/cases/999999/lookback", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/lookback", caseID), nil, http.StatusUnauthorized, nil)
	if empty := tc.lookbackOf(tc.newCase("還沒報價")); empty.Report != nil || len(empty.Trades) != 0 {
		t.Errorf("a case without a contract = %+v", empty)
	}
}

func TestLearnedCostsReachTheItemLibraryAndCanBeUndone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.finishedTiling(33600)
	path := fmt.Sprintf("/api/cases/%d/lookback", caseID)
	change := tc.lookbackOf(caseID).Trades[0].Changes[0]
	if change.From != 3000 || change.To != 3360 {
		t.Fatalf("change = %+v, want 12%% more", change)
	}
	input := func(to int64) store.LearnCostsInput {
		return store.LearnCostsInput{Trade: "泥作", Items: []store.LearnCostItem{{ID: change.ID, From: change.From, To: to}}}
	}
	tc.do(http.MethodPost, path+"/learn", input(9999), http.StatusConflict, nil)
	tc.do(http.MethodPost, path+"/learn", store.LearnCostsInput{Trade: "泥作"}, http.StatusBadRequest, nil)

	var learned store.CaseLookback
	tc.do(http.MethodPost, path+"/learn", input(change.To), http.StatusOK, &learned)
	if learned.Trades[0].Learned == nil || len(learned.Trades[0].Changes) != 0 || tc.catalogCost("浴室貼磚") != 3360 {
		t.Fatalf("learned = %+v", learned.Trades[0])
	}
	if learned.QuotedCost != 30000 {
		t.Errorf("the signed quote changed: %d", learned.QuotedCost)
	}
	tc.do(http.MethodPost, path+"/learn", input(change.To), http.StatusConflict, nil)

	tc.do(http.MethodPost, path+"/unlearn", store.UnlearnCostsInput{Trade: "泥作"}, http.StatusOK, &learned)
	if learned.Kept != 0 || learned.Trades[0].Learned != nil || tc.catalogCost("浴室貼磚") != 3000 {
		t.Fatalf("undone = %+v, cost %d", learned.Trades[0], tc.catalogCost("浴室貼磚"))
	}

	tc.do(http.MethodPost, path+"/learn", input(change.To), http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/catalog/%d", change.ID), store.CatalogInput{Trade: "泥作", Name: "浴室貼磚", Unit: "坪", UnitPrice: 5000, UnitCost: 3500}, http.StatusOK, nil)
	tc.do(http.MethodPost, path+"/unlearn", store.UnlearnCostsInput{Trade: "泥作"}, http.StatusOK, &learned)
	if learned.Kept != 1 || tc.catalogCost("浴室貼磚") != 3500 {
		t.Errorf("undo overwrote a cost typed later: kept %d, cost %d", learned.Kept, tc.catalogCost("浴室貼磚"))
	}
}

func TestDraftQuoteRemembersTradesThatRanOver(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	older := tc.finishedTiling(33000)
	draft := tc.draftQuoteVersion(tc.newCase("新的案子"))
	if usual := tc.usualItems(draft.ID); usual.Lessons == nil || len(usual.Lessons) != 0 {
		t.Fatalf("one case is not a habit: %+v", usual.Lessons)
	}
	tc.finishedTiling(34200)
	if lessons := tc.usualItems(draft.ID).Lessons; len(lessons) != 1 || lessons[0] != (domain.TradeLesson{Key: "泥作", Trade: "泥作", Cases: 2, Percent: 12}) {
		t.Fatalf("lessons = %+v", lessons)
	}
	change := tc.lookbackOf(older).Trades[0].Changes[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/lookback/learn", older), store.LearnCostsInput{Trade: "泥作", Items: []store.LearnCostItem{{ID: change.ID, From: change.From, To: change.To}}}, http.StatusOK, nil)
	if lessons := tc.usualItems(draft.ID).Lessons; len(lessons) != 0 {
		t.Errorf("the hint stays after the costs were learned: %+v", lessons)
	}
}

func TestSampleCaseTeachesTheLibraryNothing(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	sample := env.createSample()
	if lookback := env.lookbackOf(sample); !lookback.Sample {
		t.Errorf("lookback = %+v, want it marked as the sample", lookback)
	}
	env.finishedTiling(34000)
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = FALSE WHERE id = $1`, sample); err != nil {
		t.Fatal(err)
	}
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = TRUE WHERE id = $1`, env.finishedTiling(35000)); err != nil {
		t.Fatal(err)
	}
	if lessons := env.usualItems(env.draftQuoteVersion(env.newCase("新的案子")).ID).Lessons; len(lessons) != 0 {
		t.Errorf("the sample case counts as a past case: %+v", lessons)
	}
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = FALSE`); err != nil {
		t.Fatal(err)
	}
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = TRUE WHERE id = $1`, sample); err != nil {
		t.Fatal(err)
	}
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/lookback/learn", sample), store.LearnCostsInput{Trade: "泥作", Items: []store.LearnCostItem{{ID: 1, From: 1, To: 2}}}, http.StatusConflict, nil)
}

func TestSearchFindsTheLookbackOfFinishedCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedTiling(33000)
	tc.newCase("還在談的案子")
	var found store.SearchAnswers
	tc.do(http.MethodGet, "/api/search/answers?q="+url.QueryEscape("結案檢討"), nil, http.StatusOK, &found)
	if len(found.Answers) != 1 || found.Answers[0].CaseID != finished || found.Answers[0].Kind != domain.AskLookback {
		t.Errorf("answers = %+v", found.Answers)
	}
}
