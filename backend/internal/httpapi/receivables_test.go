package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestReceivablesOverview(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 300000, 400000, 300000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-11-28"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), nil, http.StatusOK, nil)

	other := tc.caseWithConfirmedQuote(200000)
	otherMs := tc.setMilestones(other, 200000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", otherMs[0].ID), store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-15"}, http.StatusOK, nil)

	expensePath := fmt.Sprintf("/api/cases/%d/expenses", caseID)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "阿明", Amount: 80000, Paid: true, PaidOn: "2026-11-30"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 120000, Paid: true}, http.StatusCreated, nil)
	var owed store.Expense
	tc.do(http.MethodPost, expensePath, store.ExpenseInput{SpentOn: "2026-12-03", Payee: "阿明", Trade: "水電", Amount: 30000}, http.StatusCreated, &owed)

	archived := tc.caseWithConfirmedQuote(500000)
	archivedMs := tc.setMilestones(archived, 500000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", archivedMs[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", archived), store.ExpenseInput{SpentOn: "2026-12-02", Payee: "老王", Amount: 9000, Paid: true}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)

	*tc.clock = time.Date(2026, 12, 20, 16, 30, 0, 0, time.UTC)
	tc.login()
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)

	if overview.Month != "2026-12" {
		t.Errorf("month = %q, want 2026-12 (Taipei is already 12/21)", overview.Month)
	}
	if overview.CollectedThisMonth != 150000 || overview.CollectedLastMonth != 300000 {
		t.Errorf("collected this/last month = %d/%d, want 150000/300000", overview.CollectedThisMonth, overview.CollectedLastMonth)
	}
	if overview.Outstanding != 400000+50000+500000 || overview.Overdue != 400000+500000 {
		t.Errorf("outstanding/overdue = %d/%d, want 950000/900000", overview.Outstanding, overview.Overdue)
	}
	if overview.Unbilled != 300000 {
		t.Errorf("unbilled = %d, want 300000", overview.Unbilled)
	}
	if overview.SpentThisMonth != 129000 || overview.SpentLastMonth != 80000 {
		t.Errorf("spent this/last month = %d/%d, want 129000/80000", overview.SpentThisMonth, overview.SpentLastMonth)
	}
	if len(overview.Months) != 6 || overview.Months[0].Month != "2026-07" || overview.Months[0].Received != 0 {
		t.Fatalf("months = %+v, want July to December", overview.Months)
	}
	var annual store.AnnualSummary
	tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, &annual)
	for i, month := range overview.Months {
		reported := annual.Months[6+i]
		if month.Month != reported.Month || month.Received != reported.Received || month.Spent != reported.Spent {
			t.Errorf("trend month = %+v, want the same as the annual summary %+v", month, reported)
		}
	}
	if len(overview.Payables) != 1 || overview.Payables[0].ExpenseID != owed.ID || overview.Payables[0].Amount != 30000 {
		t.Errorf("payables = %+v, want the unpaid plumbing bill", overview.Payables)
	}
	if len(overview.Margins) != 1 || overview.Margins[0].CaseID != caseID || overview.Margins[0].ExpenseTotal != 230000 || overview.Margins[0].ContractTotal != 1000000 {
		t.Errorf("margins = %+v, want only the active case with expenses", overview.Margins)
	}
	if len(overview.Receivables) != 3 || overview.Receivables[0].MilestoneID != ms[1].ID || overview.Receivables[0].Status != domain.PaymentOverdue {
		t.Fatalf("receivables = %+v, want the overdue second milestone first", overview.Receivables)
	}
	if archivedRow := overview.Receivables[1]; archivedRow.MilestoneID != archivedMs[0].ID || !archivedRow.CaseArchived || overview.Receivables[0].CaseArchived {
		t.Errorf("archived receivable = %+v, want it marked", archivedRow)
	}
	if partial := overview.Receivables[2]; partial.MilestoneID != otherMs[0].ID || partial.Status != domain.PaymentPartial || partial.Amount != 50000 || partial.PaidAmount != 150000 {
		t.Fatalf("partial receivable = %+v, want the 50000 shortfall", partial)
	}
	if overview.Receivables[0].DaysOutstanding != 19 {
		t.Errorf("days outstanding = %d, want 19", overview.Receivables[0].DaysOutstanding)
	}
	if len(overview.Collections) != 1 || overview.Collections[0].MilestoneID != otherMs[0].ID {
		t.Errorf("collections = %+v, want the December payment only", overview.Collections)
	}
}

func TestReceivablesRequiresLogin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusUnauthorized, nil)
}

func TestPayablesSayWhoIsPaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	tc.newContact(store.CrewContactInput{Name: "陳大明", Aliases: []string{"阿明"}})
	tc.unpaidExpense(lin, "陳師傅", 12000, "")
	tc.unpaidExpense(wang, "陳師傅", 9000, "")
	tc.unpaidExpense(lin, "阿明", 1000, "")
	tc.unpaidExpense(wang, "陳大明", 2000, "")
	today := tc.receivables().Payables[0].SpentOn
	tc.paidExpense(lin, "陳師傅", 300, today)
	tc.paidExpense(wang, "陳師傅", 400, today)

	persons := func(payables []store.Payable) map[string][]int64 {
		amounts := map[string][]int64{}
		for _, payable := range payables {
			amounts[payable.Person.Key] = append(amounts[payable.Person.Key], payable.Amount)
		}
		return amounts
	}
	overview := tc.receivables()
	if who := overview.Payables[0].Person; len(persons(overview.Payables)) != 2 || !who.NameOnly || who.Namesakes || who.Name != "陳師傅" || overview.Payables[2].Person.Name != "陳大明" {
		t.Fatalf("only the name is known = %+v", persons(overview.Payables))
	}
	tc.visitWithPhone(lin, "水電", "陳師傅", "0911-111-111")
	tc.visitWithPhone(wang, "水電", "陳師傅", "0922-222-222")
	overview = tc.receivables()
	if who := overview.Payables[0].Person; len(persons(overview.Payables)) != 3 || who.NameOnly || !who.Namesakes {
		t.Fatalf("two phones = %+v", persons(overview.Payables))
	}
	if len(overview.RecentlyPaid) != 2 || len(persons(overview.RecentlyPaid)) != 2 {
		t.Fatalf("already paid = %+v", persons(overview.RecentlyPaid))
	}
}
