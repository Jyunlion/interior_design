package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) cashGap(caseID int64) store.CaseCashGap {
	tc.t.Helper()
	var gap store.CaseCashGap
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/cash-gap", caseID), nil, http.StatusOK, &gap)
	return gap
}

func (tc *testClient) changeTerms(caseID int64, changes []store.InstallmentTermsChange, wantStatus int) paymentsResponse {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/installment-terms", caseID), store.InstallmentTermsInput{Changes: changes}, wantStatus, &payments)
	return payments
}

func lineWithCost(trade, name string, price, cost int64) map[string]any {
	line := item(trade, name, "式", 1000, price)
	line["unitCost"] = cost
	return line
}

func (tc *testClient) gapCase(startOn, finishOn string, items ...map[string]any) (caseID, quoteID int64) {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "周宅", "startOn": startOn, "finishOn": finishOn}, http.StatusCreated, &c)
	quote := tc.newQuote(c.ID)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusOK, nil)
	return c.ID, quote.ID
}

func (tc *testClient) confirmQuote(quoteID int64) {
	tc.t.Helper()
	tc.confirmQuoteLink(tc.quoteAction(quoteID, "send", http.StatusOK).ShareToken, http.StatusOK)
}

func (tc *testClient) percentInstallments(caseID, total int64, names []string, percents []int64) []store.PaymentMilestone {
	tc.t.Helper()
	inputs := make([]store.MilestoneInput, len(names))
	for i, name := range names {
		inputs[i] = store.MilestoneInput{Name: name, Amount: total * percents[i] / 100, PercentMilli: percents[i] * domain.MilliPercent}
	}
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: inputs}, http.StatusOK, &payments)
	return payments.Milestones
}

func applied(suggestion domain.CashGapSuggestion) (forward, back []store.InstallmentTermsChange) {
	for _, change := range suggestion.Changes {
		forward = append(forward, store.InstallmentTermsChange{ID: change.ID, Before: change.Before, After: change.After})
		back = append(back, store.InstallmentTermsChange{ID: change.ID, Before: change.After, After: change.Before})
	}
	return forward, back
}

func (tc *testClient) applyEverySuggestion(caseID int64) {
	tc.t.Helper()
	before := tc.cashGap(caseID)
	if before.Lowest == nil || before.Lowest.Amount >= 0 || len(before.Suggestions) == 0 {
		tc.t.Fatalf("expected a gap with suggestions, got %+v", before)
	}
	total := sumOf(amountsOf(tc.milestones(caseID)))
	for _, suggestion := range before.Suggestions {
		forward, back := applied(suggestion)
		if got := sumOf(amountsOf(tc.changeTerms(caseID, forward, http.StatusOK).Milestones)); got != total {
			tc.t.Fatalf("total became %d, was %d", got, total)
		}
		after := tc.cashGap(caseID)
		if after.Lowest == nil || after.Lowest.Amount != suggestion.Lowest.Amount || after.Lowest.On != suggestion.Lowest.On || after.Lowest.Amount <= before.Lowest.Amount {
			tc.t.Fatalf("promised %+v, got %+v", suggestion, after.Lowest)
		}
		tc.changeTerms(caseID, back, http.StatusOK)
		if again := tc.cashGap(caseID); again.Lowest.Amount != before.Lowest.Amount {
			tc.t.Fatalf("after undo the lowest point is %+v, was %+v", again.Lowest, before.Lowest)
		}
	}
}

func sumOf(amounts []int64) int64 {
	var sum int64
	for _, amount := range amounts {
		sum += amount
	}
	return sum
}

var fourParts = []string{"簽約", "水電完成", "木作完成", "驗收尾款"}

func TestCashGapBeforeSigningFollowsTheUsualOrderOfTrades(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2027, 1, 4, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID, quoteID := tc.gapCase("2027-03-01", "",
		lineWithCost("木作", "天花板", 400000, 300000), lineWithCost("水電", "全室配線", 400000, 330000), lineWithCost("拆除", "拆除", 200000, 150000))
	tc.percentInstallments(caseID, 1000000, fourParts, []int64{20, 30, 40, 10})

	gap := tc.cashGap(caseID)
	if !gap.UsualOrder || gap.Quote != store.QuoteDraft || len(gap.Missing) != 0 || gap.Lowest == nil {
		t.Fatalf("gap = %+v", gap)
	}
	order := []string{}
	for _, item := range gap.Items {
		order = append(order, fmt.Sprintf("%s %s %d", item.Direction, item.Label, item.Amount))
	}
	if want := []string{"in 工程款（簽約） 200000", "out 拆除 150000", "out 水電 330000", "in 工程款（水電完成） 300000", "out 木作 300000"}; !slices.Equal(order[:5], want) {
		t.Fatalf("order = %q", order)
	}
	if signing := gap.Items[0]; signing.On != "2027-03-01" {
		t.Fatalf("the signing payment arrives on %s, want by the start day", signing.On)
	}
	if gap.Lowest.Amount != -280000 || gap.Lowest.Before == nil || gap.Lowest.Before.Number != 2 || gap.Lowest.Before.Name != "水電完成" {
		t.Fatalf("lowest = %+v", gap.Lowest)
	}
	if first := gap.Suggestions[0].Changes[0]; first.After.Name != "水電進場" || first.After.Kind != domain.BillingTriggerNone {
		t.Fatalf("suggestions = %+v", gap.Suggestions)
	}
	tc.applyEverySuggestion(caseID)

	tc.quoteAction(quoteID, "send", http.StatusOK)
	if sent := tc.cashGap(caseID); sent.Quote != store.QuoteSent {
		t.Fatalf("quote = %q", sent.Quote)
	}
}

func TestCashGapAfterSigningUsesTheSameDaysAsTheCashFlowPage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2027, 3, 1, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID, quoteID := tc.gapCase("2027-03-01", "2027-04-20",
		lineWithCost("水電", "全室配線", 500000, 350000), lineWithCost("木作", "天花板", 400000, 250000), lineWithCost("設計管理費", "監工", 100000, 0))
	ms := tc.percentInstallments(caseID, 1000000, []string{"簽約", "水電完成", "木作完成", "驗收尾款", "保固金"}, []int64{20, 30, 35, 10, 5})
	tc.confirmQuote(quoteID)
	tc.setRetention(ms[4].ID, 12, http.StatusOK)
	tc.requestPayment(ms[0].ID)
	tc.recordPayment(ms[0].ID, 200000, "2027-03-01", "")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿水", StartsOn: "2027-03-05", EndsOn: "2027-03-19", AgreedPay: agreedPay(340000)})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2027-03-29", EndsOn: "2027-04-12"})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2027-03-01", Payee: "保護材料行", Trade: "保護", Amount: 10000, Paid: true, PaidOn: "2027-03-01"})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2027-03-01", Payee: "全國電子", Amount: 90000, Paid: true, PaidOn: "2027-03-01", Reimbursable: true})
	other, _ := tc.gapCase("2027-03-01", "", lineWithCost("水電", "別案", 900000, 900000))
	tc.percentInstallments(other, 900000, []string{"簽約"}, []int64{100})

	gap := tc.cashGap(caseID)
	if gap.UsualOrder || gap.Quote != store.QuoteConfirmed || gap.Opening != 190000 || len(gap.Missing) != 0 {
		t.Fatalf("gap = %+v", gap)
	}
	onCashFlowPage := []store.CashFlowItem{}
	for _, week := range tc.cashFlow("?days=183", http.StatusOK).Weeks {
		for _, item := range week.Items {
			if item.CaseID == caseID {
				onCashFlowPage = append(onCashFlowPage, item)
			}
		}
	}
	if len(gap.Items) != 5 || !slices.Equal(gap.Items, onCashFlowPage) {
		t.Fatalf("two screens disagree:\n gap  %+v\n page %+v", gap.Items, onCashFlowPage)
	}
	if gap.Lowest.On != "2027-03-19" || gap.Lowest.Amount != -150000 || gap.Lowest.Before.Name != "水電完成" {
		t.Fatalf("lowest = %+v", gap.Lowest)
	}
	if len(gap.Suggestions) != 2 || len(gap.Suggestions[0].Changes) != 2 || gap.Suggestions[0].Lowest.Amount != 150000 {
		t.Fatalf("suggestions = %+v", gap.Suggestions)
	}
	for _, change := range slices.Concat(gap.Suggestions[0].Changes, gap.Suggestions[1].Changes) {
		if change.After.Kind != domain.BillingTriggerTradeStart || change.After.Amount != change.Before.Amount {
			t.Fatalf("only the trigger may change after billing started: %+v", change)
		}
	}
	if len(gap.LeftOut) != 1 || gap.LeftOut[0].Reason != store.CashGapRetention || gap.LeftOut[0].Amount != 50000 {
		t.Fatalf("left out = %+v", gap.LeftOut)
	}
	tc.applyEverySuggestion(caseID)
}

func TestCashGapSaysWhatIsMissingInsteadOfAFigure(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2027, 3, 1, 2, 0, 0, 0, time.UTC)
	tc.login()
	reasons := func(gap store.CaseCashGap) []string {
		lines := []string{}
		for _, missing := range gap.Missing {
			lines = append(lines, fmt.Sprintf("%s %s %d", missing.Reason, missing.Names, missing.Amount))
		}
		return lines
	}
	check := func(name string, caseID, atLeast int64, want ...string) {
		t.Helper()
		gap := tc.cashGap(caseID)
		if gap.Lowest != nil || len(gap.Items) != 0 || len(gap.Suggestions) != 0 || gap.Opening != 0 || gap.AtLeast != atLeast || !slices.Equal(reasons(gap), want) {
			t.Fatalf("%s: got %q %+v", name, reasons(gap), gap)
		}
	}

	noStart, _ := tc.gapCase("", "", lineWithCost("水電", "配線", 500000, 350000))
	tc.percentInstallments(noStart, 500000, []string{"簽約", "水電完成"}, []int64{50, 50})
	check("no start day", noStart, 0, "start_on [] 0")

	noCost, _ := tc.gapCase("2027-03-10", "", lineWithCost("水電", "配線", 500000, 387654), lineWithCost("木作", "天花板", 500000, 0))
	check("no installments", noCost, 0, "installments [] 0", "cost [木作] 0")
	tc.percentInstallments(noCost, 1000000, fourParts, []int64{20, 30, 40, 10})
	check("no cost", noCost, 180000, "cost [木作] 0")

	unscheduled, _ := tc.gapCase("2027-03-10", "", lineWithCost("水電", "配線", 500000, 100000), lineWithCost("木作", "天花板", 500000, 300000))
	tc.percentInstallments(unscheduled, 1000000, []string{"簽約", "第二期", "驗收款"}, []int64{40, 40, 20})
	tc.assign(unscheduled, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿水", StartsOn: "2027-03-10", EndsOn: "2027-03-19"})
	check("no finish day and a trade without a visit", unscheduled, 0, "not_scheduled [木作] 300000", "billing_day [第二期] 400000")
}

func TestInstallmentTermsKeepTheRules(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2027, 3, 1, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID, quoteID := tc.gapCase("2027-03-01", "2027-04-20", lineWithCost("水電", "全室配線", 1000000, 700000))
	ms := tc.percentInstallments(caseID, 1000000, []string{"簽約", "水電完成", "驗收款", "保固款"}, []int64{20, 40, 30, 10})
	terms := func(i int) domain.InstallmentTerms {
		return domain.InstallmentTerms{Name: ms[i].Name, Amount: ms[i].Amount, PercentMilli: ms[i].PercentMilli}
	}
	change := func(i int, edit func(*domain.InstallmentTerms)) store.InstallmentTermsChange {
		after := terms(i)
		edit(&after)
		return store.InstallmentTermsChange{ID: ms[i].ID, Before: terms(i), After: after}
	}
	amount := func(delta int64) func(*domain.InstallmentTerms) {
		return func(terms *domain.InstallmentTerms) { terms.Amount += delta }
	}
	start := func(trade string) func(*domain.InstallmentTerms) {
		return func(terms *domain.InstallmentTerms) {
			terms.Kind, terms.Trade = domain.BillingTriggerTradeStart, trade
		}
	}
	stale := change(1, start(""))
	stale.Before.Amount, stale.After.Amount, stale.After.Kind = 1, 1, domain.BillingTriggerNone
	for name, tt := range map[string]struct {
		changes []store.InstallmentTermsChange
		status  int
	}{
		"nothing":               {nil, http.StatusBadRequest},
		"total changes":         {[]store.InstallmentTermsChange{change(1, amount(1000))}, http.StatusBadRequest},
		"retention":             {[]store.InstallmentTermsChange{change(0, amount(1000)), change(3, amount(-1000))}, http.StatusBadRequest},
		"trade not scheduled":   {[]store.InstallmentTermsChange{change(1, start("水電"))}, http.StatusBadRequest},
		"trigger without trade": {[]store.InstallmentTermsChange{change(1, start(""))}, http.StatusBadRequest},
		"changed meanwhile":     {[]store.InstallmentTermsChange{stale}, http.StatusConflict},
		"twice":                 {[]store.InstallmentTermsChange{change(1, amount(1)), change(1, amount(-1))}, http.StatusBadRequest},
	} {
		t.Run(name, func(t *testing.T) { tc.changeTerms(caseID, tt.changes, tt.status) })
	}
	other, _ := tc.gapCase("2027-03-01", "", lineWithCost("水電", "別案", 1000, 500))
	tc.changeTerms(other, []store.InstallmentTermsChange{change(1, amount(0))}, http.StatusNotFound)

	tc.confirmQuote(quoteID)
	tc.requestPayment(ms[0].ID)
	tc.changeTerms(caseID, []store.InstallmentTermsChange{change(0, amount(0))}, http.StatusConflict)
	tc.changeTerms(caseID, []store.InstallmentTermsChange{change(1, amount(1000)), change(2, amount(-1000))}, http.StatusConflict)
	if got := amountsOf(tc.milestones(caseID)); !slices.Equal(got, []int64{200000, 400000, 300000, 100000}) {
		t.Fatalf("amounts = %v", got)
	}
}
