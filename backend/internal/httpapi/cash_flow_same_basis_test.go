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

func (tc *testClient) equalInstallments(caseID int64, amount int64, names ...string) []store.PaymentMilestone {
	tc.t.Helper()
	inputs := make([]store.MilestoneInput, len(names))
	for i, name := range names {
		inputs[i] = store.MilestoneInput{Name: name, Amount: amount}
	}
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: inputs}, http.StatusOK, &payments)
	return payments.Milestones
}

func leftOutOf(flow store.CashFlow, direction store.CashFlowDirection) []string {
	lines := []string{}
	for _, left := range flow.NotIncluded {
		if left.Direction == direction {
			lines = append(lines, fmt.Sprintf("%s %s %d %s", left.Label, left.Reason, left.Amount, left.On))
		}
	}
	return lines
}

func TestInstallmentNamedAfterATradeIsBilledWhenThatTradeIsPaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 25, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.costedCase("2026-12-17", "2027-03-17")
	ms := tc.equalInstallments(caseID, 200000, "訂金", "木作進場", "油漆完工", "第 4 期", "尾款")
	tc.requestPayment(ms[0].ID)
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2027-01-10", EndsOn: "2027-01-20"})
	painter := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆工程", CrewName: "阿漆", StartsOn: "2027-01-26", EndsOn: "2027-01-31", AgreedPay: agreedPay(30000)})

	basis := func() (income, wage, client, designer string) {
		flow := tc.cashFlow("", http.StatusOK)
		for _, item := range cashFlowItemsOf(flow, store.CashFlowMilestone) {
			if item.MilestoneID == ms[2].ID {
				income = item.OriginalOn + " " + item.On
			}
		}
		for _, item := range cashFlowItemsOf(flow, store.CashFlowCrewAgreed) {
			wage = item.On
		}
		return income, wage, tc.progressView(caseID).Progress.Money.Construction.Lines[2].Expected.On, tc.designerEstimates(caseID)[2]
	}
	if income, wage, client, designer := basis(); income != "2027-01-30 2027-02-06" || wage != "2027-01-30" || client != "2027-01-30" || designer != "2027-01-30" {
		t.Fatalf("billed %q, wage %q, client %q, designer %q; want all from the last day the painters work", income, wage, client, designer)
	}
	if got := tc.designerEstimates(caseID); got[1] != "2027-01-11" || got[3] != "2027-02-23" || got[4] != "2027-03-17" {
		t.Fatalf("other installments = %q", got)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", painter), store.CrewAssignmentInput{Trade: "油漆工程", CrewName: "阿漆", StartsOn: "2027-02-01", EndsOn: "2027-02-04", AgreedPay: agreedPay(30000)}, http.StatusOK, nil)
	if income, wage, client, _ := basis(); income != "2027-02-03 2027-02-10" || wage != "2027-02-03" || client != "2027-02-03" {
		t.Fatalf("after moving the painters: billed %q, wage %q, client %q", income, wage, client)
	}

	*tc.clock = time.Date(2027, 2, 2, 4, 0, 0, 0, time.UTC)
	tc.login()
	tc.reportCrewDone(painter)
	if flow := tc.cashFlow("", http.StatusOK); !slices.ContainsFunc(cashFlowItemsOf(flow, store.CashFlowMilestone), func(item store.CashFlowItem) bool {
		return item.MilestoneID == ms[2].ID && item.OriginalOn == "2027-02-02"
	}) {
		t.Fatalf("finished early, still billed on another day: %+v", cashFlowItemsOf(flow, store.CashFlowMilestone))
	}
	if ready := tc.receivables().BillingReady; slices.ContainsFunc(ready, func(m store.BillingReadyMilestone) bool { return m.MilestoneID == ms[2].ID }) {
		t.Fatalf("a name alone must not turn into a billing reminder: %+v", ready)
	}
}

func TestAcceptanceIncomeAndWagesUseTheSameExpectedDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 25, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.costedCase("2026-12-17", "2027-01-20")
	ms := tc.equalInstallments(caseID, 500000, "訂金", "驗收款")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "清潔", CrewName: "阿清", StartsOn: "2027-01-27", EndsOn: "2027-01-28"})
	if got := tc.designerEstimates(caseID)[1]; got != "2027-01-29" {
		t.Fatalf("acceptance expected on %q, want the day after the last crew", got)
	}
	items := cashFlowItemsOf(tc.cashFlow("", http.StatusOK), store.CashFlowMilestone)
	if len(items) != 1 || items[0].MilestoneID != ms[1].ID || items[0].OriginalOn != "2027-01-29" {
		t.Fatalf("acceptance income = %+v", items)
	}
}

func TestCashFlowNamesEveryAmountItLeavesOut(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 25, 2, 0, 0, 0, time.UTC)
	tc.login()

	planned := tc.costedCase("2026-12-17", "2027-03-17")
	ms := tc.equalInstallments(planned, 200000, "訂金", "油漆完工", "第 3 期", "驗收款", "保固款")
	tc.requestPayment(ms[0].ID)
	tc.recordPayment(ms[0].ID, 50000, "2026-12-25", "")
	tc.setTrigger(ms[2].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.setRetention(ms[4].ID, 12, http.StatusOK)
	tc.assign(planned, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2027-01-26", EndsOn: "2027-01-29", AgreedPay: agreedPay(30000)})
	tc.assign(planned, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2027-03-01", EndsOn: "2027-03-05", AgreedPay: agreedPay(70000)})

	undated := tc.caseWithConfirmedQuote(90000)
	undatedMs := tc.equalInstallments(undated, 30000, "訂金", "中期款", "保固金")
	tc.requestPayment(undatedMs[0].ID)

	paused := tc.caseWithConfirmedQuote(80000)
	tc.setMilestones(paused, 40000, 40000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", paused), nil, http.StatusOK, nil)

	tc.addExpense(planned, store.ExpenseInput{SpentOn: "2026-12-20", Payee: "五金行", Amount: 1200, ExpectedPayOn: "2027-03-31"})
	tc.addExpense(planned, store.ExpenseInput{SpentOn: "2026-12-20", Payee: "燈具行", Amount: 6000, Paid: true, PaidOn: "2026-12-20", Reimbursable: true})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/deposits", planned), store.DepositInput{Payee: "管委會", Amount: 20000, PaidOn: "2026-12-20"}, http.StatusCreated, nil)
	tc.addStudioCost(store.StudioCostInput{Name: "買電腦", Amount: 45000, Day: 10, EveryMonths: 0, FromMonth: "2027-04"})
	tc.addStudioCost(store.StudioCostInput{Name: "房租", Amount: 20000, Day: 5, EveryMonths: 1, FromMonth: "2027-01"})

	flow := tc.cashFlow("", http.StatusOK)
	wantIn := []string{
		"工程款（第 3 期） after_window 200000 2027-03-24",
		"工程款（驗收款） after_window 200000 2027-03-24",
		"工程款（保固款） not_accepted 200000 ",
		"工程款（保固金） no_warranty_months 30000 ",
		"工程款（中期款） no_date 30000 ",
		"2 期還沒收 archived 80000 ",
		"押金退還・管委會 no_date 20000 ",
		"代墊款 not_billed 6000 ",
	}
	if got := leftOutOf(flow, store.CashIn); !slices.Equal(got, wantIn) {
		t.Errorf("income left out = %q\nwant %q", got, wantIn)
	}
	wantOut := []string{"木作・阿木 after_window 70000 2027-03-05", "五金行 after_window 1200 2027-03-31", "買電腦 after_window 45000 2027-04-10"}
	if got := leftOutOf(flow, store.CashOut); !slices.Equal(got, wantOut) {
		t.Errorf("spending left out = %q\nwant %q", got, wantOut)
	}

	for _, contract := range []struct{ caseID, total, received int64 }{{planned, 1000000, 50000}, {undated, 90000, 0}, {paused, 80000, 0}} {
		accounted := contract.received
		for _, week := range flow.Weeks {
			for _, item := range week.Items {
				if item.CaseID == contract.caseID && item.Direction == store.CashIn {
					accounted += item.Amount
				}
			}
		}
		for _, left := range flow.NotIncluded {
			if left.CaseID == contract.caseID && left.Direction == store.CashIn && left.Kind != store.CashFlowAdvance && left.Kind != store.CashFlowDeposit {
				accounted += left.Amount
			}
		}
		if accounted != contract.total {
			t.Errorf("case %d: received, forecast and left out add up to %d, want the contract total %d", contract.caseID, accounted, contract.total)
		}
	}
}
