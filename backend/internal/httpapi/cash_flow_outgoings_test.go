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

func paymentsOf(flow store.CashFlow, caseID int64) []string {
	lines := []string{}
	for _, week := range flow.Weeks {
		for _, item := range week.Items {
			if item.CaseID == caseID && item.Direction == store.CashOut {
				lines = append(lines, fmt.Sprintf("%s %s %s %d", item.On, item.Kind, item.Label, item.Amount))
			}
		}
	}
	slices.Sort(lines)
	return lines
}

func TestCashFlowPaysWhatWasAgreedOnTheDayItIsDue(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 8, 17, 0, 0, 0, time.UTC)
	caseID := tc.caseWithCostedQuote(
		marginItem("水電", "全室配線", 1000, 200000, 120000),
		marginItem("泥作", "浴室貼磚", 1000, 100000, 80000),
		marginItem("木作", "衣櫃", 1000, 100000, 60000),
		marginItem("油漆", "全室油漆", 1000, 60000, 40000),
		marginItem("系統櫃", "廚櫃", 1000, 150000, 90000),
		marginItem("鋁窗", "陽台窗", 1000, 40000, 20000),
		marginItem("清潔", "細清", 1000, 12000, 8000),
		item("窗簾", "客廳窗簾", "式", 1000, 30000),
	)
	tc.stopNotice(store.StopNoticeInput{Title: "颱風停工", StartsOn: "2026-12-22", EndsOn: "2026-12-22", CaseIDs: []int64{caseID}})

	electrician := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電工程", CrewName: "阿明", StartsOn: "2026-12-13", EndsOn: "2026-12-20"})
	link := tc.assignmentLink(electrician)
	order := workOrder(60000)
	order.Payment, order.PaymentNote = domain.WorkOrderPaymentInstallments, "進場 3 成、完工 7 成"
	agree := func(input store.CrewWorkOrderInput) {
		saved := tc.saveWorkOrder(electrician, input, http.StatusOK)
		tc.anonymous().answerWorkOrder(link, saved.WorkOrders[len(saved.WorkOrders)-1].ID, "confirm", workOrderConfirmRequest{Name: "阿明"}, http.StatusOK)
	}
	agree(order)
	tc.decidedChangeOrder(caseID, "多一組插座", "", true, marginItem("水電", "插座", 1000, 9000, 4000))
	added := tc.caseScheduleEntry(caseID, electrician).WorkOrderExtras
	added[0].UnitPrice = 5000
	extra := pricedWorkOrder(added...)
	extra.Extra = true
	agree(extra)
	tc.claimPay(link, 10000)

	tiler := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-07", EndsOn: "2026-12-11", DayRate: agreedPay(3000)})
	tc.setLaborDay(tiler, "2026-12-07", 2)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-08", Payee: "阿土", Trade: "泥作", Amount: 4000, Paid: true, PaidOn: "2026-12-08"})

	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-01", EndsOn: "2026-12-04"})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "阿木", Trade: "木作", Amount: 25000, ExpectedPayOn: "2026-12-15"})

	painter := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-01", EndsOn: "2026-12-04", AgreedPay: agreedPay(30000)})
	tc.claimPay(tc.assignmentLink(painter), 35000)

	tc.assign(caseID, store.CrewAssignmentInput{Trade: "系統櫃", CrewName: "阿櫃", StartsOn: "2026-12-21", EndsOn: "2026-12-22", AgreedPay: agreedPay(50000)})
	tc.materialOrder(caseID, store.MaterialOrderInput{Item: "廚櫃", Trade: "系統櫃", OrderedOn: "2026-12-01", ExpectedOn: "2026-12-24"})
	tc.materialOrder(caseID, store.MaterialOrderInput{Item: "窗框", Trade: "鋁窗", OrderedOn: "2026-12-01"})

	flow := tc.cashFlow("", http.StatusOK)
	want := []string{
		"2026-12-11 crew 泥作・阿土 74000",
		"2026-12-11 crew_agreed 泥作・阿土 2000",
		"2026-12-14 crew_agreed 水電工程・阿明 9500",
		"2026-12-15 payable 阿木・木作 25000",
		"2026-12-16 crew_claim 水電工程・阿明 10000",
		"2026-12-16 crew_claim 油漆・阿漆 35000",
		"2026-12-19 crew_agreed 水電工程・阿明 45500",
		"2026-12-21 crew_agreed 系統櫃・阿櫃 50000",
		"2026-12-24 material 系統櫃材料 40000",
	}
	if got := paymentsOf(flow, caseID); !slices.Equal(got, want) {
		t.Errorf("payments = %q\nwant %q", got, want)
	}
	wantUndated := []store.UndatedOutgoing{
		{CaseID: caseID, CaseName: "毛利測試", Trade: "木作", Amount: 35000, Reason: store.UndatedVisitsOver},
		{CaseID: caseID, CaseName: "毛利測試", Trade: "鋁窗", Amount: 20000, Reason: store.UndatedNoArrival},
		{CaseID: caseID, CaseName: "毛利測試", Trade: "清潔", Amount: 8000, Reason: store.UndatedNotScheduled},
	}
	if !slices.Equal(flow.UndatedOut, wantUndated) {
		t.Errorf("undated = %+v, want %+v", flow.UndatedOut, wantUndated)
	}
	if wantMissing := []store.MissingCost{{CaseID: caseID, CaseName: "毛利測試", Trade: "窗簾"}}; !slices.Equal(flow.MissingCosts, wantMissing) {
		t.Errorf("missing = %+v, want %+v", flow.MissingCosts, wantMissing)
	}
	if flow.ConfirmedOut != 25000 || flow.EstimatedOut != 266000 {
		t.Errorf("out = %d confirmed and %d estimated, want 25000 and 266000", flow.ConfirmedOut, flow.EstimatedOut)
	}
	const recorded, undated = 4000 + 25000, 35000 + 20000 + 8000
	if cost := tc.profitOf(caseID).Cost; cost != recorded+flow.EstimatedOut+undated {
		t.Errorf("expected cost = %d, want the %d recorded, %d forecast and %d undated", cost, recorded, flow.EstimatedOut, undated)
	}
}

func TestCashFlowAfterAcceptanceOwesOnlyWhatWasAgreed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 8, 17, 0, 0, 0, time.UTC)
	quoted := func() int64 {
		return tc.caseWithCostedQuote(marginItem("水電", "全室配線", 1000, 200000, 120000), marginItem("清潔", "細清", 1000, 12000, 8000))
	}
	finishedVisit := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-01", EndsOn: "2026-12-04", AgreedPay: agreedPay(100000)}

	accepted := quoted()
	tc.assign(accepted, finishedVisit)
	tc.addExpense(accepted, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "阿明", Trade: "水電", Amount: 90000, Paid: true, PaidOn: "2026-12-05"})
	tc.acceptCase(accepted)

	paused := quoted()
	visit := tc.assign(paused, finishedVisit)
	tc.claimPay(tc.assignmentLink(visit), 40000)
	tc.addExpense(paused, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "五金行", Trade: "水電", Amount: 3000})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", paused), nil, http.StatusOK, nil)

	flow := tc.cashFlow("", http.StatusOK)
	if got := paymentsOf(flow, accepted); !slices.Equal(got, []string{"2026-12-09 crew_agreed 水電・阿明 10000"}) {
		t.Errorf("accepted case = %q, want only the 10000 held back", got)
	}
	if got := paymentsOf(flow, paused); !slices.Equal(got, []string{"2026-12-09 payable 五金行・水電 3000"}) {
		t.Errorf("paused case = %q, want only the bill already recorded", got)
	}
	if len(flow.UndatedOut) != 0 || len(flow.MissingCosts) != 0 {
		t.Errorf("undated = %+v, missing = %+v, want nothing for finished or paused cases", flow.UndatedOut, flow.MissingCosts)
	}
}

func TestCashFlowBeforeAContractStillKnowsTheAgreedPay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 8, 17, 0, 0, 0, time.UTC)
	caseID := tc.newCase("還在談")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿拆", StartsOn: "2026-12-10", EndsOn: "2026-12-12"})
	order := workOrder(20000)
	order.Payment, order.PaymentNote = domain.WorkOrderPaymentInstallments, "看進度付"
	tc.saveWorkOrder(visit, order, http.StatusOK)
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2027-03-02", EndsOn: "2027-03-05"})

	flow := tc.cashFlow("", http.StatusOK)
	agreed := cashFlowItemsOf(flow, store.CashFlowCrewAgreed)
	if len(agreed) != 1 || agreed[0].On != "2026-12-12" || agreed[0].Amount != 20000 || agreed[0].PaymentNote != "看進度付" || agreed[0].PayAt != domain.CrewPayAtFinish || !agreed[0].Estimated {
		t.Errorf("agreed = %+v, want all 20000 when the work ends with the terms spelled out", agreed)
	}
	if want := []store.MissingCost{{CaseID: caseID, CaseName: "還在談", Trade: "水電"}}; !slices.Equal(flow.MissingCosts, want) {
		t.Errorf("missing = %+v, want %+v and nothing beyond the window", flow.MissingCosts, want)
	}
}
