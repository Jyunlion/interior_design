package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) profitOf(caseID int64) store.CaseProfitReport {
	tc.t.Helper()
	var report *store.CaseProfitReport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/profit", caseID), nil, http.StatusOK, &report)
	if report == nil {
		tc.t.Fatalf("case %d has no profit report", caseID)
	}
	return *report
}

func (tc *testClient) tradeProfit(caseID int64, name string) domain.TradeProfit {
	tc.t.Helper()
	report := tc.profitOf(caseID)
	index := slices.IndexFunc(report.Trades, func(trade domain.TradeProfit) bool { return trade.Trade == name })
	if index < 0 {
		tc.t.Fatalf("trade %q missing from %+v", name, report.Trades)
	}
	return report.Trades[index]
}

func (tc *testClient) taxedCase(items ...map[string]any) int64 {
	tc.t.Helper()
	caseID := tc.newCase("含稅的案子")
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items, "taxRate": 5}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return caseID
}

func TestCaseProfitCountsEveryCostOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Aliases: []string{"明記水電行"}}, http.StatusCreated, nil)
	caseID := tc.taxedCase(
		marginItem("水電", "全室配線", 1000, 200000, 120000),
		marginItem("泥作", "浴室貼磚", 1000, 100000, 80000),
		marginItem("木作", "衣櫃", 1000, 100000, 60000),
		item("油漆", "全室油漆", "式", 1000, 60000),
	)
	tc.decidedChangeOrder(caseID, "少做衣櫃", "", true, marginItem("木作", "衣櫃", -500, 100000, 60000))
	tc.decidedChangeOrder(caseID, "還沒簽", "", false, marginItem("木作", "書桌", 1000, 90000, 50000))

	report := tc.profitOf(caseID)
	if report.Revenue != 410000 || report.Cost != 230000 || report.Profit != 180000 || !slices.Equal(report.UnknownTrades, []string{"油漆"}) {
		t.Fatalf("before any agreement = %+v, want 410000 before tax less 120000+80000+30000", report)
	}
	if report.Signing.Revenue != 460000 || report.Signing.Cost != 260000 || report.ChangeProfit != -20000 {
		t.Errorf("signing = %+v, change profit = %d", report.Signing, report.ChangeProfit)
	}

	electrician := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電工程", CrewName: "阿明", StartsOn: "2026-12-01", AgreedPay: agreedPay(130000)})
	link := "/api/share/" + tc.assignmentLink(electrician) + "/crew-claims"
	claim := func(amount int64) store.CrewClaim {
		tc.anonymous().do(http.MethodPost, link, map[string]any{"name": "阿明", "amount": amount, "description": "工資"}, http.StatusCreated, nil)
		var claims []store.CrewClaim
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)
		return *slicesMaxClaim(claims)
	}
	recorded := claim(50000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", recorded.ID), map[string]any{"amount": 50000, "spentOn": "2026-12-01", "paid": true}, http.StatusOK, nil)
	returned := claim(99999)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", returned.ID), map[string]any{"reason": "寫錯"}, http.StatusOK, nil)
	claim(30000)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "明記水電行", Trade: "水電", Amount: 20000})
	electric := tc.tradeProfit(caseID, "水電")
	if electric.Spent != 70000 || electric.PendingClaims != 30000 || electric.AgreedLeft != 30000 || electric.OtherPayees != 0 || electric.Cost != 130000 || electric.Over != 10000 {
		t.Errorf("electric = %+v, want the 130000 agreed and 10000 over the estimate", electric)
	}

	tiler := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-25", EndsOn: "2026-12-05", DayRate: agreedPay(3000)})
	tc.setLaborDay(tiler, "2026-12-01", 2)
	if tiling := tc.tradeProfit(caseID, "泥作"); tiling.AgreedLeft != 6000 || tiling.Cost != 80000 {
		t.Errorf("tiling while the day-rate crew is working = %+v, want the estimate kept", tiling)
	}

	order := tc.materialOrder(caseID, store.MaterialOrderInput{Item: "磁磚", Vendor: "冠軍建材", Trade: "泥作", OrderedOn: "2026-12-01"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", order.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/expense", order.ID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Trade: "泥作", Amount: 90000}, http.StatusCreated, nil)
	if tiling := tc.tradeProfit(caseID, "泥作"); tiling.Spent != 90000 || tiling.OpenOrders != 0 || tiling.Cost != 96000 || tiling.Over != 16000 {
		t.Errorf("tiling after the tiles are recorded = %+v, want 90000 tiles and 6000 labor", tiling)
	}

	before := tc.profitOf(caseID)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "全國電子", Trade: "家電", Amount: 32000, Reimbursable: true})
	tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 50000, "paidOn": "2026-12-01"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費", "amount": 80000}, http.StatusCreated, nil)
	after := tc.profitOf(caseID)
	if after.Cost != before.Cost || after.Revenue != before.Revenue || after.DesignFeeTotal != 80000 {
		t.Errorf("advances, deposits and design fees changed the profit: %+v, was %+v", after, before)
	}
	if after.Profit != 410000-130000-96000-30000 {
		t.Errorf("profit = %d", after.Profit)
	}
	if margin := tc.marginOf(caseID); margin.ExpectedCost != after.Cost || margin.UnknownTrades != 1 || margin.ContractTotal-margin.ContractTax != after.Revenue {
		t.Errorf("money page margin = %+v, want the same numbers as the case", margin)
	}

	tc.acceptCase(caseID)
	finished := tc.profitOf(caseID)
	if margin := tc.marginOf(caseID); !finished.Completed || finished.Cost != 160000 || finished.Cost != margin.ExpenseTotal {
		t.Errorf("finished = %+v, want recorded spending like the accepted-case report", finished)
	}
	accepted := tc.monthlyReport("2026-12").AcceptedCases
	if estimated, missing := finished.EstimatedCost(); len(accepted) != 1 || accepted[0].EstimatedCost != estimated || accepted[0].MissingCostItems != missing || accepted[0].ExpenseTotal != finished.Cost {
		t.Errorf("monthly report = %+v, case = %+v", accepted, finished)
	}
}

func slicesMaxClaim(claims []store.CrewClaim) *store.CrewClaim {
	newest := slices.MaxFunc(claims, func(a, b store.CrewClaim) int { return int(a.ID - b.ID) })
	return &newest
}

func TestClientRefundDoesNotChangeProfit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	before := tc.profitOf(caseID)
	tc.recordRefund(caseID, store.ClientRefundInput{Amount: 1000, RefundedOn: "2026-12-01", Method: store.PaymentMethodTransfer}, http.StatusCreated)
	if after := tc.profitOf(caseID); after.Revenue != before.Revenue || after.Profit != before.Profit {
		t.Errorf("after refund = %+v, before = %+v", after, before)
	}
}

func TestCaseProfitNeedsAContract(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("還在談")
	report := &store.CaseProfitReport{}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/profit", caseID), nil, http.StatusOK, &report)
	if report != nil {
		t.Errorf("report = %+v, want none before the client confirms a quote", report)
	}
	tc.do(http.MethodGet, "/api/cases/999999/profit", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/profit", caseID), nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/cases/%d/profit/seen", caseID), nil, http.StatusUnauthorized, nil)
}

func TestProfitDropWarnsOncePerLevel(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "工作室", "targetMarginPercent": 20}, http.StatusOK, nil)
	caseID := tc.caseWithCostedQuote(marginItem("水電", "全室配線", 1000, 100000, 70000))
	dropOnBothPages := func() *store.ProfitDrop {
		t.Helper()
		var c store.CaseWithSummary
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
		listed := tc.listedCases()[caseID].ProfitDrop
		if (listed == nil) != (c.Summary.ProfitDrop == nil) || (listed != nil && *listed != *c.Summary.ProfitDrop) {
			t.Fatalf("home shows %+v, case page %+v", listed, c.Summary.ProfitDrop)
		}
		return listed
	}
	see := func() {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/profit/seen", caseID), nil, http.StatusOK, nil)
	}

	if drop := dropOnBothPages(); drop != nil {
		t.Fatalf("drop = %+v while the margin is 30%%", drop)
	}
	extra := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 85000})
	if drop := dropOnBothPages(); drop == nil || *drop != (store.ProfitDrop{Level: domain.ProfitBelowTarget, Profit: 15000, Revenue: 100000, TargetPercent: 20}) {
		t.Fatalf("drop = %+v, want below target at 15000", drop)
	}
	see()
	if drop := dropOnBothPages(); drop != nil {
		t.Fatalf("drop = %+v after she looked at it", drop)
	}
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "燈具行", Trade: "水電", Amount: 5000})
	if drop := dropOnBothPages(); drop != nil {
		t.Fatalf("drop = %+v, want no repeat at the same level", drop)
	}
	loss := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "燈具行", Trade: "水電", Amount: 20000})
	if drop := dropOnBothPages(); drop == nil || drop.Level != domain.ProfitLoss || drop.Profit != -10000 {
		t.Fatalf("drop = %+v, want a loss of 10000", drop)
	}
	see()
	for _, id := range []int64{extra.ID, loss.ID} {
		tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", id), nil, http.StatusNoContent, nil)
	}
	see()
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 85000})
	if drop := dropOnBothPages(); drop == nil || drop.Level != domain.ProfitBelowTarget {
		t.Fatalf("drop = %+v, want a new warning after the margin had recovered", drop)
	}
	tc.acceptCase(caseID)
	if drop := dropOnBothPages(); drop != nil {
		t.Fatalf("drop = %+v on an accepted case", drop)
	}
}

func TestProfitNeverLeavesTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	seed := tc.seedLeakSweepCase()
	var sweptID int64
	_, _ = fmt.Sscan(tc.oldestID("/api/cases"), &sweptID)
	tc.addExpense(sweptID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "超支", Trade: "水電", Amount: 987654321})
	for kind, token := range seed.links {
		tc.wantNoProfitIn(sweptID, string(kind), "/api/share/"+token)
	}

	buildingID := tc.caseWithConfirmedQuote(100000)
	tc.addExpense(buildingID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "超支", Trade: "水電", Amount: 987654321})
	if tc.listedCases()[buildingID].ProfitDrop == nil {
		t.Fatal("the check needs an ongoing case with a profit warning")
	}
	for _, link := range []string{"progress-link", "selections-link", "acceptance-link", "peer-link"} {
		var shared shareLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/%s", buildingID, link), nil, http.StatusOK, &shared)
		tc.wantNoProfitIn(buildingID, link, "/api/share/"+shared.Token)
	}
}

func (tc *testClient) wantNoProfitIn(caseID int64, name, path string) {
	tc.t.Helper()
	profit := tc.profitOf(caseID).Profit
	body := tc.anonymous().rawGet(path)
	for _, leaked := range []string{"profitDrop", "profitLevel", "unknownTrades", "agreedLeft", fmt.Sprint(profit), fmt.Sprint(-profit)} {
		if strings.Contains(body, leaked) {
			tc.t.Errorf("%s contains %q", name, leaked)
		}
	}
}
