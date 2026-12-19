package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func installmentSummary(plan *shareInstallments) string {
	if plan == nil {
		return "<nil>"
	}
	current := -1
	if plan.Current != nil {
		current = *plan.Current
	}
	lines := make([]string, len(plan.Lines))
	for i, line := range plan.Lines {
		expected := ""
		if line.Expected != nil {
			expected = string(line.Expected.After) + line.Expected.Trade
		}
		lines[i] = fmt.Sprintf("%s|%d|%s|paid=%d|ret=%t|exp=%s|token=%t", line.Name, line.Amount, line.Status, line.PaidAmount, line.Retention, expected, line.Token != "")
	}
	return fmt.Sprintf("planned=%t current=%d paid=%d this=%d after=%d\n%s", plan.Planned, current, plan.Paid, plan.ThisTime, plan.After, strings.Join(lines, "\n"))
}

func (tc *testClient) shareInstallmentsOf(token string) (*shareInstallments, string) {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	body := tc.anonymous().rawGet("/api/share/" + token)
	return view.Installments, body
}

func TestQuoteLinkShowsInstallmentSchedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("分期報價")
	draft := tc.draftQuoteVersion(caseID, map[string]any{"trade": "木作", "name": "系統櫃", "unit": "式", "quantityMilli": 1000, "unitPrice": 500000, "unitCost": 314159})
	ms := tc.setMilestones(caseID, 150000, 300000, 50000)
	tc.scheduleTrade(caseID, "木作", "2027-01-10")
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeDone, "木作", http.StatusOK)
	tc.setRetention(ms[2].ID, 12, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", draft.ID), nil, http.StatusOK, &draft)

	plan, body := tc.shareInstallmentsOf(draft.ShareToken)
	want := strings.Join([]string{
		"planned=true current=-1 paid=0 this=0 after=0",
		"第 1 期|150000|pending|paid=0|ret=false|exp=quote_confirmed|token=false",
		"第 2 期|300000|pending|paid=0|ret=false|exp=trade_done木作|token=false",
		"第 3 期|50000|pending|paid=0|ret=true|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("planned schedule:\n%s\nwant:\n%s", got, want)
	}
	if strings.Contains(body, "314159") || strings.Contains(body, "unitCost") {
		t.Fatalf("quote link leaks cost: %s", body)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+draft.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.requestPayment(ms[1].ID)
	plan, _ = tc.shareInstallmentsOf(draft.ShareToken)
	want = strings.Join([]string{
		"planned=false current=-1 paid=150000 this=0 after=350000",
		"第 1 期|150000|paid|paid=150000|ret=false|exp=|token=false",
		"第 2 期|300000|requested|paid=0|ret=false|exp=|token=false",
		"第 3 期|50000|pending|paid=0|ret=true|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("confirmed schedule:\n%s\nwant:\n%s", got, want)
	}

	plainCase := tc.newCase("沒有分期")
	plain := tc.draftQuoteVersion(plainCase, item("木作", "系統櫃", "式", 1000, 50000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", plain.ID), nil, http.StatusOK, &plain)
	if plan, _ := tc.shareInstallmentsOf(plain.ShareToken); plan != nil {
		t.Fatalf("schedule without milestones: %s", installmentSummary(plan))
	}
}

func TestPaymentLinkHighlightsThisInstallment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.discountedCase()
	ms := tc.setMilestones(caseID, 150000, 200000, 100000, 50000)
	tc.setRetention(ms[3].ID, 12, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	second := tc.requestPayment(ms[1].ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[1].ID), store.PaymentInput{PaidAmount: 50000, PaidOn: "2026-12-05"}, http.StatusOK, nil)

	plan, body := tc.shareInstallmentsOf(second.ShareToken)
	want := strings.Join([]string{
		"planned=false current=1 paid=200000 this=150000 after=150000",
		"第 1 期|150000|paid|paid=150000|ret=false|exp=|token=false",
		"第 2 期|200000|partial|paid=50000|ret=false|exp=|token=false",
		"第 3 期|100000|pending|paid=0|ret=false|exp=|token=false",
		"第 4 期|50000|pending|paid=0|ret=true|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("payment schedule:\n%s\nwant:\n%s", got, want)
	}
	if strings.Contains(body, "300000") || strings.Contains(body, "unitCost") {
		t.Fatalf("payment link leaks cost: %s", body)
	}

	var fee, other store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費一期", "amount": 30000}, http.StatusCreated, &fee)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費二期", "amount": 20000}, http.StatusCreated, &other)
	fee = tc.requestPayment(fee.ID)
	plan, _ = tc.shareInstallmentsOf(fee.ShareToken)
	want = strings.Join([]string{
		"planned=false current=0 paid=0 this=30000 after=20000",
		"設計費一期|30000|requested|paid=0|ret=false|exp=|token=false",
		"設計費二期|20000|pending|paid=0|ret=false|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("design fee schedule:\n%s\nwant:\n%s", got, want)
	}
}
