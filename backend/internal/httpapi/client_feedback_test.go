package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) progressToken(caseID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return link.Token
}

func TestClientFeedbackOpensAfterAcceptanceAndLocksAfterSevenDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")
	token := tc.progressToken(caseID)
	otherToken := tc.progressToken(otherID)
	client := tc.anonymous()
	submit := func(token string, input store.ClientFeedbackInput, want int) shareView {
		var view shareView
		client.do(http.MethodPost, "/api/share/"+token+"/feedback", input, want, &view)
		return view
	}
	good := store.ClientFeedbackInput{Rating: 5, Comment: "  工班很細心  ", DisplayName: "王小姐", ConsentPhotos: true}

	var before shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &before)
	if before.Progress.Feedback != nil || slices.Contains(progressTodoKinds(before), "feedback:完工回饋") {
		t.Fatalf("feedback before acceptance = %+v %v", before.Progress.Feedback, progressTodoKinds(before))
	}
	submit(token, good, http.StatusConflict)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", caseID), nil, http.StatusConflict, nil)

	tc.acceptCase(caseID)
	var waiting shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &waiting)
	kinds := progressTodoKinds(waiting)
	if waiting.Progress.Feedback == nil || waiting.Progress.Feedback.Submitted || len(kinds) == 0 || kinds[len(kinds)-1] != "feedback:完工回饋" {
		t.Fatalf("feedback after acceptance = %+v %v", waiting.Progress.Feedback, kinds)
	}
	var designerTodos []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &designerTodos)
	for _, todo := range designerTodos {
		if todo.Kind == todoFeedback {
			t.Fatal("feedback todo must stay off the designer's waiting list")
		}
	}

	var reminder store.SelectionsReminder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", caseID), nil, http.StatusOK, &reminder)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", caseID), nil, http.StatusOK, &reminder)
	if reminder.RemindCount != 2 || reminder.LastRemindedAt == nil {
		t.Fatalf("reminder = %+v", reminder)
	}

	submit(token, store.ClientFeedbackInput{Rating: 0}, http.StatusBadRequest)
	submit(token, store.ClientFeedbackInput{Rating: 6}, http.StatusBadRequest)
	submit(token, store.ClientFeedbackInput{Rating: 4, Comment: strings.Repeat("好", 501)}, http.StatusBadRequest)
	submit(token, store.ClientFeedbackInput{Rating: 4, DisplayName: strings.Repeat("王", 31)}, http.StatusBadRequest)
	submit(otherToken, good, http.StatusConflict)

	view := submit(token, good, http.StatusOK)
	feedback := view.Progress.Feedback
	if feedback == nil || !feedback.Submitted || feedback.Rating != 5 || feedback.Comment != "工班很細心" || !feedback.ConsentPhotos || feedback.ConsentQuote || !feedback.Editable {
		t.Fatalf("submitted = %+v", feedback)
	}
	if want := tc.clock.AddDate(0, 0, store.FeedbackEditDays); feedback.EditableUntil == nil || !feedback.EditableUntil.Equal(want) {
		t.Fatalf("editable until = %v", feedback.EditableUntil)
	}
	if slices.Contains(progressTodoKinds(view), "feedback:完工回饋") {
		t.Fatal("submitted feedback must leave the todos")
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", caseID), nil, http.StatusConflict, nil)

	*tc.clock = tc.clock.AddDate(0, 0, 6)
	view = submit(token, store.ClientFeedbackInput{Rating: 4, Comment: "補充：收尾很乾淨", ConsentPhotos: true, ConsentQuote: true}, http.StatusOK)
	if view.Progress.Feedback.Rating != 4 || !view.Progress.Feedback.ConsentQuote || view.Progress.Feedback.DisplayName != "" {
		t.Fatalf("edited = %+v", view.Progress.Feedback)
	}
	*tc.clock = tc.clock.AddDate(0, 0, 1)
	submit(token, good, http.StatusConflict)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Progress.Feedback.Editable || view.Progress.Feedback.Rating != 4 {
		t.Fatalf("locked = %+v", view.Progress.Feedback)
	}

	var designer caseFeedback
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/feedback", caseID), nil, http.StatusOK, &designer)
	if designer.Feedback == nil || designer.Feedback.Rating != 4 || !designer.Accepted || designer.ProgressToken != token || designer.RemindCount != 2 || designer.EditableUntil == nil {
		t.Fatalf("designer feedback = %+v", designer)
	}
	var none caseFeedback
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/feedback", otherID), nil, http.StatusOK, &none)
	if none.Feedback != nil || none.Accepted || none.RemindCount != 0 {
		t.Fatalf("other case feedback = %+v", none)
	}
	tc.do(http.MethodGet, "/api/cases/999999/feedback", nil, http.StatusNotFound, nil)

	tc.acceptCase(otherID)
	*tc.clock = tc.clock.Add(time.Hour)
	submit(otherToken, store.ClientFeedbackInput{Rating: 3, Comment: "工期有點延"}, http.StatusOK)
	var list []store.StudioFeedback
	tc.do(http.MethodGet, "/api/feedback", nil, http.StatusOK, &list)
	if len(list) != 2 || list[0].CaseName != "李宅" || list[0].Rating != 3 || list[1].CaseName != "王宅" || list[1].CaseID != caseID {
		t.Fatalf("studio feedback = %+v", list)
	}
	tc.anonymous().do(http.MethodGet, "/api/feedback", nil, http.StatusUnauthorized, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", otherID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", otherID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, "/api/feedback", nil, http.StatusOK, &list)
	if len(list) != 1 || list[0].CaseID != caseID {
		t.Fatalf("after delete = %+v", list)
	}
}
