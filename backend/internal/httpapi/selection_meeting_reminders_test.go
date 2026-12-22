package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) remindMeeting(id int64, wantStatus int) store.MeetingNote {
	tc.t.Helper()
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/reminded", id), nil, wantStatus, &note)
	return note
}

func (tc *testClient) remindSelections(caseID int64, wantStatus int) store.SelectionsReminder {
	tc.t.Helper()
	var reminder store.SelectionsReminder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-reminded", caseID), nil, wantStatus, &reminder)
	return reminder
}

func todoOfKind(t *testing.T, todos []designerTodoResponse, kind clientTodoKind) designerTodoResponse {
	t.Helper()
	for _, todo := range todos {
		if todo.Kind == kind {
			return todo
		}
	}
	t.Fatalf("no %s todo in %+v", kind, todos)
	return designerTodoResponse{}
}

func assertNoReminderData(t *testing.T, label, body string) {
	t.Helper()
	if strings.Contains(body, "lastRemindedAt") || strings.Contains(body, "remindCount") {
		t.Fatalf("%s leaks the reminder: %s", label, body)
	}
}

func TestMeetingReminderIsCountedForDesignerOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/meetings/1/reminded", nil, http.StatusUnauthorized, nil)
	tc.remindMeeting(999999, http.StatusNotFound)
	caseID := tc.newCase("提醒會議紀錄")
	input := store.MeetingInput{HeldOn: "2026-12-10", Title: "廚房現場討論", Attendees: "王先生", Body: "水槽靠窗"}
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), input, http.StatusCreated, &note)
	tc.remindMeeting(note.ID, http.StatusConflict)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, &note)

	*tc.clock = tc.clock.Add(4 * 24 * time.Hour)
	tc.login()
	first := tc.remindMeeting(note.ID, http.StatusOK)
	*tc.clock = tc.clock.Add(time.Hour)
	second := tc.remindMeeting(note.ID, http.StatusOK)
	if first.RemindCount != 1 || second.RemindCount != 2 || second.LastRemindedAt == nil || !second.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("reminders = %+v then %+v", first, second)
	}
	todo := todoOfKind(t, tc.designerTodos(caseID), todoMeeting)
	if todo.RemindCount != 2 || todo.LastRemindedAt == nil || !todo.LastRemindedAt.Equal(*tc.clock) || todo.WaitingDays != 4 {
		t.Fatalf("meeting todo = %+v", todo)
	}

	assertNoReminderData(t, "meeting link", tc.anonymous().rawGet("/api/share/"+note.ShareToken))
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	assertNoReminderData(t, "progress link", tc.anonymous().rawGet("/api/share/"+link.Token))

	tc.do(http.MethodPut, fmt.Sprintf("/api/meetings/%d", note.ID), input, http.StatusOK, &note)
	if note.Status != store.MeetingDraft || note.LastRemindedAt != nil || note.RemindCount != 0 {
		t.Fatalf("edited meeting kept reminder %+v", note)
	}
	tc.remindMeeting(note.ID, http.StatusConflict)

	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, &note)
	if again := tc.remindMeeting(note.ID, http.StatusOK); again.RemindCount != 1 {
		t.Fatalf("resent meeting reminder count = %d, want 1", again.RemindCount)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+note.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	tc.remindMeeting(note.ID, http.StatusConflict)
}

func TestSelectionsReminderWaitsFromLinkAndClearsWhenDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/cases/1/selections-reminded", nil, http.StatusUnauthorized, nil)
	tc.remindSelections(999999, http.StatusNotFound)
	caseID := tc.newCase("提醒選材")
	addSelection := func(item string) store.Selection {
		var selection store.Selection
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Location: "客浴", Item: item, Spec: "霧面灰"}, http.StatusCreated, &selection)
		return selection
	}
	addSelection("地磚")
	tc.remindSelections(caseID, http.StatusConflict)

	*tc.clock = tc.clock.Add(5 * 24 * time.Hour)
	tc.login()
	link := tc.sentShareLink("/api/cases/%d/selections-link", caseID)
	sharedAt := *tc.clock
	*tc.clock = tc.clock.Add(4 * 24 * time.Hour)
	tc.login()
	addSelection("壁磚")
	todo := todoOfKind(t, tc.designerTodos(caseID), todoSelections)
	if todo.Since == nil || !todo.Since.Equal(sharedAt) || todo.WaitingDays != 4 || todo.LastRemindedAt != nil || todo.Token != link.Token {
		t.Fatalf("selections todo before reminding = %+v", todo)
	}

	first := tc.remindSelections(caseID, http.StatusOK)
	*tc.clock = tc.clock.Add(time.Hour)
	second := tc.remindSelections(caseID, http.StatusOK)
	if first.RemindCount != 1 || second.RemindCount != 2 || second.LastRemindedAt == nil || !second.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("reminders = %+v then %+v", first, second)
	}
	todo = todoOfKind(t, tc.designerTodos(caseID), todoSelections)
	if todo.RemindCount != 2 || !todo.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("selections todo after reminding = %+v", todo)
	}
	assertNoReminderData(t, "selections link", tc.anonymous().rawGet("/api/share/"+link.Token))
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	assertNoReminderData(t, "progress link", tc.anonymous().rawGet("/api/share/"+progress.Token))

	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]any{"name": "王先生", "choices": tc.waitingSelections(caseID), "seen": tc.seenSelections(link.Token)}, http.StatusOK, nil)
	tc.remindSelections(caseID, http.StatusConflict)

	later := addSelection("馬桶")
	tc.markShareSent(link.Token)
	*tc.clock = tc.clock.Add(24 * time.Hour)
	tc.login()
	todo = todoOfKind(t, tc.designerTodos(caseID), todoSelections)
	if todo.LastRemindedAt != nil || todo.RemindCount != 0 || todo.WaitingDays != 1 || !todo.Since.Equal(later.CreatedAt) {
		t.Fatalf("next round of selections = %+v", todo)
	}
	if again := tc.remindSelections(caseID, http.StatusOK); again.RemindCount != 1 {
		t.Fatalf("next round reminder count = %d, want 1", again.RemindCount)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", later.ID), nil, http.StatusNoContent, nil)
	addSelection("面盆")
	if todo := todoOfKind(t, tc.designerTodos(caseID), todoSelections); todo.LastRemindedAt != nil || todo.RemindCount != 0 {
		t.Fatalf("deleting the last draft kept the reminder: %+v", todo)
	}
}
