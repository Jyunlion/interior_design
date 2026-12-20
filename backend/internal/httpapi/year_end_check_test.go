package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type yearEndFixture struct {
	contractCase int64
	supplyCase   int64
	photoExpense int64
}

func (tc *testClient) yearEndFixture() yearEndFixture {
	tc.t.Helper()
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳大明", Aliases: []string{"陳師傅"}}, http.StatusCreated, nil)
	contractCase := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(contractCase, 10000, 21000, 30000, 40000, 5000)
	tc.recordPayment(milestones[0].ID, 10000, "2025-12-31", "")
	tc.recordPayment(milestones[1].ID, 21000, "2026-01-01", "AB-11111111")
	notNeeded := tc.recordPayment(milestones[2].ID, 30000, "2026-03-15", "")
	tc.do(http.MethodPut, fmt.Sprintf("/api/payment-records/%d", notNeeded.Payments[0].ID),
		store.PaymentRecordUpdateInput{Method: store.PaymentMethodTransfer, InvoiceNotNeeded: true}, http.StatusOK, nil)
	tc.recordPayment(milestones[3].ID, 40000, "2026-11-30", "")
	*tc.clock = time.Date(2026, 6, 1, 2, 0, 0, 0, time.UTC)
	tc.requestPayment(milestones[4].ID)
	*tc.clock = time.Date(2026, 12, 15, 2, 0, 0, 0, time.UTC)

	supplyCase := tc.newCase("林宅")
	photo := tc.uploadPhoto(supplyCase)
	withPhoto := tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2026-02-01", Payee: "冠軍建材", Amount: 10500, InvoiceNo: "CD-22222222", Paid: true, PaidOn: "2026-02-01", PhotoIDs: []int64{photo.ID}})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2026-04-02", Payee: "冠軍建材", Amount: 3000, Paid: true, PaidOn: "2026-04-02"})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2026-05-01", Payee: "陳師傅", Amount: 25000, Paid: true, PaidOn: "2026-05-02"})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2026-06-01", Payee: "王小華", Amount: 20010, Paid: true, PaidOn: "2026-06-03"})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2026-06-05", Payee: "王小華", Amount: 5000, Paid: true, PaidOn: "2026-06-05"})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2026-07-01", Payee: "全國電子", Amount: 8000, Paid: true, PaidOn: "2026-07-01", Reimbursable: true})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2025-12-20", Payee: "燈具行", Amount: 4000, Paid: true, PaidOn: "2026-01-05"})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2026-12-10", Payee: "還沒付", Amount: 6000})
	tc.addExpense(supplyCase, store.ExpenseInput{SpentOn: "2025-11-01", Payee: "去年", Amount: 1000, Paid: true, PaidOn: "2025-11-02"})
	return yearEndFixture{contractCase: contractCase, supplyCase: supplyCase, photoExpense: withPhoto.ID}
}

func yearEndExpenseIDs(list store.YearEndList[store.YearEndExpense]) []string {
	payees := []string{}
	for _, e := range list.Items {
		payees = append(payees, e.SpentOn+" "+e.Payee)
	}
	return payees
}

func TestYearEndCheckListsGapsPerSection(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計", TaxID: "12345678", IssuesInvoices: true, TargetMarginPercent: 20}, http.StatusOK, nil)
	fixture := tc.yearEndFixture()
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	for _, bad := range []string{"", "2027", "1999", "abcd"} {
		tc.do(http.MethodGet, "/api/reports/year-end?year="+bad, nil, http.StatusBadRequest, nil)
	}

	var check store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &check)
	if check.Year != "2026" || check.From != "2026-01-01" || check.To != "2026-12-31" || check.AsOf != "2026-12-20" || !check.IssuesInvoices || !check.HasTaxID {
		t.Fatalf("head = %+v", check)
	}
	if check.Uninvoiced.Count != 1 || check.Uninvoiced.Amount != 40000 || check.Uninvoiced.Items[0].PaidOn != "2026-11-30" || check.Uninvoiced.Items[0].CaseID != fixture.contractCase {
		t.Fatalf("uninvoiced = %+v", check.Uninvoiced)
	}
	if check.UnpaidRequests.Count != 1 || check.UnpaidRequests.Amount != 5000 || check.UnpaidRequests.Items[0].RequestedOn != "2026-06-01" || check.UnpaidRequests.Items[0].DaysOverdue <= 0 {
		t.Fatalf("unpaid requests = %+v", check.UnpaidRequests)
	}
	wantReceipts := []string{"2025-12-20 燈具行", "2026-04-02 冠軍建材", "2026-05-01 陳師傅", "2026-06-01 王小華", "2026-06-05 王小華", "2026-07-01 全國電子", "2026-12-10 還沒付"}
	if got := yearEndExpenseIDs(check.MissingReceipts); !reflect.DeepEqual(got, wantReceipts) || check.MissingReceipts.Amount != 71010 {
		t.Fatalf("missing receipts = %v amount %d", got, check.MissingReceipts.Amount)
	}
	for _, e := range check.MissingReceipts.Items {
		if e.ExpenseID == fixture.photoExpense || e.CaseID != fixture.supplyCase {
			t.Fatalf("receipt item = %+v", e)
		}
	}
	wantInvoices := []string{"2026-04-02 冠軍建材", "2026-06-01 王小華", "2026-06-05 王小華", "2026-12-10 還沒付"}
	if got := yearEndExpenseIDs(check.MissingInputInvoices); !reflect.DeepEqual(got, wantInvoices) || check.MissingInputInvoices.Amount != 34010 {
		t.Fatalf("missing input invoices = %v amount %d", got, check.MissingInputInvoices.Amount)
	}
	wantPayees := []store.YearEndPayee{{Payee: "王小華", Count: 2, Paid: 25010, LargeCount: 1}, {Payee: "燈具行", Count: 1, Paid: 4000}}
	if !reflect.DeepEqual(check.UnlistedPayees.Items, wantPayees) || check.UnlistedPayees.Amount != 29010 {
		t.Fatalf("unlisted payees = %+v", check.UnlistedPayees)
	}

	if len(check.Periods) != 6 {
		t.Fatalf("periods = %+v", check.Periods)
	}
	first := check.Periods[0]
	if first.Period != "2026-01" || first.From != "2026-01-01" || first.To != "2026-02-28" || first.SalesCount != 1 || first.SalesAmount != 21000 || first.SalesTax != 1000 || first.InputCount != 1 || first.InputTax != 500 || first.EstimatedTax != 500 {
		t.Fatalf("first period = %+v", first)
	}
	if last := check.Periods[5]; last.Period != "2026-11" || last.UninvoicedCount != 1 || last.UninvoicedAmount != 40000 {
		t.Fatalf("last period = %+v", last)
	}
	for _, period := range check.Periods {
		start, err := store.ParseTaxPeriod(period.Period)
		if err != nil {
			t.Fatal(err)
		}
		report, err := tc.store.TaxPeriodReport(t.Context(), start)
		if err != nil {
			t.Fatal(err)
		}
		if period.SalesCount != report.Totals.Count || period.SalesAmount != report.Totals.Amount || period.SalesTax != report.Totals.Tax || period.RefundTax != report.RefundTotals.Tax ||
			period.InputCount != report.InputTotals.Count || period.InputTax != report.InputTotals.Tax || period.EstimatedTax != report.EstimatedTax ||
			period.UninvoicedCount != report.UninvoicedCount || period.UninvoicedAmount != report.UninvoicedTotal {
			t.Fatalf("period %s = %+v, tax report = %+v", period.Period, period, report)
		}
	}
}

func TestYearEndCheckPastYearAndEmptyYear(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 6, 10, 2, 0, 0, 0, time.UTC)
	var empty store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &empty)
	if empty.IssuesInvoices || empty.HasTaxID || empty.Uninvoiced.Items == nil || empty.UnpaidRequests.Count != 0 || empty.MissingReceipts.Count != 0 || empty.UnlistedPayees.Items == nil {
		t.Fatalf("empty = %+v", empty)
	}
	if len(empty.Periods) != 3 || empty.Periods[2].Period != "2026-05" {
		t.Fatalf("periods so far = %+v", empty.Periods)
	}

	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	tc.yearEndFixture()
	*tc.clock = time.Date(2027, 1, 10, 2, 0, 0, 0, time.UTC)
	tc.login()
	var last store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2025", nil, http.StatusOK, &last)
	if last.AsOf != "2025-12-31" || len(last.Periods) != 6 {
		t.Fatalf("past head = %+v", last)
	}
	if last.Uninvoiced.Count != 1 || last.Uninvoiced.Amount != 10000 || last.UnpaidRequests.Count != 0 {
		t.Fatalf("past payments = %+v / %+v", last.Uninvoiced, last.UnpaidRequests)
	}
	if got := yearEndExpenseIDs(last.MissingReceipts); !reflect.DeepEqual(got, []string{"2025-11-01 去年", "2025-12-20 燈具行"}) {
		t.Fatalf("past receipts = %v", got)
	}
	if !reflect.DeepEqual(last.UnlistedPayees.Items, []store.YearEndPayee{{Payee: "去年", Count: 1, Paid: 1000}}) {
		t.Fatalf("past payees = %+v", last.UnlistedPayees)
	}
}

func TestYearEndCheckCountsCrewClaimPhotosAsReceipts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	record := func(photoIDs []int64, amount int64) {
		t.Helper()
		assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
		token := tc.assignmentLink(assignment)
		ids := []int64{}
		for range photoIDs {
			ids = append(ids, uploadedPhotoID(tc.anonymous(), "/api/share/"+token+"/crew-claim-photos"))
		}
		var view shareView
		tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿明", "amount": amount, "description": "配管", "photoIds": ids}, http.StatusCreated, &view)
		tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", view.Crew.Claims[0].ID), map[string]any{"amount": amount, "spentOn": "2026-12-01"}, http.StatusOK, nil)
	}
	record([]int64{1}, 3000)
	record(nil, 700)
	var check store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &check)
	if check.MissingReceipts.Count != 1 || check.MissingReceipts.Amount != 700 {
		t.Fatalf("missing receipts = %+v", check.MissingReceipts)
	}
}

func TestYearEndCheckQueryCountStaysFlat(t *testing.T) {
	t.Parallel()
	const budget = 13
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	queries := func() int64 {
		*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	empty := queries()
	fixture := tc.yearEndFixture()
	for day := 1; day <= 5; day++ {
		tc.addExpense(fixture.supplyCase, store.ExpenseInput{SpentOn: fmt.Sprintf("2026-08-%02d", day), Payee: fmt.Sprintf("廠商%d", day), Amount: 1000, Paid: true, PaidOn: "2026-08-10"})
	}
	busy := queries()
	if busy > budget || busy != empty {
		t.Fatalf("GET /api/reports/year-end ran %d queries with no data and %d with data, budget %d", empty, busy, budget)
	}
}
