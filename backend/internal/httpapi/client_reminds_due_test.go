package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) atTaipeiDay(start time.Time, days int) {
	tc.t.Helper()
	*tc.clock = start.AddDate(0, 0, days)
	tc.login()
}

func (tc *testClient) remindsDue(caseID int64) int {
	tc.t.Helper()
	listed := tc.listedCases()[caseID].ClientRemindsDue
	var single store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &single)
	if single.Summary.ClientRemindsDue != listed {
		tc.t.Fatalf("case %d: list says %d reminders due, case page says %d", caseID, listed, single.Summary.ClientRemindsDue)
	}
	return listed
}

func TestCaseSummaryTellsExpiredDocumentsFromReminders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.sentQuote("林宅")
	expired := func() [2]int {
		summary := tc.listedCases()[caseID]
		return [2]int{summary.ClientRemindsDue, summary.ClientRemindsExpired}
	}
	until, err := time.Parse(time.DateOnly, quote.ValidUntil)
	if err != nil {
		t.Fatal(err)
	}
	*tc.clock = until
	tc.login()
	if got := expired(); got != [2]int{1, 0} {
		t.Fatalf("last valid day: %v", got)
	}
	*tc.clock = until.AddDate(0, 0, 1)
	tc.login()
	if got := expired(); got != [2]int{1, 1} {
		t.Fatalf("after it expired: %v", got)
	}
}

func TestCaseSummaryCountsClientRemindersDue(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	start := time.Date(2026, 12, 1, 1, 0, 0, 0, time.UTC)
	tc.atTaipeiDay(start, 0)

	waiting := tc.newCase("等業主")
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", waiting), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "配線", "式", 1000, 80000)}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.sentChangeOrder(waiting, "追加插座", 1)
	tc.sentChangeOrder(waiting, "不限期限", 0)
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", waiting), map[string]any{"heldOn": "2026-11-30", "title": "廚房討論", "body": "改 L 型"}, http.StatusCreated, &note)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", waiting), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", waiting), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", waiting), nil, http.StatusOK, nil)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", waiting), store.MilestoneInput{Name: "設計費", Amount: 60000}, http.StatusCreated, &fee)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fee.ID), nil, http.StatusOK, nil)

	settling, settlement := tc.pendingSettlementCase()
	quiet := tc.newCase("沒有等業主")

	if due := tc.remindsDue(waiting); due != 0 {
		t.Fatalf("nothing has waited 3 days yet, got %d", due)
	}

	tc.atTaipeiDay(start, 2)
	if due := tc.remindsDue(waiting); due != 1 {
		t.Fatalf("day 2: only the change order past its reply date is due, got %d", due)
	}

	tc.atTaipeiDay(start, 3)
	if due := tc.remindsDue(waiting); due != 4 {
		t.Fatalf("day 3: change order, meeting, selections and acceptance are due, got %d", due)
	}
	if due := tc.remindsDue(settling); due != 1 {
		t.Fatalf("day 3: the settlement is due, got %d", due)
	}
	if due := tc.remindsDue(quiet); due != 0 {
		t.Fatalf("a case with nothing waiting has no reminders due, got %d", due)
	}

	tc.remindMeeting(note.ID, http.StatusOK)
	tc.remindSelections(waiting, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/settlements/%d/reminded", settlement.ID), nil, http.StatusOK, nil)
	if due := tc.remindsDue(waiting); due != 2 {
		t.Fatalf("reminded today drops off the count, got %d", due)
	}
	if due := tc.remindsDue(settling); due != 0 {
		t.Fatalf("reminded settlement drops off the count, got %d", due)
	}

	tc.atTaipeiDay(start, 5)
	if due := tc.remindsDue(waiting); due != 2 {
		t.Fatalf("day 5: reminded 2 days ago still counts as recent, got %d", due)
	}

	tc.atTaipeiDay(start, 6)
	if due := tc.remindsDue(waiting); due != 4 {
		t.Fatalf("day 6: reminded 3 days ago is due again, got %d", due)
	}

	tc.atTaipeiDay(start, 27)
	if due := tc.remindsDue(waiting); due != 5 {
		t.Fatalf("day 27: a quote expiring within 3 days is due too, got %d", due)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/reminded", quote.ID), nil, http.StatusOK, nil)
	if due := tc.remindsDue(waiting); due != 4 {
		t.Fatalf("reminded quote drops off the count, got %d", due)
	}
}
