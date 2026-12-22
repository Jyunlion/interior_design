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
