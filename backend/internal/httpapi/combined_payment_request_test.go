package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseWithTwoReadyInstallments(clientName string) (int64, []store.PaymentMilestone) {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "clientName": clientName}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "全室配線", "式", 1000, 1000000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	ms := tc.setMilestones(c.ID, 300000, 300000, 400000)
	tc.setTrigger(ms[1].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.acceptCase(c.ID)
	return c.ID, ms
}

func TestEachReadyInstallmentOfACaseRequestsOnItsOwn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, ms := tc.caseWithTwoReadyInstallments("王小姐")

	ready := tc.receivables().BillingReady
	if len(ready) != 2 {
		t.Fatalf("billing ready = %+v, want two installments", ready)
	}
	for _, entry := range ready {
		if entry.CaseID != caseID || entry.ClientName != "王小姐" || entry.CaseName != "王宅" {
			t.Fatalf("billing ready entry = %+v, want case and client names", entry)
		}
	}

	first := tc.requestPayment(ms[0].ID)
	second := tc.requestPayment(ms[1].ID)
	if first.ShareToken == "" || second.ShareToken == "" || first.ShareToken == second.ShareToken {
		t.Fatalf("share tokens = %q and %q, want one link per installment", first.ShareToken, second.ShareToken)
	}
	if first.Status != domain.PaymentRequested || second.Status != domain.PaymentRequested || first.Amount+second.Amount != 600000 {
		t.Fatalf("requested installments = %+v / %+v", first, second)
	}
	overview := tc.receivables()
	if len(overview.BillingReady) != 0 || len(overview.Receivables) != 2 {
		t.Fatalf("after requesting both: ready %+v, receivables %+v", overview.BillingReady, overview.Receivables)
	}
}

func TestReceivablesQueryCountDoesNotGrowWithReadyInstallments(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	tc.caseWithTwoReadyInstallments("王小姐")
	queries := func() int64 {
		before := counter.count.Load()
		tc.receivables()
		return counter.count.Load() - before
	}
	few := queries()
	tc.caseWithTwoReadyInstallments("陳先生")
	tc.caseWithTwoReadyInstallments("")
	if ready := tc.receivables().BillingReady; len(ready) != 6 {
		t.Fatalf("billing ready = %d, want 6", len(ready))
	}
	if many := queries(); many != few {
		t.Fatalf("GET /api/receivables ran %d queries with two ready installments and %d with six", few, many)
	}
}
