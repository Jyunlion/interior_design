package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) handoverItem(caseID int64, input store.HandoverItemInput) store.HandoverItem {
	tc.t.Helper()
	var item store.HandoverItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-items", caseID), input, http.StatusCreated, &item)
	return item
}

func (tc *testClient) handoverLink(caseID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-link", caseID), nil, http.StatusOK, &link)
	return link.Token
}

func handoverTodoOf(todos []designerClientTodo) *designerClientTodo {
	for i := range todos {
		if todos[i].Kind == todoHandover {
			return &todos[i]
		}
	}
	return nil
}

func TestHandoverListIsTickedAndSignedByTheClientThenLocked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")
	client := tc.anonymous()
	itemsPath := fmt.Sprintf("/api/cases/%d/handover-items", caseID)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-link", caseID), nil, http.StatusConflict, nil)
	for _, bad := range []store.HandoverItemInput{
		{Name: " ", Quantity: 1},
		{Name: "鑰匙", Quantity: 0},
		{Name: "鑰匙", Quantity: 1000},
		{Name: strings.Repeat("鑰", 51), Quantity: 1},
		{Name: "鑰匙", Quantity: 1, Note: strings.Repeat("字", 201)},
	} {
		tc.do(http.MethodPost, itemsPath, bad, http.StatusBadRequest, nil)
	}
	otherPhoto := tc.uploadPhoto(otherID)
	tc.do(http.MethodPost, itemsPath, store.HandoverItemInput{Name: "保固書", Quantity: 1, PhotoID: &otherPhoto.ID}, http.StatusBadRequest, nil)

	photo := tc.uploadPhoto(caseID)
	key := tc.handoverItem(caseID, store.HandoverItemInput{Name: " 大門鑰匙 ", Quantity: 3, Note: "含磁扣", PhotoID: &photo.ID})
	remote := tc.handoverItem(caseID, store.HandoverItemInput{Name: "冷氣遙控器", Quantity: 2})
	leftover := tc.handoverItem(caseID, store.HandoverItemInput{Name: "剩餘材料", Quantity: 1})
	if key.Name != "大門鑰匙" || key.Position != 1 || remote.Position != 2 || key.PhotoID == nil || *key.PhotoID != photo.ID {
		t.Fatalf("items = %+v %+v", key, remote)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/handover-items/%d", leftover.ID), nil, http.StatusNoContent, nil)

	var todos []designerClientTodo
	todos = nil
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if handoverTodoOf(todos) != nil {
		t.Fatal("handover todo must wait until the link is sent")
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-reminded", caseID), nil, http.StatusConflict, nil)

	token := tc.handoverLink(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-link", otherID), nil, http.StatusConflict, nil)
	otherItem := tc.handoverItem(otherID, store.HandoverItemInput{Name: "信箱鑰匙", Quantity: 1})
	otherToken := tc.handoverLink(otherID)

	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Kind != store.ShareHandover || view.Handover == nil || len(view.Handover.Items) != 2 || view.Handover.Signed {
		t.Fatalf("share view = %+v", view.Handover)
	}
	client.do(http.MethodGet, "/api/share/"+token+"/photos/"+fmt.Sprint(photo.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+otherToken+"/photos/"+fmt.Sprint(photo.ID), nil, http.StatusNotFound, nil)

	todos = nil
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	todo := handoverTodoOf(todos)
	if todo == nil || todo.Count != 2 || todo.Token != token || todo.OpenedAt == nil {
		t.Fatalf("handover todo = %+v", todo)
	}
	if view.ProgressToken != "" {
		t.Fatalf("progress token before the progress link exists = %q", view.ProgressToken)
	}
	progress := tc.progressToken(caseID)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.ProgressToken != progress {
		t.Fatalf("handover view progress token = %q, want %q", view.ProgressToken, progress)
	}
	var progressView shareView
	client.do(http.MethodGet, "/api/share/"+progress, nil, http.StatusOK, &progressView)
	found := false
	for _, item := range progressView.Progress.Todos {
		found = found || (item.Kind == todoHandover && item.Token == token)
	}
	if !found {
		t.Fatalf("progress todos = %v", progressTodoKinds(progressView))
	}

	shown := map[string]string{token: tc.shownPage(token), otherToken: tc.shownPage(otherToken)}
	received := func(token string, itemID int64, value bool, want int) shareView {
		var out shareView
		client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", token, itemID), map[string]any{"received": value, "seen": []string{shown[token]}}, want, &out)
		return out
	}
	received(token, otherItem.ID, true, http.StatusNotFound)
	received(otherToken, key.ID, true, http.StatusNotFound)
	received(progress, key.ID, true, http.StatusBadRequest)
	view = received(token, key.ID, true, http.StatusOK)
	if view.Handover.Items[0].ReceivedAt == nil || view.Handover.Items[1].ReceivedAt != nil {
		t.Fatalf("after tick = %+v", view.Handover.Items)
	}

	signature, _ := signaturePNG(t)
	confirm := func(body map[string]any, want int) {
		body["seen"] = []string{shown[token]}
		client.do(http.MethodPost, "/api/share/"+token+"/confirm", body, want, nil)
	}
	confirm(map[string]any{"name": "王小姐", "signature": signature}, http.StatusConflict)

	tc.do(http.MethodPut, fmt.Sprintf("/api/handover-items/%d", key.ID), store.HandoverItemInput{Name: "大門鑰匙", Quantity: 3, Note: "含兩個磁扣", PhotoID: &photo.ID}, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Handover.Items[0].ReceivedAt == nil {
		t.Fatal("editing only the note must keep the client's tick")
	}
	var edited store.HandoverItem
	tc.do(http.MethodPut, fmt.Sprintf("/api/handover-items/%d", key.ID), store.HandoverItemInput{Name: "大門鑰匙", Quantity: 4}, http.StatusOK, &edited)
	if edited.ReceivedAt != nil || edited.PhotoID != nil {
		t.Fatalf("changing the quantity must clear the tick: %+v", edited)
	}
	shown[token] = tc.shownPage(token)

	received(token, key.ID, true, http.StatusOK)
	received(token, remote.ID, true, http.StatusOK)
	received(token, remote.ID, false, http.StatusOK)
	view = received(token, remote.ID, true, http.StatusOK)
	confirm(map[string]any{"name": "王小姐"}, http.StatusBadRequest)
	confirm(map[string]any{"name": " ", "signature": signature}, http.StatusBadRequest)

	*tc.clock = tc.clock.AddDate(0, 0, 4)
	todos = nil
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if todo := handoverTodoOf(todos); todo == nil || todo.Count != 0 || todo.WaitingDays != 4 {
		t.Fatalf("waiting todo = %+v", todo)
	}
	var reminder store.SelectionsReminder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-reminded", caseID), nil, http.StatusOK, &reminder)
	if reminder.RemindCount != 1 || reminder.LastRemindedAt == nil {
		t.Fatalf("reminder = %+v", reminder)
	}

	confirm(map[string]any{"name": "王小姐", "signature": signature}, http.StatusOK)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if !view.Handover.Signed || view.Handover.SignedBy != "王小姐" || view.Handover.SignedAt == nil || !view.Handover.SignedAt.Equal(*tc.clock) {
		t.Fatalf("signed = %+v", view.Handover)
	}
	client.do(http.MethodGet, "/api/share/"+token+"/signature", nil, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/signatures/handover/%d", caseID), nil, http.StatusOK, nil)

	confirm(map[string]any{"name": "王小姐", "signature": signature}, http.StatusConflict)
	received(token, key.ID, false, http.StatusConflict)
	tc.do(http.MethodPost, itemsPath, store.HandoverItemInput{Name: "保固書", Quantity: 1}, http.StatusConflict, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/handover-items/%d", key.ID), store.HandoverItemInput{Name: "大門鑰匙", Quantity: 1}, http.StatusConflict, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/handover-items/%d", key.ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-reminded", caseID), nil, http.StatusConflict, nil)

	var designer caseHandover
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/handover", caseID), nil, http.StatusOK, &designer)
	if !designer.Signed || designer.SignedBy != "王小姐" || len(designer.Items) != 2 || designer.Token != token || designer.RemindCount != 0 || designer.OpenedAt == nil {
		t.Fatalf("designer view = %+v", designer)
	}
	todos = nil
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if handoverTodoOf(todos) != nil {
		t.Fatal("signed handover must leave the waiting list")
	}
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) == 0 || activities[0].Kind != store.ActivityHandoverSigned || activities[0].CaseID != caseID || activities[0].By != "王小姐" {
		t.Fatalf("signed handover missing from recent activity: %+v", activities)
	}
	var signedCase store.Case
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &signedCase)
	if signedCase.HandoverSignedAt == nil || !signedCase.HandoverSignedAt.Equal(*tc.clock) {
		t.Fatalf("case handoverSignedAt = %v", signedCase.HandoverSignedAt)
	}
	var signedProgress shareView
	client.do(http.MethodGet, "/api/share/"+progress, nil, http.StatusOK, &signedProgress)
	if signedProgress.Progress.HandoverSignedAt == nil || !signedProgress.Progress.HandoverSignedAt.Equal(*tc.clock) {
		t.Fatalf("progress handoverSignedAt = %v", signedProgress.Progress.HandoverSignedAt)
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/handover", caseID), nil, http.StatusUnauthorized, nil)

	var exported struct {
		HandoverItems []store.HandoverItem `json:"handoverItems"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &exported)
	if len(exported.HandoverItems) != 2 {
		t.Fatalf("export handover items = %+v", exported.HandoverItems)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/handover", caseID), nil, http.StatusNotFound, nil)
}
