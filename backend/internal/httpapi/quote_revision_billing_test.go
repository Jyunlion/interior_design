package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) sentRevision(caseID, total int64) store.Quote {
	tc.t.Helper()
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, total))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	return quote
}

func (tc *testClient) requestMilestone(milestone store.PaymentMilestone) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestone.ID), nil, http.StatusOK, nil)
}

func installmentAmounts(view shareView) []int64 {
	amounts := make([]int64, len(view.Installments.Lines))
	for i, line := range view.Installments.Lines {
		amounts[i] = line.Amount
	}
	return amounts
}

func TestConfirmedRevisionMovesDifferenceIntoUnbilledPeriods(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name     string
		approved int64
		requests int
		revised  int64
		want     string
	}{
		{"raise after first request", 0, 1, 273000, "[63000 120000 90000]"},
		{"cut after first request", 0, 1, 140000, "[63000 44000 33000]"},
		{"cut below billed amount", 0, 2, 100000, "[63000 84000 0]"},
		{"raise after every request", 0, 3, 273000, "[63000 84000 63000 63000]"},
		{"nothing requested yet", 0, 0, 420000, "[126000 168000 126000]"},
		{"approved change order stays on top", 21000, 1, 252000, "[63000 131250 78750]"},
	}
	for _, scenario := range cases {
		t.Run(scenario.name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			caseID := tc.caseWithConfirmedQuote(210000)
			for _, milestone := range tc.setMilestones(caseID, 63000, 84000, 63000)[:scenario.requests] {
				tc.requestMilestone(milestone)
			}
			if scenario.approved > 0 {
				tc.approvedChangeOrder(caseID, "吊櫃", 1000, scenario.approved)
			}
			before := fmt.Sprint(amountsOf(tc.milestones(caseID)))
			quote := tc.sentRevision(caseID, scenario.revised)

			var view shareView
			client := tc.anonymous()
			client.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &view)
			if got := fmt.Sprint(installmentAmounts(view)); got != scenario.want {
				t.Fatalf("installments shown before signing = %s, want %s", got, scenario.want)
			}
			if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != before {
				t.Fatalf("milestones changed before signing: %s, want %s", got, before)
			}
			client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
			if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != scenario.want {
				t.Fatalf("milestones after signing = %s, want %s", got, scenario.want)
			}
		})
	}
}

func TestConfirmedRevisionKeepsPlanThatNeverMatchedContract(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(210000)
	tc.requestMilestone(tc.setMilestones(caseID, 63000, 84000)[0])
	quote := tc.sentRevision(caseID, 273000)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != "[63000 84000]" {
		t.Fatalf("a hand-made plan must stay, got %s", got)
	}
}
