package httpapi

import (
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func cashFlowReceivable(t *testing.T, flow store.CashFlow, label string) store.CashFlowItem {
	t.Helper()
	for _, week := range flow.Weeks {
		for _, item := range week.Items {
			if item.Kind == store.CashFlowReceivable && item.Label == label {
				return item
			}
		}
	}
	t.Fatalf("receivable %s not in cash flow", label)
	return store.CashFlowItem{}
}

func TestOverdueRuleIsTheSameTaipeiDateEverywhere(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(50000)
	milestone := tc.setMilestones(caseID, 50000)[0]
	tc.requestPayment(milestone.ID)

	cases := []struct {
		name    string
		now     time.Time
		overdue bool
		days    int
	}{
		{"due day after more than seven times 24 hours", time.Date(2026, 12, 8, 15, 59, 0, 0, time.UTC), false, 0},
		{"first minute of the next Taipei day", time.Date(2026, 12, 8, 16, 0, 0, 0, time.UTC), true, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			*tc.clock = c.now
			tc.login()
			wantStatus, wantTotal, wantCount := domain.PaymentRequested, int64(0), 0
			if c.overdue {
				wantStatus, wantTotal, wantCount = domain.PaymentOverdue, 50000, 1
			}
			overview := tc.receivables()
			listed := receivableOf(t, overview, milestone.ID)
			if listed.Status != wantStatus || listed.DaysOverdue != c.days || overview.Overdue != wantTotal {
				t.Fatalf("receivable status=%s days=%d overdue total=%d", listed.Status, listed.DaysOverdue, overview.Overdue)
			}
			if tab := tc.milestones(caseID)[0]; tab.Status != wantStatus {
				t.Fatalf("payments tab status = %s", tab.Status)
			}
			summary := tc.caseSummary(caseID)
			if summary.OverduePaymentsCount != wantCount || summary.PaymentOverdueCount != wantCount || summary.PaymentOverdueDays != c.days {
				t.Fatalf("summary overdue count/flag count/days = %d/%d/%d", summary.OverduePaymentsCount, summary.PaymentOverdueCount, summary.PaymentOverdueDays)
			}
			if item := cashFlowReceivable(t, tc.cashFlow("", 200), milestone.Label); item.Overdue != c.overdue {
				t.Fatalf("cash flow overdue = %v", item.Overdue)
			}
		})
	}
}
