package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) setLaborDay(scheduleID int64, date string, workers int) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/labor-days/%s", scheduleID, date), store.CrewLaborDayInput{Workers: workers}, http.StatusOK, nil)
}

func TestUnpaidLaborListsDayRateCrewsWithWagesNotYetRecorded(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-20", EndsOn: "2026-12-05", DayRate: agreedPay(2500)})
	nameless := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-11-20", EndsOn: "2026-11-22", DayRate: agreedPay(2000)})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-20", EndsOn: "2026-11-22", AgreedPay: agreedPay(30000)})
	tc.setLaborDay(nameless, "2026-11-20", 1)
	check := func(label string, crews int, amount int64) {
		t.Helper()
		summary := tc.listedCases()[caseID]
		if summary.UnpaidLabor != crews || summary.UnpaidLaborAmount != amount || (crews > 0 && summary.UnpaidLaborScheduleID != id) {
			t.Fatalf("%s: unpaid labor = %d crews NT$ %d schedule %d", label, summary.UnpaidLabor, summary.UnpaidLaborAmount, summary.UnpaidLaborScheduleID)
		}
	}

	check("no labor days yet", 0, 0)
	tc.setLaborDay(id, "2026-11-20", 2)
	tc.setLaborDay(id, "2026-11-21", 1)
	check("last labor day 10 days ago", 1, 7500)
	tc.setLaborDay(id, "2026-11-28", 1)
	check("still working within 7 days", 0, 0)
	tc.laterDays(5)
	check("schedule ended", 1, 10000)

	token := tc.assignmentLink(id)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿土", "amount": 3000, "description": "出工"}, http.StatusCreated, nil)
	check("crew claim", 1, 7000)
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", claims[0].ID), map[string]any{"amount": 3000, "spentOn": "2026-12-06"}, http.StatusOK, nil)
	check("recorded claim is not counted twice", 1, 7000)

	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-06", Payee: "阿土", Trade: "水電", Amount: 7000, Paid: true, PaidOn: "2026-12-06"})
	check("expense for another trade", 1, 7000)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-06", Payee: " 阿土 ", Trade: "泥作", Amount: 5000, Paid: true, PaidOn: "2026-12-06"})
	check("partly recorded", 1, 2000)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-06", Payee: "阿土", Trade: "泥作", Amount: 2000, Paid: true, PaidOn: "2026-12-06"})
	check("wages recorded", 0, 0)
}

func TestUnpaidLaborMatchesRecordedWagesByLooseTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-20", EndsOn: "2026-11-22", DayRate: agreedPay(2500)})
	tc.setLaborDay(id, "2026-11-20", 2)
	check := func(label string, crews int, amount int64) {
		t.Helper()
		summary := tc.listedCases()[caseID]
		if summary.UnpaidLabor != crews || summary.UnpaidLaborAmount != amount {
			t.Fatalf("%s: unpaid labor = %d crews NT$ %d", label, summary.UnpaidLabor, summary.UnpaidLaborAmount)
		}
	}

	check("nothing recorded", 1, 5000)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-25", Payee: "阿明", Trade: "電工", Amount: 5000, Paid: true, PaidOn: "2026-11-25"})
	check("電工 is another trade", 1, 5000)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-25", Payee: "阿明", Trade: "水電工程", Amount: 3000, Paid: true, PaidOn: "2026-11-25"})
	check("水電工程 counts as 水電", 1, 2000)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-25", Payee: "阿明", Trade: " 水電師傅 ", Amount: 2000, Paid: true, PaidOn: "2026-11-25"})
	check("wages recorded", 0, 0)
}

func TestFeedbackDueOnceSevenDaysAfterAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	reminded := tc.newCase("王宅")
	submitted := tc.newCase("李宅")
	stale := tc.newCase("陳宅")
	for _, id := range []int64{reminded, submitted, stale} {
		tc.acceptCase(id)
	}
	due := func(caseID int64) int { return tc.listedCases()[caseID].FeedbackDue }

	tc.laterDays(6)
	if due(reminded) != 0 {
		t.Fatal("feedback is not due 6 days after acceptance")
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.progressToken(submitted)+"/feedback", store.ClientFeedbackInput{Rating: 5}, http.StatusOK, nil)
	tc.laterDays(1)
	if due(reminded) != 1 || due(stale) != 1 || due(submitted) != 0 {
		t.Fatalf("7 days after acceptance: reminded %d stale %d submitted %d", due(reminded), due(stale), due(submitted))
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", reminded), nil, http.StatusOK, nil)
	if due(reminded) != 0 {
		t.Fatal("asking once on LINE clears the home item for good")
	}
	tc.laterDays(store.FeedbackAskWithinDays - 7)
	if due(stale) != 1 {
		t.Fatal("still due on day 60")
	}
	tc.laterDays(1)
	if due(stale) != 0 {
		t.Fatal("cases accepted more than 60 days ago are left out")
	}
}

func TestInvoiceReadyCountsUninvoicedPaymentsOfCasesWithInvoiceInfo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	milestones := tc.setMilestones(caseID, 100000, 50000, 30000)
	tc.recordPayment(milestones[0].ID, 100000, "2026-11-28", "")
	tc.recordPayment(milestones[1].ID, 50000, "2026-11-29", "AB-12345678")
	ready := func() int { return tc.listedCases()[caseID].InvoiceReady }

	tc.issueInvoices(true)
	if ready() != 0 {
		t.Fatal("no invoice info yet")
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/invoice-info", caseID), store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerPersonal, BuyerName: "林小姐"}, http.StatusOK, nil)
	if ready() != 1 {
		t.Fatalf("invoice ready = %d, want 1", ready())
	}
	tc.issueInvoices(false)
	if ready() != 0 {
		t.Fatal("studio that does not issue invoices sees nothing")
	}
}

func TestDrawingRemindsAreCountedApartFromOtherReminders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("簽圖")
	plan := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
	tc.markShareSent(tc.requestDrawingApproval(plan.ID, http.StatusOK))
	tc.laterDays(2)
	if summary := tc.listedCases()[caseID]; summary.DrawingRemindsDue != 0 {
		t.Fatalf("drawing reminds due after 2 days = %d", summary.DrawingRemindsDue)
	}
	tc.laterDays(1)
	if summary := tc.listedCases()[caseID]; summary.DrawingRemindsDue != 1 || summary.ClientRemindsDue != 1 {
		t.Fatalf("after 3 days: drawing %d of %d", summary.DrawingRemindsDue, summary.ClientRemindsDue)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/approval/reminded", plan.ID), nil, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; summary.DrawingRemindsDue != 0 {
		t.Fatalf("after reminding = %d", summary.DrawingRemindsDue)
	}
}
