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

func (tc *testClient) namedMilestones(caseID int64, names ...string) []store.PaymentMilestone {
	tc.t.Helper()
	inputs := make([]store.MilestoneInput, len(names))
	for i, name := range names {
		inputs[i] = store.MilestoneInput{Name: name, Amount: 1000000 / int64(len(names))}
	}
	tc.replaceMilestones(caseID, inputs, http.StatusOK)
	return tc.milestones(caseID)
}

func (tc *testClient) readyNames(caseID int64) []string {
	tc.t.Helper()
	names := []string{}
	for _, milestone := range tc.milestones(caseID) {
		if milestone.Trigger != nil && milestone.Trigger.Ready {
			names = append(names, milestone.Name)
		}
	}
	return names
}

func TestAcceptanceMakesTheClosingInstallmentsBillableWithoutASetting(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	tc := env.testClient
	tc.login()
	caseID := tc.costedCase("2026-12-07", "2027-01-31")
	ms := tc.namedMilestones(caseID, "簽約", "木作完成", "完工", "驗收點交", "保固金")
	tc.requestPayment(ms[0].ID)
	tc.setRetention(ms[4].ID, 12, http.StatusOK)

	before := tc.milestones(caseID)
	if trigger := before[3].Trigger; trigger == nil || trigger.Kind != domain.BillingTriggerAccepted || !trigger.Implied || trigger.Ready {
		t.Fatalf("驗收點交 before acceptance = %+v", trigger)
	}
	if trigger := before[1].Trigger; trigger == nil || trigger.Kind != domain.BillingTriggerTradeDone || trigger.Trade != "木作" || !trigger.Implied || trigger.Ready {
		t.Fatalf("木作完成 = %+v", trigger)
	}
	if before[2].Trigger != nil || before[4].Trigger != nil {
		t.Fatalf("only the acceptance installment waits for acceptance: %+v / %+v", before[2].Trigger, before[4].Trigger)
	}
	if estimate := tc.paymentsResponse(caseID).Outlook.Estimates[ms[3].ID]; estimate != "2027-01-31" {
		t.Fatalf("驗收點交 is expected on %q, want the finish day", estimate)
	}
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("billing ready before acceptance = %d", summary.BillingReady)
	}

	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.acceptCase(caseID)
	if names := tc.readyNames(caseID); !slices.Equal(names, []string{"完工", "驗收點交"}) {
		t.Fatalf("ready after acceptance = %v", names)
	}
	overview := tc.receivables()
	if len(overview.BillingReady) != 2 || overview.BillingReady[1].MilestoneID != ms[3].ID || overview.BillingReady[1].MetOn != "2026-12-20" || len(overview.RetentionDue) != 0 {
		t.Fatalf("money page = %+v, retention %+v", overview.BillingReady, overview.RetentionDue)
	}
	if summary := tc.caseSummary(caseID); summary.BillingReady != 2 || summary.RetentionDue != 0 {
		t.Fatalf("summary after acceptance = %+v", summary)
	}
	for _, milestone := range tc.milestones(caseID)[1:] {
		if milestone.Status != domain.PaymentPending || milestone.ShareToken != "" {
			t.Fatalf("acceptance must not bill by itself: %+v", milestone)
		}
	}

	tc.requestPayment(ms[3].ID)
	if names := tc.readyNames(caseID); !slices.Equal(names, []string{"完工"}) {
		t.Fatalf("ready after billing 驗收點交 = %v", names)
	}

	if _, err := env.db.Exec(`UPDATE cases SET accepted_at = NULL WHERE id = $1`, caseID); err != nil {
		t.Fatal(err)
	}
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 || len(tc.readyNames(caseID)) != 0 {
		t.Fatalf("a cancelled acceptance still asks to bill: %+v", summary)
	}
}

func TestWhatTheDesignerSetBeatsTheInstallmentName(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.namedMilestones(caseID, "完工驗收", "尾款")
	if trigger := tc.milestones(caseID)[0].Trigger; trigger == nil || trigger.Kind != domain.BillingTriggerAccepted {
		t.Fatalf("a first installment named after acceptance = %+v", trigger)
	}
	tc.scheduleTrade(caseID, "清潔", "2027-01-10")
	if set := tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeStart, "清潔", http.StatusOK); set.Trigger.Implied {
		t.Fatalf("set by the designer = %+v", set.Trigger)
	}
	tc.acceptCase(caseID)
	if names := tc.readyNames(caseID); !slices.Equal(names, []string{"尾款"}) {
		t.Fatalf("ready after acceptance = %v", names)
	}
	if cleared := tc.setTrigger(ms[0].ID, domain.BillingTriggerNone, "", http.StatusOK); cleared.Trigger == nil || !cleared.Trigger.Implied || !cleared.Trigger.Ready {
		t.Fatalf("cleared trigger = %+v", cleared.Trigger)
	}
}

func TestAnInstallmentNamedAfterATradeWaitsForThatTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.namedMilestones(caseID, "泥作進場", "木作完工", "木作進場前")
	listed := tc.milestones(caseID)
	if first := listed[0].Trigger; first == nil || first.Kind != domain.BillingTriggerTradeStart || first.Trade != "泥作" || !first.Implied || first.Ready {
		t.Fatalf("泥作進場 before the trade is scheduled = %+v", first)
	}
	if listed[2].Trigger != nil {
		t.Fatalf("a name with other words = %+v", listed[2].Trigger)
	}

	tc.scheduleTrade(caseID, "泥作工程", "2026-12-12")
	if first := tc.milestones(caseID)[0].Trigger; first.Ready || first.ExpectedOn != "2026-12-12" {
		t.Fatalf("泥作進場 two days ahead = %+v", first)
	}
	*tc.clock = time.Date(2026, 12, 12, 2, 0, 0, 0, time.UTC)
	if names := tc.readyNames(caseID); !slices.Equal(names, []string{"泥作進場"}) {
		t.Fatalf("ready on the day = %v", names)
	}

	if set := tc.setTrigger(ms[0].ID, domain.BillingTriggerAccepted, "", http.StatusOK); set.Trigger.Kind != domain.BillingTriggerAccepted || set.Trigger.Implied {
		t.Fatalf("changed by the designer = %+v", set.Trigger)
	}
	if cleared := tc.setTrigger(ms[0].ID, domain.BillingTriggerNone, "", http.StatusOK); cleared.Trigger.Kind != domain.BillingTriggerTradeStart || !cleared.Trigger.Ready {
		t.Fatalf("cleared = %+v", cleared.Trigger)
	}
}

func TestImpliedAcceptanceIsNotAChangeBetweenQuoteVersions(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	tc := env.testClient
	tc.login()
	caseID, first := tc.sentQuote("舊報價")
	tc.planInstallments(caseID, store.MilestoneInput{Name: "簽約", Amount: 20000}, store.MilestoneInput{Name: "完工驗收", Amount: 30000})
	second := tc.nextVersion(first.ID)
	result, err := env.db.Exec(`UPDATE quotes SET shown_installments = REPLACE(shown_installments, '"after":"accepted"', '"after":""') WHERE id = $1 AND shown_installments LIKE '%"after":"accepted"%'`, first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if touched, _ := result.RowsAffected(); touched != 1 {
		t.Fatalf("version 1 kept %d plans that wait for acceptance", touched)
	}
	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	if changes := installmentChangesOf(second); changes != nil {
		t.Fatalf("installments = %+v", changes)
	}
	lines := tc.anonymous().shareView(second.ShareToken).Installments.Lines
	if lines[1].Expected == nil || lines[1].Expected.After != domain.BillingTriggerAccepted {
		t.Fatalf("the client sees %+v", lines[1].Expected)
	}
}

func TestReportedTransferLeadsToItsInstallment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, ms := tc.requestedMilestoneFor("陳先生", 30000, 20000)
	second := tc.requestPayment(ms[1].ID)
	reportedAt := time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	*tc.clock = reportedAt
	tc.anonymous().do(http.MethodPost, "/api/share/"+second.ShareToken+"/transfer", transferInput(20000, "2026-12-10", "12345"), http.StatusCreated, nil)
	summary := tc.caseSummary(caseID)
	if summary.FirstReportedMilestoneID != second.ID || summary.WaitingSince["transferReports"] != reportedAt.Format(time.RFC3339) {
		t.Fatalf("reported in %d since %v, want %d", summary.FirstReportedMilestoneID, summary.WaitingSince, second.ID)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if shared := view.Progress.Summary; shared.FirstReportedMilestoneID != 0 || shared.WaitingSince != nil {
		t.Fatalf("client sees %+v", shared)
	}

	report := tc.milestones(caseID)[1].TransferReports[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID), store.PaymentInput{PaidAmount: 20000, PaidOn: "2026-12-10", Method: store.PaymentMethodTransfer}, http.StatusOK, nil)
	if summary := tc.caseSummary(caseID); summary.FirstReportedMilestoneID != 0 || summary.WaitingSince["transferReports"] != "" {
		t.Fatalf("recorded transfer still waits: %+v", summary.WaitingSince)
	}
}
