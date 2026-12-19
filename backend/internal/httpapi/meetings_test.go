package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestMeetingNoteConfirmedByClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "會議紀錄"}, http.StatusCreated, &c)
	path := fmt.Sprintf("/api/cases/%d/meetings", c.ID)
	input := map[string]any{"heldOn": "2026-12-01", "title": "廚房現場討論", "attendees": "王先生、王太太", "body": "1. 廚房改 L 型\n2. 冰箱移到右側"}
	tc.do(http.MethodPost, path, map[string]any{"heldOn": "12/1", "title": "x", "body": "y"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"heldOn": "2026-12-01", "title": "x", "body": " "}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, path, input, http.StatusUnauthorized, nil)

	var note store.MeetingNote
	tc.do(http.MethodPost, path, input, http.StatusCreated, &note)
	if note.Status != store.MeetingDraft || note.ShareToken != "" {
		t.Fatalf("draft: %+v", note)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, &note)
	firstToken := note.ShareToken
	if note.Status != store.MeetingSent || firstToken == "" {
		t.Fatalf("sent: %+v", note)
	}

	input["body"] = "1. 廚房改 L 型\n2. 冰箱移到左側"
	tc.do(http.MethodPut, fmt.Sprintf("/api/meetings/%d", note.ID), input, http.StatusOK, &note)
	if note.Status != store.MeetingDraft {
		t.Fatalf("editing a sent note should return it to draft: %+v", note)
	}
	client.do(http.MethodGet, "/api/share/"+firstToken, nil, http.StatusNotFound, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, &note)
	var listed []store.MeetingNote
	tc.do(http.MethodGet, path, nil, http.StatusOK, &listed)
	if len(listed) != 1 || listed[0].ShareToken != note.ShareToken || note.ShareToken == firstToken {
		t.Fatalf("listed after resend: %+v, sent token %q", listed, note.ShareToken)
	}

	var view shareView
	client.do(http.MethodGet, "/api/share/"+note.ShareToken, nil, http.StatusOK, &view)
	if view.Meeting == nil || view.Meeting.Body != "1. 廚房改 L 型\n2. 冰箱移到左側" || view.Meeting.ShareToken != "" {
		t.Fatalf("share view: %+v", view.Meeting)
	}
	client.do(http.MethodPost, "/api/share/"+note.ShareToken+"/confirm", map[string]string{"name": " "}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+note.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, &view)
	if view.Meeting.Status != store.MeetingConfirmed || view.Meeting.ConfirmedBy != "王先生" || view.Meeting.ConfirmedAt == nil {
		t.Fatalf("confirmed: %+v", view.Meeting)
	}
	client.do(http.MethodPost, "/api/share/"+note.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusConflict, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/meetings/%d", note.ID), input, http.StatusConflict, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/meetings/%d", note.ID), nil, http.StatusConflict, nil)

	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &after)
	if after.Summary.SignedDocumentsCount != 1 {
		t.Fatalf("signed documents = %d", after.Summary.SignedDocumentsCount)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	found := false
	for _, entry := range activity {
		found = found || (entry.Kind == store.ActivityMeetingConfirmed && entry.Title == "會議紀錄：廚房現場討論" && entry.By == "王先生")
	}
	if !found {
		t.Fatalf("activity: %+v", activity)
	}

	var draft store.MeetingNote
	tc.do(http.MethodPost, path, input, http.StatusCreated, &draft)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/meetings/%d", draft.ID), nil, http.StatusNoContent, nil)
	var notes []store.MeetingNote
	tc.do(http.MethodGet, path, nil, http.StatusOK, &notes)
	if len(notes) != 1 || notes[0].ID != note.ID {
		t.Fatalf("notes: %+v", notes)
	}
}
