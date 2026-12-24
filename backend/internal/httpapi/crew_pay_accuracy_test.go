package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) crewPayOf(token string) shareCrewPay {
	tc.t.Helper()
	pay := tc.anonymous().shareView(token).Crew.Pay
	if pay == nil {
		tc.t.Fatal("the crew link has no agreed pay")
	}
	return *pay
}

func (tc *testClient) assertBothSidesAgree(step string, caseID, visit int64, token string, claimed, direct, elsewhere int64) {
	tc.t.Helper()
	if pay := tc.crewPayOf(token); pay.Claimed != claimed || pay.Direct != direct {
		tc.t.Errorf("%s: the crew sees %d claimed and %d recorded directly, want %d and %d", step, pay.Claimed, pay.Direct, claimed, direct)
	}
	if entry := tc.scheduled(caseID, visit); entry.ChargedPay != claimed || entry.DirectPay != direct {
		tc.t.Errorf("%s: the schedule says %d and %d, want %d and %d", step, entry.ChargedPay, entry.DirectPay, claimed, direct)
	}
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)
	latest := slices.IndexFunc(claims, func(claim store.CrewClaim) bool { return claim.CrewAssignmentID == visit })
	if latest < 0 {
		return
	}
	if pay := claims[latest].Pay; pay.Charged != claimed || pay.Direct != direct || pay.Elsewhere != elsewhere {
		tc.t.Errorf("%s: the claim check says %+v, want charged %d, direct %d, elsewhere %d", step, pay, claimed, direct, elsewhere)
	}
}

func TestCrewClaimedPayCountsWhatWasRecorded(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	token := tc.assignmentLink(visit)
	tc.agreeWorkOrder(token, visit, inStages(workOrder(100_000), 30, 70))

	first := tc.claimPay(token, 30_000)
	tc.assertBothSidesAgree("pending counts as asked", caseID, visit, token, 30_000, 0, 0)
	recorded := tc.recordClaim(first.ID, 25_000, true)
	tc.assertBothSidesAgree("recorded counts as recorded", caseID, visit, token, 25_000, 0, 0)
	shown := claimByID(t, tc.anonymous().shareView(token).Crew.Claims, first.ID)
	if shown.Amount != 30_000 || shown.RecordedAmount == nil || *shown.RecordedAmount != 25_000 {
		t.Errorf("the crew cannot see why 25000 counts: %+v", shown)
	}

	returned := tc.claimPay(token, 40_000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", returned.ID), map[string]any{"reason": "太早"}, http.StatusOK, nil)
	if pay := tc.crewPayOf(token); pay.Claimed != 25_000 {
		t.Errorf("a returned claim counts: %d", pay.Claimed)
	}

	extra := workOrder(10_001)
	extra.Extra, extra.Payment = true, domain.WorkOrderPaymentUnset
	tc.agreeWorkOrder(token, visit, extra)
	pay := tc.crewPayOf(token)
	if due := domain.CrewPayDueBy(pay.Stages, domain.CrewPayAtEntry); due != 33_000 || domain.CrewPayDueBy(pay.Stages, domain.CrewPayAtAcceptance) != 110_001 || pay.Claimed != 25_000 {
		t.Errorf("after an addition = %+v", pay)
	}

	second := tc.claimPay(token, 85_001)
	tc.recordClaim(second.ID, 90_000, false)
	tc.assertBothSidesAgree("recorded above the agreed pay", caseID, visit, token, 115_000, 0, 0)

	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", *recorded.ExpenseID), nil, http.StatusNoContent, nil)
	if pay := tc.crewPayOf(token); pay.Claimed != 120_000 {
		t.Errorf("a claim waiting again counts as asked: %d", pay.Claimed)
	}
}

func TestTheCrewSeesWhatWasRecordedPaidAndWhyLess(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	token := tc.assignmentLink(visit)
	tc.agreeWorkOrder(token, visit, inStages(workOrder(101_675), 30, 70))
	record := func(id int64, input map[string]any, status int) store.CrewClaim {
		t.Helper()
		var claim store.CrewClaim
		input["spentOn"] = "2026-12-01"
		tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", id), input, status, &claim)
		return claim
	}
	check := func(step string, id, recorded, paid int64) {
		t.Helper()
		if pay := tc.crewPayOf(token); pay.Recorded != recorded || pay.Paid != paid {
			t.Errorf("%s: the crew sees %d recorded and %d paid, want %d and %d", step, pay.Recorded, pay.Paid, recorded, paid)
		}
		if pay := tc.designerClaim(caseID, id).Pay; pay.Recorded != recorded || pay.Paid != paid {
			t.Errorf("%s: the designer sees %+v, want %d recorded and %d paid", step, pay, recorded, paid)
		}
	}
	reasonOn := func(id int64) string {
		t.Helper()
		return claimByID(t, tc.anonymous().shareView(token).Crew.Claims, id).AdjustReason
	}

	entry := tc.claimPay(token, 30_503)
	check("waiting", entry.ID, 0, 0)
	record(entry.ID, map[string]any{"amount": 25_000, "adjustReason": strings.Repeat("長", 201)}, http.StatusBadRequest)
	saved := record(entry.ID, map[string]any{"amount": 25_000, "adjustReason": " 這期先付一部分 "}, http.StatusOK)
	check("less recorded, not paid", entry.ID, 25_000, 0)
	if saved.AdjustReason != "這期先付一部分" || reasonOn(entry.ID) != "這期先付一部分" {
		t.Errorf("reason = %q, the crew sees %q", saved.AdjustReason, reasonOn(entry.ID))
	}
	rest := tc.claimPay(token, 76_675)
	record(rest.ID, map[string]any{"amount": 76_675, "paid": true, "adjustReason": "用不到"}, http.StatusOK)
	check("everything recorded", rest.ID, 101_675, 76_675)
	if reason := reasonOn(rest.ID); reason != "" {
		t.Errorf("a claim recorded in full carries the reason %q", reason)
	}
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿漆", Trade: "油漆", Amount: 2_000, Paid: true})
	check("recorded outside the claims", rest.ID, 103_675, 78_675)

	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", *saved.ExpenseID), nil, http.StatusNoContent, nil)
	check("waiting again", entry.ID, 78_675, 78_675)
	record(entry.ID, map[string]any{"amount": 20_000}, http.StatusOK)
	if reason := reasonOn(entry.ID); reason != "" {
		t.Errorf("the reason of a deleted expense came back: %q", reason)
	}
}

func TestDayLabourCountsWhatWasRecorded(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿川", StartsOn: "2026-11-25", EndsOn: "2026-12-05", DayRate: agreedPay(3_000)})
	tc.setLaborDay(visit, "2026-12-01", 4)
	token := tc.assignmentLink(visit)
	tc.recordClaim(tc.claimPay(token, 6_000).ID, 5_000, true)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿川", Trade: "拆除工程", Amount: 1_000})
	if labor := tc.anonymous().shareView(token).Crew.Labor; labor.Claimed != 5_000 || labor.Direct != 1_000 {
		t.Errorf("labor = %+v, want 5000 claimed and 1000 recorded directly", labor)
	}
}

func TestExpensesRecordedOutsideClaimsCountOnlyForTheVisitTheyBelongTo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.newContact(store.CrewContactInput{Name: "阿明", Aliases: []string{"明記水電行"}, Trades: []string{"水電"}, Phone: "0912-000-111"})
	tc.newContact(store.CrewContactInput{Name: "阿弟", Trades: []string{"水電"}, Phone: "0912-000-111"})
	visit := func(caseID int64, trade, crew, startsOn string) int64 {
		return tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, CrewName: crew, CrewPhone: "0912-000-111", StartsOn: startsOn, AgreedPay: agreedPay(65_000)})
	}
	spend := func(caseID int64, payee, trade string, amount int64, paid bool) {
		tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: payee, Trade: trade, Amount: amount, Paid: paid})
	}

	caseID, other := tc.newCase("林宅"), tc.newCase("王宅")
	plumbing, tiling := visit(caseID, "水電", "阿明", "2026-12-14"), visit(caseID, "泥作", "阿明", "2026-12-20")
	token, tilingToken := tc.assignmentLink(plumbing), tc.assignmentLink(tiling)
	spend(caseID, "明記水電行", "水電工程", 5_000, true)
	spend(caseID, "阿明", "水電", 2_000, false)
	spend(caseID, "阿明", "", 111, true)
	spend(caseID, "燈具行", "水電", 222, true)
	spend(caseID, "阿弟", "水電", 333, true)
	spend(other, "阿明", "水電", 444, true)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 555, Reimbursable: true})
	wires := tc.materialOrder(caseID, store.MaterialOrderInput{Item: "電線", Vendor: "阿明", Trade: "水電", OrderedOn: "2026-12-01"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", wires.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/expense", wires.ID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 666}, http.StatusCreated, nil)

	claim := tc.claimPay(token, 10_000)
	tc.assertBothSidesAgree("one visit of the trade", caseID, plumbing, token, 10_000, 7_000, 333+666)
	if paid := tc.designerClaim(caseID, claim.ID).Pay.Paid; paid != 5_000 {
		t.Errorf("paid = %d, want only the 5000 already sent", paid)
	}
	tc.assertBothSidesAgree("another trade of the same crew", caseID, tiling, tilingToken, 0, 0, 0)

	second := visit(caseID, "水電工程", "阿明", "2027-01-10")
	tc.assertBothSidesAgree("two visits of the trade", caseID, plumbing, token, 10_000, 0, 7_000+333+666)
	tc.assertBothSidesAgree("the second visit", caseID, second, tc.assignmentLink(second), 0, 0, 0)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", second), nil, http.StatusNoContent, nil)

	unnamed := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2027-01-10"})
	tc.assertBothSidesAgree("a visit nobody is named for", caseID, plumbing, token, 10_000, 0, 7_000+333+666)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", unnamed), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿土", StartsOn: "2027-01-10"}, http.StatusOK, nil)
	tc.assertBothSidesAgree("another crew of the trade", caseID, plumbing, token, 10_000, 7_000, 333+666)

	unrelated := tc.assignmentLink(unnamed)
	for link, secrets := range map[string][]string{token: {"111", "222", "333", "444", "555", "666", "elsewhere", "燈具行", "阿弟"}, tilingToken: {"7000", "5000", "2000"}, unrelated: {"7000", "5000", "2000", "10000"}} {
		body := strings.ReplaceAll(tc.anonymous().rawGet("/api/share/"+link), "0912-000-111", "")
		for _, secret := range secrets {
			if strings.Contains(body, `:`+secret) || strings.Contains(body, `"`+secret) {
				t.Errorf("a crew link reveals %s: %s", secret, body)
			}
		}
	}
}

func TestCashFlowPutsEachStageOnItsOwnDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)
	staged := func(finishOn string, percents ...int64) (caseID, visit int64, token string) {
		var c store.CaseWithSummary
		tc.do(http.MethodPost, "/api/cases", store.CaseInput{Name: "分期", FinishOn: finishOn, OffWeekdays: []int{}, WorkOnHolidays: true}, http.StatusCreated, &c)
		visit = tc.assign(c.ID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
		token = tc.assignmentLink(visit)
		tc.agreeWorkOrder(token, visit, inStages(workOrder(65_001), percents...))
		return c.ID, visit, token
	}
	check := func(name string, caseID int64, want ...string) {
		t.Helper()
		got := []string{}
		for _, item := range cashFlowItemsOf(tc.cashFlow("", http.StatusOK), store.CashFlowCrewAgreed) {
			if item.CaseID == caseID {
				got = append(got, fmt.Sprintf("%s %s %s %d %v", item.On, item.OriginalOn, item.PayAt, item.Amount, item.Estimated))
			}
		}
		if slices.Sort(got); !slices.Equal(got, want) {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}

	planned, visit, token := staged("2027-01-05", 30, 60, 10)
	check("planned completion", planned, "2026-12-14 2026-12-14 entry 19500 true", "2026-12-16 2026-12-16 finish 39001 true", "2027-01-05 2027-01-05 acceptance 6500 true")
	tc.recordClaim(tc.claimPay(token, 19_500).ID, 20_000, true)
	check("paid ahead of the stages", planned, "2026-12-16 2026-12-16 finish 38501 true", "2027-01-05 2027-01-05 acceptance 6500 true")
	addition := inStages(workOrder(10_000))
	addition.Extra, addition.PayStages = true, []domain.WorkOrderStage{{At: domain.CrewPayAtAcceptance, Percent: 100}}
	tc.agreeWorkOrder(token, visit, addition)
	check("an addition paid another way", planned, "2026-12-16 2026-12-16 finish 38501 true", "2027-01-05 2027-01-05 acceptance 16500 true")
	tc.claimPay(token, 40_000)
	check("claimed past the first stages", planned, "2027-01-05 2027-01-05 acceptance 15001 true")
	tc.claimPay(token, 40_000)
	check("claimed more than agreed", planned)

	unplanned, _, _ := staged("", 30, 60, 10)
	tc.assign(unplanned, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-20", EndsOn: "2026-12-22"})
	check("no planned completion", unplanned, "2026-12-14 2026-12-14 entry 19500 true", "2026-12-16 2026-12-16 finish 39001 true", "2026-12-23 2026-12-23 acceptance 6500 true")

	outdated, _, _ := staged("2026-12-15", 30, 60, 10)
	check("work planned past the completion day", outdated, "2026-12-14 2026-12-14 entry 19500 true", "2026-12-16 2026-12-16 finish 39001 true", "2026-12-17 2026-12-17 acceptance 6500 true")

	*tc.clock = time.Date(2027, 1, 10, 2, 0, 0, 0, time.UTC)
	tc.login()
	check("still waiting for acceptance", unplanned, "2027-01-10 2026-12-14 entry 19500 true", "2027-01-10 2026-12-16 finish 39001 true", "2027-01-10 2027-01-10 acceptance 6500 true")
	tc.acceptCase(unplanned)
	*tc.clock = time.Date(2027, 1, 12, 2, 0, 0, 0, time.UTC)
	tc.login()
	check("accepted", unplanned, "2027-01-12 2026-12-14 entry 19500 true", "2027-01-12 2026-12-16 finish 39001 true", "2027-01-12 2027-01-10 acceptance 6500 true")
}
