package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func inStages(order store.CrewWorkOrderInput, percents ...int64) store.CrewWorkOrderInput {
	order.Payment = domain.WorkOrderPaymentInstallments
	order.PayStages = nil
	for i, percent := range percents {
		order.PayStages = append(order.PayStages, domain.WorkOrderStage{At: []domain.CrewPayMoment{domain.CrewPayAtEntry, domain.CrewPayAtFinish, domain.CrewPayAtAcceptance}[i], Percent: percent})
	}
	return order
}

func (tc *testClient) agreeWorkOrder(token string, assignmentID int64, input store.CrewWorkOrderInput) shareView {
	tc.t.Helper()
	orders := tc.saveWorkOrder(assignmentID, input, http.StatusOK).WorkOrders
	return tc.answerWorkOrder(token, orders[len(orders)-1].ID, "confirm", map[string]string{"name": "阿明"}, http.StatusOK)
}

func assertStages(t *testing.T, name string, got []domain.CrewPayStage, want ...domain.CrewPayStage) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("%s stages = %+v, want %+v", name, got, want)
	}
}

func TestCrewLinkCarriesTheAgreedPaySplit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	token := tc.assignmentLink(visit)
	staged := inStages(workOrder(65_001), 30, 60, 10)

	tc.saveWorkOrder(visit, staged, http.StatusOK)
	if pay := tc.anonymous().shareView(token).Crew.Pay; len(pay.Stages) != 0 || !pay.SplitUnknown {
		t.Fatalf("a split the crew has not confirmed = %+v", pay)
	}
	view := tc.answerWorkOrder(token, tc.scheduled(caseID, visit).WorkOrders[0].ID, "confirm", map[string]string{"name": "阿明"}, http.StatusOK)
	entry, finish, acceptance := domain.CrewPayStage{At: domain.CrewPayAtEntry, Percent: 30, Amount: 19_500}, domain.CrewPayStage{At: domain.CrewPayAtFinish, Percent: 60, Amount: 39_001}, domain.CrewPayStage{At: domain.CrewPayAtAcceptance, Percent: 10, Amount: 6_500}
	assertStages(t, "crew", view.Crew.Pay.Stages, entry, finish, acceptance)
	if view.Crew.Pay.SplitUnknown || view.Crew.Pay.CaseAccepted || view.Crew.WorkOrders[0].PayStages[0].Percent != 30 {
		t.Fatalf("crew pay = %+v", view.Crew.Pay)
	}

	claim := tc.claimPay(token, 19_500)
	seen := tc.designerClaim(caseID, claim.ID).Pay
	assertStages(t, "designer", seen.Stages, entry, finish, acceptance)

	extra := workOrder(10_000)
	extra.Extra, extra.Payment = true, domain.WorkOrderPaymentUnset
	view = tc.agreeWorkOrder(token, visit, extra)
	if view.Crew.Pay.Agreed != 75_001 || domain.CrewPayDueBy(view.Crew.Pay.Stages, domain.CrewPayAtAcceptance) != 75_001 || view.Crew.Pay.Stages[0].Amount != 22_500 || view.Crew.Pay.Claimed != 19_500 {
		t.Fatalf("pay after an addition = %+v", view.Crew.Pay)
	}
}

func TestOldWorkOrderTextKeepsItsWordsWithoutStages(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14"})
	token := tc.assignmentLink(visit)
	inWords := workOrder(65_000)
	inWords.Payment, inWords.PaymentNote = domain.WorkOrderPaymentInstallments, "進場 3 成、完工 7 成"
	view := tc.agreeWorkOrder(token, visit, inWords)
	if pay := view.Crew.Pay; len(pay.Stages) != 0 || !pay.SplitUnknown || view.Crew.WorkOrders[0].PaymentNote != "進場 3 成、完工 7 成" {
		t.Fatalf("old text = %+v %+v", pay, view.Crew.WorkOrders)
	}
	if stages := tc.designerClaim(caseID, tc.claimPay(token, 1_000).ID).Pay.Stages; len(stages) != 0 {
		t.Fatalf("designer stages = %+v", stages)
	}

	plain := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-14", AgreedPay: agreedPay(40_000)})
	if pay := tc.anonymous().shareView(tc.assignmentLink(plain)).Crew.Pay; pay.Agreed != 40_000 || len(pay.Stages) != 0 || pay.SplitUnknown {
		t.Fatalf("pay without a work order = %+v", pay)
	}
	daily := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿川", StartsOn: "2026-12-14", DayRate: agreedPay(3_000)})
	if crew := tc.anonymous().shareView(tc.assignmentLink(daily)).Crew; crew.Pay != nil || crew.Labor == nil {
		t.Fatalf("day labour = %+v %+v", crew.Pay, crew.Labor)
	}
}

func TestWorkOrderStagesMustAddUp(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	visit := tc.assign(tc.newCase("林宅"), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14"})
	tc.saveWorkOrder(visit, inStages(workOrder(65_000), 30, 60), http.StatusBadRequest)
	tc.saveWorkOrder(visit, inStages(workOrder(65_000)), http.StatusBadRequest)
	onFinish := inStages(workOrder(65_000), 30, 70)
	onFinish.Payment = domain.WorkOrderPaymentOnFinish
	if order := tc.saveWorkOrder(visit, onFinish, http.StatusOK).WorkOrders[0]; len(order.PayStages) != 0 {
		t.Fatalf("stages kept on a single payment: %+v", order)
	}
	changed := inStages(workOrder(65_000), 40, 60)
	changed.BasedOn = tc.saveWorkOrder(visit, withBase(inStages(workOrder(65_000), 30, 70), tc, visit), http.StatusOK).WorkOrders[0].ID
	if order := tc.saveWorkOrder(visit, changed, http.StatusOK).WorkOrders[0]; order.PayStages[0].Percent != 40 {
		t.Fatalf("changing only the split = %+v", order)
	}
}

func withBase(order store.CrewWorkOrderInput, tc *testClient, visit int64) store.CrewWorkOrderInput {
	tc.t.Helper()
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/work-orders/skip", visit), store.CrewWorkOrderSkipInput{SourceKeys: []string{}}, http.StatusOK, &assignment)
	order.BasedOn = assignment.WorkOrders[0].ID
	return order
}
