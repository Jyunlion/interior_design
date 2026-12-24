package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) wantAgreedEnd(caseID int64, want *domain.AgreedDesignEnd) {
	tc.t.Helper()
	got := tc.designSchedule(caseID).AgreedEnd
	if (got == nil) != (want == nil) || got != nil && *got != *want {
		tc.t.Fatalf("agreed end = %+v, want %+v", got, want)
	}
}

func withTerms(terms string) agreementEdit {
	return func(input *store.DesignAgreementInput) { input.Terms = terms }
}

func expectedDays(days int64) agreementEdit {
	return func(input *store.DesignAgreementInput) { input.ExpectedDays = days }
}

func (tc *testClient) payFirstDesignFee(caseID int64, paidOn string) {
	tc.t.Helper()
	fee := tc.designFees(caseID)[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fee.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", fee.ID), store.PaymentInput{PaidAmount: fee.Amount, PaidOn: paidOn}, http.StatusOK, nil)
}

var signableTerms = strings.ReplaceAll(domain.DefaultDesignTerms, domain.DesignTermsBlank, "依比例計費")

func TestAgreedDesignEndCountsFromTheSignature(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	tc.wantAgreedEnd(caseID, nil)
	sent := tc.sentAgreement(caseID, agreementInput())
	tc.wantAgreedEnd(caseID, nil)
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	signed := &domain.AgreedDesignEnd{Days: 30, StartOn: "2026-12-01", EndOn: "2026-12-31", Basis: domain.DesignDaysFromSigning}
	tc.wantAgreedEnd(caseID, signed)
	*tc.clock = tc.clock.Add(4 * 24 * time.Hour)
	tc.payFirstDesignFee(caseID, "2026-12-05")
	tc.wantAgreedEnd(caseID, signed)

	noDays := tc.sentAgreement(caseID, agreementInput(expectedDays(0)))
	tc.wantAgreedEnd(caseID, signed)
	tc.signAgreement(noDays.ShareToken, http.StatusOK)
	tc.wantAgreedEnd(caseID, nil)
}

func TestAgreedDesignEndFollowsTheTermsOnceTheFirstFeeIsPaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	sent := tc.sentAgreement(caseID, agreementInput(withTerms(signableTerms)))
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	tc.wantAgreedEnd(caseID, &domain.AgreedDesignEnd{Days: 30, StartOn: "2026-12-01", EndOn: "2026-12-31", Basis: domain.DesignDaysAwaitingFirstFee, WaitingExcluded: true})
	*tc.clock = tc.clock.Add(4 * 24 * time.Hour)
	tc.payFirstDesignFee(caseID, "2026-12-05")
	paid := domain.AgreedDesignEnd{Days: 30, StartOn: "2026-12-05", EndOn: "2027-01-04", Basis: domain.DesignDaysFromFirstFee, WaitingExcluded: true}
	tc.wantAgreedEnd(caseID, &paid)

	*tc.clock = tc.clock.Add(5 * 24 * time.Hour)
	longer := tc.sentAgreement(caseID, agreementInput(withTerms(signableTerms), expectedDays(45)))
	tc.signAgreement(longer.ShareToken, http.StatusOK)
	paid.Days, paid.EndOn = 45, "2027-01-19"
	tc.wantAgreedEnd(caseID, &paid)

	tc.startDesignSteps(caseID, "2026-12-15")
	progress := tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), http.StatusOK)
	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress, nil, http.StatusOK, &raw)
	if !strings.Contains(string(raw), "designSteps") || strings.Contains(string(raw), "agreedEnd") {
		t.Fatalf("client progress view: %s", raw)
	}
}

func (tc *testClient) startedDesignDates(caseID int64, startOn string) []string {
	tc.t.Helper()
	var schedule store.DesignSchedule
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps/defaults", caseID), store.DesignStepsStartInput{StartOn: startOn}, http.StatusCreated, &schedule)
	dates := []string{}
	for _, step := range schedule.Steps {
		dates = append(dates, step.DueOn)
	}
	return dates
}

func TestDefaultDesignStepsTakeTheDaysOfTheAgreement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	drawingsOn := func(name, startOn string, prepare func(caseID int64)) (string, int) {
		t.Helper()
		var c store.Case
		tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name, "offWeekdays": []int{}, "workOnHolidays": true}, http.StatusCreated, &c)
		caseID := c.ID
		prepare(caseID)
		promised := tc.designSchedule(caseID).PromisedDays
		return tc.startedDesignDates(caseID, startOn)[4], promised
	}
	send := func(days int64) func(int64) {
		return func(caseID int64) { tc.sentAgreement(caseID, agreementInput(expectedDays(days))) }
	}
	sign := func(days int64) func(int64) {
		return func(caseID int64) {
			tc.signAgreement(tc.sentAgreement(caseID, agreementInput(expectedDays(days))).ShareToken, http.StatusOK)
		}
	}
	cases := []struct {
		name, startOn string
		prepare       func(int64)
		drawings      string
		promised      int
	}{
		{"沒有委託單", "2026-12-05", func(int64) {}, "2026-12-27", 0},
		{"委託單草稿", "2026-12-05", func(caseID int64) { tc.startAgreement(caseID) }, "2026-12-27", 0},
		{"等業主簽", "2026-12-05", send(45), "2027-01-19", 45},
		{"已簽", "2026-12-05", sign(45), "2027-01-15", 45},
		{"沒寫天數", "2026-12-05", sign(0), "2026-12-27", 0},
		{"預計完成日過了", "2027-02-01", sign(45), "2027-03-18", 45},
	}
	for _, tt := range cases {
		if drawings, promised := drawingsOn(tt.name, tt.startOn, tt.prepare); drawings != tt.drawings || promised != tt.promised {
			t.Errorf("%s: drawings on %s with %d days, want %s with %d", tt.name, drawings, promised, tt.drawings, tt.promised)
		}
	}
}
