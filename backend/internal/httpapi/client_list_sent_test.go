package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func clientTodoKinds(todos []clientTodo) []clientTodoKind {
	kinds := []clientTodoKind{}
	for _, todo := range todos {
		kinds = append(kinds, todo.Kind)
	}
	return kinds
}

func (tc *testClient) progressTodoKinds(caseID int64) []clientTodoKind {
	tc.t.Helper()
	return clientTodoKinds(tc.anonymous().shareView(tc.progressToken(caseID)).Progress.Todos)
}

func TestClientKeepsSeeingTheOutletsLastSent(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	client := tc.anonymous()
	token := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	tc.confirmOutlets(token, store.OutletsReply{}, http.StatusOK)
	id := tc.outlets(caseID).Outlets[0].ID

	edited := tc.editOutlet(id, outletSpec("主臥", "雙插", 3, 60, "床頭"))
	if !edited.Awaiting || !edited.Unsent || edited.SentAt != nil || len(edited.SentLines) != 1 || edited.SentLines[0].Quantity != 2 {
		t.Fatalf("the designer is told %+v", edited)
	}
	tc.addOutlets(caseID, outletSpec("客廳", "電視", 1, 110, ""))
	shown := client.shareView(token).Outlets
	if shown.Awaiting || shown.Unsent || len(shown.Lines) != 1 || shown.Lines[0].Quantity != 2 {
		t.Fatalf("the client sees an edit nobody sent: %+v", shown)
	}
	tc.confirmOutlets(token, store.OutletsReply{Seen: shown.Seen}, http.StatusConflict)
	if kinds := tc.progressTodoKinds(caseID); slices.Contains(kinds, todoOutlets) {
		t.Fatalf("progress asks the client to confirm an unsent edit: %v", kinds)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 0 || summary.UnsentShares != 1 {
		t.Fatalf("summary = %+v", summary)
	}
	preview := tc.shareView(token).Outlets
	if !preview.Unsent || len(preview.Lines) != 2 || preview.Lines[0].Quantity != 3 {
		t.Fatalf("the designer previews %+v", preview)
	}
	if again := client.shareView(token).Outlets; again.Unsent || len(again.Lines) != 1 {
		t.Fatalf("the preview leaked to the client: %+v", again)
	}
	tc.confirmOutlets(token, store.OutletsReply{Seen: preview.Seen}, http.StatusConflict)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/share", caseID), nil, http.StatusOK, nil)
	if early := client.shareView(token).Outlets; early.Awaiting {
		t.Fatalf("opening the send panel already showed the client %+v", early)
	}
	tc.markShareSent(token)
	sent := client.shareView(token).Outlets
	if !sent.Awaiting || len(sent.Lines) != 2 || sent.Lines[0].Quantity != 3 || sent.Seen != preview.Seen {
		t.Fatalf("after sending = %+v", sent)
	}
	if list := tc.outlets(caseID); list.Unsent || list.SentAt == nil || !list.Awaiting || list.SentLines != nil {
		t.Fatalf("after sending the designer is told %+v", list)
	}
	if kinds := tc.progressTodoKinds(caseID); !slices.Contains(kinds, todoOutlets) {
		t.Fatalf("progress todos after sending = %v", kinds)
	}
	if confirmed := tc.confirmOutlets(token, store.OutletsReply{Seen: sent.Seen}, http.StatusOK); confirmed.Confirmed.Version != 2 || len(confirmed.Confirmed.Lines) != 2 {
		t.Fatalf("second confirmation = %+v", confirmed.Confirmed)
	}
}

func TestConfirmingAppliesToExactlyWhatWasSent(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"), outletSpec("廚房", "專用迴路", 1, 110, "電鍋"), outletSpec("客廳", "電視", 1, 110, ""))
	shown := tc.anonymous().shareView(token).Outlets
	bed, cooker, tv := shown.Lines[0].ID, shown.Lines[1].ID, shown.Lines[2].ID
	tc.editOutlet(bed, outletSpec("主臥", "雙插", 4, 60, "床頭"))
	tc.do(http.MethodDelete, fmt.Sprintf("/api/outlets/%d", cooker), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/outlets/%d", tv), nil, http.StatusOK, nil)

	confirmed := tc.confirmOutlets(token, store.OutletsReply{Seen: shown.Seen,
		Notes: []store.ListNoteInput{{ID: bed, Note: "靠窗"}, {ID: cooker, Note: "要兩個"}},
		Added: []store.OutletAddition{{Space: "陽台", Purpose: "洗衣機"}}}, http.StatusOK)
	lines := confirmed.Confirmed.Lines
	if confirmed.Awaiting || len(lines) != 4 || lines[0].Quantity != 2 || lines[0].ClientNote != "靠窗" || lines[1].ClientNote != "要兩個" || lines[3].Purpose != "洗衣機" {
		t.Fatalf("confirmed = %+v", lines)
	}
	list := tc.outlets(caseID)
	if !list.Awaiting || !list.Unsent || len(list.Outlets) != 3 {
		t.Fatalf("the designer's edits after the confirmation = %+v", list)
	}
	byID := map[int64]store.Outlet{}
	for _, outlet := range list.Outlets {
		byID[outlet.ID] = outlet
	}
	if byID[bed].Quantity != 4 || byID[bed].ClientNote != "靠窗" || !byID[bed].NeedsReview {
		t.Fatalf("the edited outlet = %+v", byID[bed])
	}
	if back := byID[cooker]; back.ClientNote != "要兩個" || !back.NeedsReview || *back.HeightCm != 110 {
		t.Fatalf("an outlet the client wrote about must come back to the designer: %+v", back)
	}
	if _, listed := byID[tv]; listed {
		t.Fatal("an outlet the client said nothing about came back")
	}
	if list := tc.editOutlet(bed, outletSpec("主臥", "雙插", 2, 60, "床頭")); !list.Unsent {
		t.Fatal("the removed television is still not sent")
	}
}

func TestClientKeepsSeeingTheNeedsLastSent(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	client := tc.anonymous()
	token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust), needInput("主臥", "更衣室", store.NeedWant))
	tc.confirmNeeds(token, store.NeedsReply{}, http.StatusOK)
	cabinet := tc.needNamed(caseID, "大收納櫃").ID
	tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d", cabinet), needInput("客廳", "頂天收納櫃", store.NeedMust), http.StatusOK, nil)
	tc.setNeedStatus(tc.needNamed(caseID, "更衣室").ID, store.NeedStatusInput{Status: store.NeedSkipped, Reason: "坪數不夠"}, http.StatusOK)
	shown := client.shareView(token).Needs
	if shown.Awaiting || shown.Lines[0].Text != "大收納櫃" || shown.Lines[1].SkipReason != "坪數不夠" {
		t.Fatalf("the client sees %+v", shown)
	}
	if kinds := tc.progressTodoKinds(caseID); slices.Contains(kinds, todoNeeds) {
		t.Fatalf("progress todos = %v", kinds)
	}
	added := tc.confirmNeeds(token, store.NeedsReply{Added: []store.NeedAddition{{Space: "玄關", Text: "穿鞋椅", Priority: store.NeedWant}, {Space: "客廳", Text: "大收納櫃", Priority: store.NeedMust}}}, http.StatusOK)
	if added.Confirmed.Version != 2 || len(added.Confirmed.Lines) != 3 || added.Confirmed.Lines[0].Text != "大收納櫃" {
		t.Fatalf("adding while the designer edits = %+v", added.Confirmed)
	}
	if list := tc.needs(caseID); !list.Unsent || len(list.Needs) != 3 || list.Needs[0].Text != "頂天收納櫃" {
		t.Fatalf("the designer's list = %+v", list)
	}
	tc.markShareSent(token)
	if sent := client.shareView(token).Needs; !sent.Awaiting || sent.Lines[0].Text != "頂天收納櫃" || len(sent.Lines) != 3 {
		t.Fatalf("after sending = %+v", sent)
	}
}

func TestClientAsksForWhatTheDesignerJustAdded(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust))
	tc.addNeeds(caseID, needInput("陽台", "曬衣桿", store.NeedMust))
	confirmed := tc.confirmNeeds(token, store.NeedsReply{Added: []store.NeedAddition{{Space: "陽台", Text: "曬衣桿", Priority: store.NeedMust}}}, http.StatusOK)
	list := tc.needs(caseID)
	if len(confirmed.Confirmed.Lines) != 2 || len(list.Needs) != 2 || list.Awaiting || list.Unsent || !list.Needs[1].NeedsReview {
		t.Fatalf("confirmed = %+v, list = %+v", confirmed.Confirmed, list)
	}
}

func TestAListOpenedBeforeItWasMarkedSentCountsAsSent(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	outlet := tc.addOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭")).Outlets[0]
	var list store.OutletList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/share", caseID), nil, http.StatusOK, &list)
	if preview := tc.shareView(list.ShareToken).Outlets; !preview.Unsent || len(preview.Lines) != 1 {
		t.Fatalf("preview before the first send = %+v", preview)
	}
	if kinds := tc.progressTodoKinds(caseID); slices.Contains(kinds, todoOutlets) {
		t.Fatalf("progress todos before the first send = %v", kinds)
	}
	seen := tc.anonymous().shareView(list.ShareToken).Outlets
	if !seen.Awaiting || seen.Unsent || len(seen.Lines) != 1 {
		t.Fatalf("a copied link shows %+v", seen)
	}
	tc.editOutlet(outlet.ID, outletSpec("主臥", "雙插", 5, 60, "床頭"))
	if again := tc.anonymous().shareView(list.ShareToken).Outlets; again.Lines[0].Quantity != 2 {
		t.Fatalf("the client sees an edit nobody sent: %+v", again.Lines)
	}
}

func TestAnEmptiedListCanBeSent(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	var list store.OutletList
	tc.do(http.MethodDelete, fmt.Sprintf("/api/outlets/%d", tc.outlets(caseID).Outlets[0].ID), nil, http.StatusOK, &list)
	if !list.Unsent || !tc.anonymous().shareView(token).Outlets.Awaiting {
		t.Fatalf("emptied = %+v", list)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/share", caseID), nil, http.StatusOK, nil)
	tc.markShareSent(token)
	if shown := tc.anonymous().shareView(token).Outlets; shown.Awaiting || len(shown.Lines) != 0 {
		t.Fatalf("after sending the empty list = %+v", shown)
	}
	if list := tc.outlets(caseID); list.Unsent || list.Awaiting {
		t.Fatalf("the designer is told %+v", list)
	}
}

func TestElectricianIsHeldWhileTheDesignerEditsASentList(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	tc.confirmOutlets(token, store.OutletsReply{Added: []store.OutletAddition{{Space: "陽台", Purpose: "洗衣機"}}}, http.StatusOK)
	electrician := tc.crewLink(caseID, "水電")
	crew := tc.anonymous()
	settled := crew.shareView(electrician).Crew.Outlets
	if settled.ConfirmedAt == nil || settled.Revising || !settled.Lines[1].Checking {
		t.Fatalf("confirmed list = %+v", settled)
	}
	list := tc.outlets(caseID)
	tc.editOutlet(list.Outlets[1].ID, outletSpec("陽台", "單插", 1, 110, "洗衣機"))
	held := crew.shareView(electrician).Crew
	if !held.Outlets.Revising || held.Outlets.ConfirmedAt != nil || held.Outlets.Lines[1].Kind != "業主想加" || held.ContentUpdate != nil {
		t.Fatalf("while editing the electrician sees %+v, changes %+v", held.Outlets, held.ContentUpdate)
	}
	tc.markShareSent(token)
	if sent := crew.shareView(electrician).Crew; sent.Outlets.Revising || sent.Outlets.ConfirmedAt != nil || sent.Outlets.Lines[1].Kind != "單插" || sent.ContentUpdate == nil {
		t.Fatalf("after sending the electrician sees %+v, changes %+v", sent.Outlets, sent.ContentUpdate)
	}
}

func TestAnEditDoesNotStopWaitingForTheVersionTheClientStillSees(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust))
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 2 || summary.UnsentShares != 0 || summary.UnsentEdits != 0 {
		t.Fatalf("before editing = %+v", summary)
	}

	*tc.clock = tc.clock.AddDate(0, 0, 4)
	tc.editOutlet(tc.outlets(caseID).Outlets[0].ID, outletSpec("主臥", "雙插", 3, 60, "床頭"))
	summary := tc.listedCases()[caseID]
	if summary.ClientTodos != 2 || summary.UnsentShares != 1 || summary.UnsentEdits != 1 {
		t.Fatalf("after editing one of two: waiting %d, unsent %d, edits %d", summary.ClientTodos, summary.UnsentShares, summary.UnsentEdits)
	}
	if summary.OutletRemindsDue != 0 || summary.ClientRemindsDue != 1 {
		t.Fatalf("reminding about a version that is about to change: outlets %d, all %d", summary.OutletRemindsDue, summary.ClientRemindsDue)
	}
	if client := tc.progressTodoKinds(caseID); len(client) != summary.ClientTodos {
		t.Fatalf("the client has %v, the designer counts %d", client, summary.ClientTodos)
	}
	for _, todo := range tc.designerTodos(caseID) {
		if todo.Unsent || todo.WaitingDays != 4 || todo.Edited != (todo.Kind == todoOutlets) {
			t.Fatalf("designer todo = %+v", todo)
		}
	}
}

func TestAnEditAfterConfirmingIsUnsentButNotWaitingOnTheClient(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust))
	tc.confirmNeeds(token, store.NeedsReply{}, http.StatusOK)
	tc.addNeeds(caseID, needInput("陽台", "曬衣桿", store.NeedMust))
	summary := tc.listedCases()[caseID]
	if summary.ClientTodos != 0 || summary.UnsentShares != 1 || summary.UnsentEdits != 1 {
		t.Fatalf("summary = %+v", summary)
	}
	if todos := tc.designerTodos(caseID); len(todos) != 1 || !todos[0].Unsent || !todos[0].Edited || todos[0].Since != nil {
		t.Fatalf("designer todos = %+v", todos)
	}
}
