package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func billingSummary(billing []store.StopNoticeBilling) []string {
	summary := make([]string, len(billing))
	for i, b := range billing {
		summary[i] = fmt.Sprintf("%d:%d:%v:%s", b.Ordinal, b.Amount, b.ReadyNow, b.ReadyOn)
	}
	return summary
}

func (tc *testClient) preBreakBillingCase() (int64, []store.PaymentMilestone) {
	tc.t.Helper()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 300000, 300000, 300000, 100000)
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2027-01-10", EndsOn: "2027-01-20"})
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeStart, "木作", http.StatusOK)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerTradeDone, "木作", http.StatusOK)
	tc.setTrigger(ms[3].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	return caseID, ms
}

func TestStopNoticeListsInstallmentsBillableBeforeTheBreak(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	applied, ms := tc.preBreakBillingCase()
	other := tc.caseWithConfirmedQuote(500000)
	tc.setMilestones(other, 500000)

	lunar := tc.stopNotice(store.StopNoticeInput{Title: "春節停工公告", StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{applied}})
	want := []string{"1:300000:true:2026-12-01", "2:300000:false:2027-01-11", "3:300000:false:2027-01-20"}
	if got := billingSummary(lunar.Billing); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("pre-break billing = %v, want %v", got, want)
	}
	if lunar.Billing[1].TriggerKind != domain.BillingTriggerTradeStart || lunar.Billing[1].Trade != "木作" || lunar.Billing[0].MilestoneID != ms[0].ID {
		t.Fatalf("billing details = %+v", lunar.Billing)
	}

	early := tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-01-15", EndsOn: "2027-01-18", CaseIDs: []int64{applied, other}})
	if got := billingSummary(early.Billing); len(got) != 3 || got[1] != "2:300000:false:2027-01-11" || early.Billing[2].CaseID != other {
		t.Fatalf("early notice billing = %v / %+v", got, early.Billing)
	}
	current := tc.stopNotice(store.StopNoticeInput{StartsOn: "2026-11-30", EndsOn: "2026-12-02", CaseIDs: []int64{applied}})
	if current.Billing == nil || len(current.Billing) != 0 {
		t.Fatalf("a notice already in force lists no pre-break billing: %+v", current.Billing)
	}

	tc.requestPayment(ms[0].ID)
	var listed []store.StopNotice
	tc.do(http.MethodGet, "/api/stop-notices", nil, http.StatusOK, &listed)
	for _, notice := range listed {
		if notice.ID == lunar.ID {
			if got := billingSummary(notice.Billing); len(got) != 2 || got[0] != "2:300000:false:2027-01-11" {
				t.Fatalf("requested installment should leave the list: %v", got)
			}
		}
	}
}

func TestStopNoticeListQueryCountStaysFlat(t *testing.T) {
	t.Parallel()
	const budget = 6
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	first, _ := tc.preBreakBillingCase()
	tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{first}})
	listQueries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/stop-notices", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	one := listQueries()
	second, _ := tc.preBreakBillingCase()
	tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-01-15", EndsOn: "2027-01-18", CaseIDs: []int64{first, second}})
	tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-03-01", EndsOn: "2027-03-02", CaseIDs: []int64{second}})
	many := listQueries()
	if many > budget || many != one {
		t.Fatalf("GET /api/stop-notices ran %d queries with one notice and %d with three, budget %d", one, many, budget)
	}
}
