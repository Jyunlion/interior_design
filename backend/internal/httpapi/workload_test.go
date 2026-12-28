package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) workload() map[string]store.WorkloadRow {
	tc.t.Helper()
	var load store.Workload
	tc.do(http.MethodGet, "/api/workload", nil, http.StatusOK, &load)
	rows := map[string]store.WorkloadRow{}
	for _, row := range load.Rows {
		rows[row.Name] = row
	}
	return rows
}

func (tc *testClient) datedCase(name, startOn, finishOn string, budget int64) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name, "startOn": startOn, "finishOn": finishOn, "budget": budget}, http.StatusCreated, &c)
	return c.ID
}

func TestWorkloadPlacesEveryOpenCaseAndClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()

	building := tc.caseWithConfirmedQuote(500000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", building), store.CaseInput{Name: "施工中", StartOn: "2026-11-01", FinishOn: "2027-01-31"}, http.StatusOK, nil)
	tc.schedule(building, "木作", "2026-11-10", "2027-02-05")

	designing := tc.datedCase("設計中", "", "", 900000)
	tc.signedAgreement(designing)

	quoted := tc.datedCase("報價中", "2027-03-01", "2027-05-31", 0)
	costed := item("水電", "全室配線", "式", 1000, 400000)
	costed["unitCost"] = 300000
	draft := tc.draftQuoteVersion(quoted, costed)
	tc.planInstallments(quoted, store.MilestoneInput{Name: "簽約", Amount: 150000}, store.MilestoneInput{Name: "完工", Amount: 250000})

	archived := tc.datedCase("封存的", "2027-01-01", "2027-02-01", 0)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)
	accepted := tc.caseWithConfirmedQuote(100000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", accepted), store.CaseInput{Name: "驗收過的"}, http.StatusOK, nil)
	tc.acceptCase(accepted)
	tc.createSample()

	intake := tc.newIntake("朋友介紹", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	tc.newIntake("還沒填的", "")

	rows := tc.workload()
	if len(rows) != 4 {
		t.Fatalf("listed %d rows: %+v", len(rows), rows)
	}
	if row := rows["施工中"]; row.Stage != store.WorkloadBuild || row.BuildFrom != "2026-11-10" || row.BuildTo != "2027-02-05" || row.Offer != nil {
		t.Errorf("a site follows its schedule: %+v", row)
	}
	if row := rows["設計中"]; row.Stage != store.WorkloadDesign || row.DesignFrom != "2026-12-01" || row.DesignTo != "2026-12-31" || row.Offer == nil || row.Offer.Basis != store.OfferFromBudget || row.Offer.Total != 900000 {
		t.Errorf("a signed design runs to the agreed day: %+v %+v", row, row.Offer)
	}
	if row := rows["報價中"]; row.Stage != store.WorkloadLead || row.BuildFrom != "2027-03-01" || row.Offer == nil || row.Offer.Basis != store.OfferFromQuote || row.Offer.Total != draft.Total || row.Offer.Cost != 300000 ||
		len(row.Offer.Installments) != 2 || row.Offer.Installments[1] != (store.OfferedInstallment{Name: "完工", Amount: 250000}) {
		t.Errorf("an unsigned quote brings its total, cost and installments: %+v %+v", row, row.Offer)
	}
	if row := rows["王小姐"]; row.Kind != store.LeadIntake || row.FinishMonth != "2027-06" || row.Offer == nil || row.Offer.Total != 1500000 {
		t.Errorf("a new client who answered: %+v", row)
	}
}

func TestWorkloadLearnsFromFinishedCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 6, 1, 2, 0, 0, 0, time.UTC)
	cases := []int64{}
	for range 2 {
		caseID := tc.caseWithConfirmedQuote(1000000)
		tc.schedule(caseID, "木作", "2026-06-01", "2026-08-09")
		milestones := tc.planInstallments(caseID, store.MilestoneInput{Name: "簽約", Amount: 400000}, store.MilestoneInput{Name: "完工", Amount: 600000})
		tc.requestPayment(milestones[0].ID)
		cases = append(cases, caseID)
	}
	*tc.clock = time.Date(2026, 8, 10, 2, 0, 0, 0, time.UTC)
	tc.login()
	for i, caseID := range cases {
		tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-07-06", Payee: "阿明", Trade: "水電", Amount: int64(600000 + i*100000), Paid: true, PaidOn: "2026-07-06"})
		tc.acceptCase(caseID)
	}

	var load store.Workload
	tc.do(http.MethodGet, "/api/workload", nil, http.StatusOK, &load)
	habits := load.Habits
	if habits.CostPercent != 65 || habits.CostCases != 2 || habits.Weeks != 10 || habits.WeekCases != 2 {
		t.Errorf("cost and length = %+v", habits)
	}
	if habits.InstallmentCases != 2 || len(habits.Installments) != 2 || habits.Installments[0].SharePermille != 400 || habits.Installments[0].AtPermille == nil || *habits.Installments[0].AtPermille != 0 || habits.Installments[1].AtPermille != nil {
		t.Errorf("installments = %+v", habits.Installments)
	}
	if habits.PaidCases != 2 || habits.CrewPaid[4] != 0 || habits.CrewPaid[5] != 1000 {
		t.Errorf("crews paid = %v of %d cases", habits.CrewPaid, habits.PaidCases)
	}
}
