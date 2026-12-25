package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (f *scopeFixture) acceptanceLink() store.AcceptanceLink {
	f.tc.t.Helper()
	var link store.AcceptanceLink
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", f.caseID), nil, http.StatusOK, &link)
	return link
}

func (f *scopeFixture) sent(token string) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPost, "/api/share-links/"+token+"/sent", nil, http.StatusNoContent, nil)
}

func (f *scopeFixture) sign(token string, wantStatus int) {
	f.tc.t.Helper()
	signature, _ := signaturePNG(f.tc.t)
	f.client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "林美華", "signature": signature}, wantStatus, nil)
}

func (f *scopeFixture) clientAcceptance(token string) shareAcceptance {
	f.tc.t.Helper()
	var view shareView
	f.client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return *view.Acceptance
}

func (f *scopeFixture) waitsForSignature() bool {
	f.tc.t.Helper()
	var view shareView
	f.client.do(http.MethodGet, f.progress, nil, http.StatusOK, &view)
	client := slices.ContainsFunc(view.Progress.Todos, func(todo clientTodo) bool { return todo.Kind == todoAcceptance })
	var todos []designerClientTodo
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", f.caseID), nil, http.StatusOK, &todos)
	designer := slices.ContainsFunc(todos, func(todo designerClientTodo) bool { return todo.Kind == todoAcceptance })
	if home := f.tc.listedCases()[f.caseID].ClientTodos > 0; client != designer || home != designer {
		f.tc.t.Fatalf("the acceptance waits for the client: progress page %v, case page %v, home %v", client, designer, home)
	}
	return designer
}

func (f *scopeFixture) record() acceptanceRecord {
	f.tc.t.Helper()
	var record acceptanceRecord
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/acceptance", f.caseID), nil, http.StatusOK, &record)
	return record
}

func (f *scopeFixture) cancel(reason string, wantStatus int) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance/cancel", f.caseID), store.CancelAcceptanceInput{Reason: reason}, wantStatus, nil)
}

func TestClientCannotSignWhileCrewsAreStillWorking(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作", "油漆")
	carpenter := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-21", EndsOn: "2026-12-22"})
	painter := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿德", StartsOn: "2026-12-23", EndsOn: "2026-12-24"})
	f.report(carpenter)
	link := f.acceptanceLink()
	if left := link.WorkLeft; left == nil || link.CanClose || len(left.Visits) != 2 || !left.Visits[0].Reported || left.Visits[1].CrewName != "阿德" || !left.Visits[1].Coming || left.NotStarted {
		t.Fatalf("what the designer is told before sending: %+v", link)
	}
	f.sent(link.Token)
	if view := f.clientAcceptance(link.Token); view.Unfinished != stageWorking {
		t.Fatalf("the client sees %q, want progress only", view.Unfinished)
	}
	f.sign(link.Token, http.StatusConflict)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-reminded", f.caseID), nil, http.StatusConflict, nil)
	if f.waitsForSignature() {
		t.Fatal("nothing waits for the client before the work is done")
	}
	f.confirm(carpenter, true)
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 4)
	f.report(painter)
	f.sign(link.Token, http.StatusConflict)
	f.confirm(painter, true)
	if !f.waitsForSignature() {
		t.Fatal("the sent link now waits for the signature")
	}
	var todos []designerClientTodo
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", f.caseID), nil, http.StatusOK, &todos)
	if todos[0].WaitingDays != 0 {
		t.Fatalf("waiting counts from the day the work was done, got %d days", todos[0].WaitingDays)
	}
	if view := f.clientAcceptance(link.Token); view.Unfinished != "" {
		t.Fatalf("finished work still shows %q", view.Unfinished)
	}
	f.sign(link.Token, http.StatusOK)
}

func TestDesignerCanOpenTheSignatureWhenCrewsNeverReport(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作", "油漆")
	f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-18", EndsOn: "2026-12-19"})
	link := f.acceptanceLink()
	if link.WorkLeft == nil || !link.CanClose || !slices.Equal(link.WorkLeft.Trades, []string{"油漆"}) {
		t.Fatalf("one unreported crew and one trade without a visit: %+v", link)
	}
	f.sign(link.Token, http.StatusConflict)
	f.declareFinished(true, http.StatusOK)
	f.expect("declared", stageFinished)
	if again := f.acceptanceLink(); again.WorkLeft != nil || again.Token != link.Token {
		t.Fatalf("after the declaration: %+v", again)
	}
	f.sign(link.Token, http.StatusOK)
}

func TestAcceptanceWithoutCrewSchedule(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作")
	if link := f.acceptanceLink(); link.WorkLeft != nil {
		t.Fatalf("a designer who never schedules crews is not stopped: %+v", link.WorkLeft)
	}
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", f.caseID), map[string]any{"name": "林宅", "startOn": "2027-01-05"}, http.StatusOK, nil)
	link := f.acceptanceLink()
	if left := link.WorkLeft; left == nil || !left.NotStarted || left.StartsOn != "2027-01-05" || !link.CanClose {
		t.Fatalf("work that starts next month: %+v", link)
	}
	if view := f.clientAcceptance(link.Token); view.Unfinished != stageNotStarted {
		t.Fatalf("the client sees %q before the work starts", view.Unfinished)
	}
	f.sign(link.Token, http.StatusConflict)
	f.declareFinished(true, http.StatusOK)
	f.expect("declared without a schedule", stageFinished)
	f.sign(link.Token, http.StatusOK)
}

func TestCancelledAcceptanceKeepsARecordAndPutsTheCaseBack(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作")
	milestones := f.tc.setMilestones(f.caseID, 45000, 5000)
	f.tc.setRetention(milestones[1].ID, 12, http.StatusOK)
	f.cancel("還沒驗收", http.StatusConflict)
	before := f.detail()
	link := f.acceptanceLink()
	f.sent(link.Token)
	f.sign(link.Token, http.StatusOK)
	signedAt := *f.tc.clock
	if f.detail().Warranty == nil || f.tc.milestones(f.caseID)[1].RetentionDueOn == "" {
		t.Fatal("acceptance starts the warranty and the retention")
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", f.caseID), nil, http.StatusOK, nil)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/construction-finished", f.caseID), store.ConstructionFinishedInput{Finished: true}, http.StatusOK, nil)
	f.declareFinished(false, http.StatusOK)

	*f.tc.clock = f.tc.clock.Add(26 * time.Hour)
	f.client.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance/cancel", f.caseID), store.CancelAcceptanceInput{Reason: "x"}, http.StatusUnauthorized, nil)
	f.cancel("  ", http.StatusBadRequest)
	f.cancel("油漆還沒做", http.StatusOK)
	f.cancel("油漆還沒做", http.StatusConflict)

	after := f.detail()
	if after.AcceptedAt != nil || after.AcceptedBy != "" || after.AcceptanceSigned || after.Warranty != nil || after.CanReportRepair() || after.Summary.SignedDocumentsCount != before.Summary.SignedDocumentsCount {
		t.Fatalf("the case after cancelling: %+v", after.Case)
	}
	if due := f.tc.milestones(f.caseID)[1]; due.RetentionDueOn != "" || due.RetentionDue {
		t.Fatalf("the retention after cancelling: %+v", due)
	}
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/signatures/acceptance/%d", f.caseID), nil, http.StatusNotFound, nil)
	cancelled := f.record().Cancelled
	signature, _ := signaturePNG(t)
	if len(cancelled) != 1 || cancelled[0].AcceptedBy != "林美華" || !cancelled[0].AcceptedAt.Equal(signedAt) || cancelled[0].Signature != signature ||
		cancelled[0].Reason != "油漆還沒做" || !cancelled[0].CancelledAt.Equal(*f.tc.clock) {
		t.Fatalf("the kept record: %+v", cancelled)
	}
	closed := func(want string) {
		t.Helper()
		if status, body := f.client.shareGet("/api/share/" + link.Token); status != http.StatusNotFound || !strings.Contains(body, want) {
			t.Fatalf("the signed link after cancelling: %d %s", status, body)
		}
	}
	closed(cancelledAcceptanceMessage)
	if f.waitsForSignature() {
		t.Fatal("nothing waits for the client until the designer sends the link again")
	}
	f.sign(link.Token, http.StatusNotFound)
	again := f.acceptanceLink()
	f.sent(again.Token)
	closed(resentAcceptanceMessage)
	view := f.clientAcceptance(again.Token)
	if view.AcceptedAt != nil || view.CancelledAt == nil || view.Unfinished != "" {
		t.Fatalf("the client's page after cancelling: %+v", view)
	}
	if !f.waitsForSignature() {
		t.Fatal("the client has to sign again")
	}
	f.sign(again.Token, http.StatusOK)
	if signed := f.detail(); signed.AcceptedAt == nil || !signed.AcceptanceSigned || !signed.AcceptedAt.Equal(*f.tc.clock) {
		t.Fatalf("signed again: %+v", signed.Case)
	}
	if view := f.clientAcceptance(again.Token); view.CancelledAt != nil {
		t.Fatal("a signed page no longer mentions the cancelled signature")
	}
}

func TestWhatHappenedAfterTheAcceptanceIsUndoneFirst(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作")
	milestones := f.tc.setMilestones(f.caseID, 20000, 25000, 5000)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/trigger", milestones[1].ID), store.MilestoneTriggerInput{Kind: domain.BillingTriggerAccepted}, http.StatusOK, nil)
	f.tc.setRetention(milestones[2].ID, 12, http.StatusOK)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 1)
	link := f.acceptanceLink()
	f.sign(link.Token, http.StatusOK)
	if holds := f.record().Holds; len(holds) != 0 {
		t.Fatalf("a payment that never waited for the acceptance holds it: %+v", holds)
	}
	for _, milestone := range milestones[1:] {
		f.tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestone.ID), nil, http.StatusOK, nil)
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-items", f.caseID), store.HandoverItemInput{Name: "大門鑰匙", Quantity: 2}, http.StatusCreated, nil)
	kinds := func() []string {
		held := []string{}
		for _, hold := range f.record().Holds {
			held = append(held, string(hold.Kind)+":"+hold.Name)
		}
		return held
	}
	want := []string{"payment_requested:" + milestones[1].Label, "payment_requested:" + milestones[2].Label}
	if got := kinds(); !slices.Equal(got, want) {
		t.Fatalf("holds = %v, want %v", got, want)
	}
	if id := f.record().Holds[1].MilestoneID; id != milestones[2].ID {
		t.Fatalf("the second hold points at milestone %d, want %d", id, milestones[2].ID)
	}
	f.cancel("簽錯人", http.StatusConflict)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", milestones[1].ID), nil, http.StatusOK, nil)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[2].ID), store.PaymentInput{PaidAmount: 5000, PaidOn: "2026-12-22"}, http.StatusOK, nil)
	if got := kinds(); !slices.Equal(got, []string{"payment_received:" + milestones[2].Label}) {
		t.Fatalf("holds after a payment = %v", got)
	}
	f.cancel("簽錯人", http.StatusConflict)
}

func TestAPaymentBilledByItsNameHoldsTheAcceptance(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作")
	milestones := f.tc.namedMilestones(f.caseID, "完工驗收", "木作進場")
	link := f.acceptanceLink()
	f.sign(link.Token, http.StatusOK)
	for _, milestone := range milestones {
		f.tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestone.ID), nil, http.StatusOK, nil)
	}
	holds := f.record().Holds
	if len(holds) != 1 || holds[0].Kind != store.HoldPaymentRequested || holds[0].MilestoneID != milestones[0].ID {
		t.Fatalf("holds = %+v, want only the acceptance installment", holds)
	}
	f.cancel("簽錯人", http.StatusConflict)
}
