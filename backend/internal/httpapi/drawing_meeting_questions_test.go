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

func (tc *testClient) sentMeeting(caseID int64, title string) store.MeetingNote {
	tc.t.Helper()
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{HeldOn: "2026-11-25", Title: title, Body: "櫃子做到頂"}, http.StatusCreated, &note)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, &note)
	return note
}

func (tc *testClient) plan(caseID int64, fields map[string]string) store.CaseDocument {
	tc.t.Helper()
	return tc.uploadDocument(caseID, fields, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
}

func (tc *testClient) clientRequests(caseID int64) []store.ClientRequest {
	tc.t.Helper()
	var requests []store.ClientRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", caseID), nil, http.StatusOK, &requests)
	return requests
}

func (tc *testClient) replyToRequest(id int64, reply string) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", id), store.ClientRequestReplyInput{Reply: reply}, http.StatusOK, nil)
}

func TestClientAsksOnTheDrawingAndMeetingLinksAndReadsTheReplyThere(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	drawing := tc.plan(caseID, map[string]string{"title": "平面圖", "category": "drawing"})
	drawingToken := tc.requestDrawingApproval(drawing.ID, http.StatusOK)
	note := tc.sentMeeting(caseID, "第一次會議")
	signature, _ := signaturePNG(t)
	client := tc.anonymous()
	for _, link := range []struct {
		token, title, activity string
		kind                   store.ShareKind
		id                     int64
		confirm                confirmRequest
		open                   func(store.CaseSummary) int
	}{
		{drawingToken, "平面圖", "圖面的問題：平面圖", store.ShareDrawingApproval, drawing.ID, confirmRequest{Name: "周小姐", Signature: signature}, func(s store.CaseSummary) int { return s.OpenDrawingQuestions }},
		{note.ShareToken, "第一次會議", "會議紀錄的問題：第一次會議", store.ShareMeeting, note.ID, confirmRequest{Name: "周小姐"}, func(s store.CaseSummary) int { return s.OpenMeetingQuestions }},
	} {
		if view := client.shareView(link.token); view.Questions == nil || !view.Questions.CanAsk || len(view.Questions.Items) != 0 {
			t.Fatalf("%s questions = %+v", link.kind, view.Questions)
		}
		client.ask(link.token, " ", http.StatusBadRequest)
		view := client.ask(link.token, "這裡可以改嗎？", http.StatusCreated)
		if len(view.Questions.Items) != 1 || view.Questions.Items[0].SourceToken != "" || view.Kind != link.kind {
			t.Fatalf("%s after asking = %+v", link.kind, view.Questions)
		}
		requests := tc.clientRequests(caseID)
		if asked := requests[0]; asked.SourceKind != link.kind || asked.SourceID != link.id || asked.SourceToken != link.token || asked.Location != link.title {
			t.Fatalf("designer sees %+v", asked)
		}
		if summary := tc.caseDetailSummary(caseID); summary.OpenClientRequests != 1 || link.open(summary) != 1 {
			t.Fatalf("%s open questions = %d of %d", link.kind, link.open(summary), summary.OpenClientRequests)
		}
		if titles := tc.activityTitles(); !slices.Contains(titles, link.activity) {
			t.Fatalf("home activity %v misses %q", titles, link.activity)
		}
		client.do(http.MethodPost, "/api/share/"+link.token+"/confirm", link.confirm, http.StatusOK, nil)
		client.ask(link.token, "簽完再問", http.StatusConflict)
		tc.replyToRequest(requests[0].ID, "可以，我改好再傳")
		signed := client.shareView(link.token)
		if signed.Questions.CanAsk || len(signed.Questions.Items) != 1 || signed.Questions.Items[0].Reply != "可以，我改好再傳" {
			t.Fatalf("%s reply after confirming = %+v", link.kind, signed.Questions)
		}
	}
	if document := client.shareView(drawingToken).DrawingApproval.Document; document.Approval.ConfirmedAt == nil || document.Version != 1 {
		t.Fatalf("the signature must survive the reply: %+v", document.Approval)
	}
	if meeting := client.shareView(note.ShareToken).Meeting; meeting.Status != store.MeetingConfirmed || meeting.Body != "櫃子做到頂" {
		t.Fatalf("the confirmed note must survive the reply: %+v", meeting)
	}
}

func (tc *testClient) activityTitles() []string {
	tc.t.Helper()
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	titles := make([]string, len(activities))
	for i, activity := range activities {
		titles[i] = activity.Title
	}
	return titles
}

func TestDrawingQuestionsFollowTheNextVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	first := tc.plan(caseID, map[string]string{"title": "平面圖", "category": "drawing"})
	firstToken := tc.requestDrawingApproval(first.ID, http.StatusOK)
	client := tc.anonymous()
	client.ask(firstToken, "插座太少", http.StatusCreated)
	other := tc.plan(caseID, map[string]string{"title": "燈具圖", "category": "drawing"})
	client.ask(tc.requestDrawingApproval(other.ID, http.StatusOK), "燈太暗", http.StatusCreated)
	second := tc.plan(caseID, map[string]string{"title": "平面圖", "category": "drawing", "groupId": fmt.Sprint(first.GroupID)})
	secondToken := tc.requestDrawingApproval(second.ID, http.StatusOK)
	client.ask(secondToken, "這版可以", http.StatusCreated)

	client.ask(firstToken, "舊版還能問嗎", http.StatusConflict)
	texts := func(token string) string {
		asked := []string{}
		for _, item := range client.shareView(token).Questions.Items {
			asked = append(asked, item.Description)
		}
		return strings.Join(asked, "、")
	}
	if got := texts(secondToken); got != "這版可以、插座太少" {
		t.Errorf("newest link shows %q", got)
	}
	if got := texts(firstToken); got != "插座太少" {
		t.Errorf("replaced link shows %q", got)
	}
	for _, request := range tc.clientRequests(caseID) {
		if request.Description == "插座太少" && request.SourceToken != secondToken {
			t.Errorf("the reply must open the newest drawing link, got %q", request.SourceToken)
		}
	}
}

func TestAnUnansweredQuestionPausesOnlyTheReminderOfThatDrawingOrNote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	tokens := []string{tc.sentMeeting(caseID, "第一次會議").ShareToken, tc.sentMeeting(caseID, "第二次會議").ShareToken}
	for _, title := range []string{"平面圖", "燈具圖"} {
		token := tc.requestDrawingApproval(tc.plan(caseID, map[string]string{"title": title, "category": "drawing"}).ID, http.StatusOK)
		tc.do(http.MethodPost, "/api/share-links/"+token+"/sent", nil, http.StatusNoContent, nil)
		tokens = append(tokens, token)
	}
	*tc.clock = tc.clock.Add(5 * 24 * time.Hour)
	tc.login()
	if due := tc.caseDetailSummary(caseID).ClientRemindsDue; due != 4 {
		t.Fatalf("reminders before asking = %d", due)
	}
	client := tc.anonymous()
	client.ask(tokens[0], "櫃子是說做到頂？", http.StatusCreated)
	client.ask(tokens[2], "插座太少", http.StatusCreated)
	if summary := tc.caseDetailSummary(caseID); summary.ClientRemindsDue != 2 || summary.DrawingRemindsDue != 1 || summary.OpenClientRequests != 2 {
		t.Fatalf("after asking: %d reminders, %d drawings, %d questions", summary.ClientRemindsDue, summary.DrawingRemindsDue, summary.OpenClientRequests)
	}
	for _, request := range tc.clientRequests(caseID) {
		tc.replyToRequest(request.ID, "好")
	}
	if due := tc.caseDetailSummary(caseID).ClientRemindsDue; due != 4 {
		t.Fatalf("reminders after answering = %d", due)
	}
}
