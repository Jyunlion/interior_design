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
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 300000, 400000, 300000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), markPaidRequest{PaidAmount: 300000, PaidOn: "2026-11-28"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), nil, http.StatusOK, nil)

	other := tc.caseWithConfirmedQuote(200000)
	otherMs := tc.setMilestones(other, 200000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", otherMs[0].ID), markPaidRequest{PaidAmount: 150000, PaidOn: "2026-12-15"}, http.StatusOK, nil)

	archived := tc.caseWithConfirmedQuote(500000)
	archivedMs := tc.setMilestones(archived, 500000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", archivedMs[0].ID), nil, http.StatusOK, nil)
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
	if overview.Outstanding != 400000 || overview.Overdue != 400000 {
		t.Errorf("outstanding/overdue = %d/%d, want 400000/400000", overview.Outstanding, overview.Overdue)
	}
	if overview.Unbilled != 300000+50000 {
		t.Errorf("unbilled = %d, want 350000", overview.Unbilled)
	}
	if len(overview.Receivables) != 1 || overview.Receivables[0].MilestoneID != ms[1].ID || overview.Receivables[0].Status != domain.PaymentOverdue {
		t.Fatalf("receivables = %+v, want only the overdue second milestone", overview.Receivables)
	}
	if overview.Receivables[0].DaysOutstanding != 19 {
		t.Errorf("days outstanding = %d, want 19", overview.Receivables[0].DaysOutstanding)
	}
	if len(overview.Collections) != 1 || overview.Collections[0].MilestoneID != otherMs[0].ID {
		t.Errorf("collections = %+v, want the December payment only", overview.Collections)
	}
}

func TestReceivablesRequiresLogin(t *testing.T) {
	tc := newTestClient(t)
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusUnauthorized, nil)
}
