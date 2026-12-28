package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func needInput(space, text string, priority store.NeedPriority) store.NeedInput {
	return store.NeedInput{Space: space, Text: text, Priority: priority}
}

func (tc *testClient) needs(caseID int64) store.NeedList {
	tc.t.Helper()
	var list store.NeedList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/needs", caseID), nil, http.StatusOK, &list)
	return list
}

func (tc *testClient) addNeeds(caseID int64, inputs ...store.NeedInput) store.NeedList {
	tc.t.Helper()
	var list store.NeedList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/needs", caseID), store.NeedsInput{Needs: inputs}, http.StatusOK, &list)
	return list
}

func (tc *testClient) needNamed(caseID int64, text string) store.Need {
	tc.t.Helper()
	needs := tc.needs(caseID).Needs
	index := slices.IndexFunc(needs, func(need store.Need) bool { return need.Text == text })
	if index < 0 {
		tc.t.Fatalf("no need %q in %+v", text, needs)
	}
	return needs[index]
}

func (tc *testClient) shareNeeds(caseID int64) string {
	tc.t.Helper()
	var list store.NeedList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/needs/share", caseID), nil, http.StatusOK, &list)
	tc.markShareSent(list.ShareToken)
	return list.ShareToken
}

func (tc *testClient) sentNeeds(caseID int64, inputs ...store.NeedInput) string {
	tc.t.Helper()
	tc.addNeeds(caseID, inputs...)
	return tc.shareNeeds(caseID)
}

func (tc *testClient) setNeedStatus(id int64, input store.NeedStatusInput, wantStatus int) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d/status", id), input, wantStatus, nil)
}

func (tc *testClient) confirmNeeds(token string, reply store.NeedsReply, wantStatus int) *store.ClientNeeds {
	tc.t.Helper()
	if reply.Seen == "" {
		reply.Seen = tc.anonymous().shareView(token).Needs.Seen
	}
	var view shareView
	if wantStatus != http.StatusOK {
		tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/needs-confirm", confirmNeedsRequest{Name: "王太太", NeedsReply: reply}, wantStatus, nil)
		return nil
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/needs-confirm", confirmNeedsRequest{Name: "王太太", NeedsReply: reply}, wantStatus, &view)
	return view.Needs
}

func (tc *testClient) seedConfirmedNeeds(caseID int64) {
	tc.t.Helper()
	token := tc.sentNeeds(caseID, needInput("廚房", "洗碗機", store.NeedMust), needInput("主臥", "更衣室", store.NeedWant))
	tc.confirmNeeds(token, store.NeedsReply{Added: []store.NeedAddition{{Space: "陽台", Text: "曬衣桿", Priority: store.NeedMust}}}, http.StatusOK)
	tc.setNeedStatus(tc.needNamed(caseID, "更衣室").ID, store.NeedStatusInput{Status: store.NeedSkipped, Reason: "預算先留給廚房"}, http.StatusOK)
}

func newNeedsCase(t *testing.T) (*testClient, int64) {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	return tc, tc.newCase("王宅")
}

func TestAddingNeedsSkipsOnesAlreadyListed(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	imported := store.NeedInput{Space: "廚房", Text: "常開伙", Priority: store.NeedMust, SourceKey: "intake:cooking"}
	tc.addNeeds(caseID, imported, needInput("", "大量收納", store.NeedWant))
	renamed := tc.needNamed(caseID, "常開伙")
	tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d", renamed.ID), needInput("廚房", "常開伙，要抽油煙機", store.NeedMust), http.StatusOK, nil)

	list := tc.addNeeds(caseID, imported, needInput("全室", "大量 收納", store.NeedMust), needInput("客廳", "大量收納", store.NeedMust), needInput("客廳", "大量收納", store.NeedMust))
	got := []string{}
	for _, need := range list.Needs {
		got = append(got, need.Space+" "+need.Text)
	}
	want := []string{"廚房 常開伙，要抽油煙機", "全室 大量收納", "客廳 大量收納"}
	if !slices.Equal(got, want) || !list.Awaiting {
		t.Fatalf("needs = %v, awaiting %v, want %v", got, list.Awaiting, want)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d", list.Needs[2].ID), needInput("全室", "大量收納", store.NeedMust), http.StatusBadRequest, nil)
}

func TestNeedInputLimits(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	path := fmt.Sprintf("/api/cases/%d/needs", caseID)
	for name, input := range map[string]store.NeedInput{
		"empty text":       needInput("客廳", " ", store.NeedMust),
		"long text":        needInput("客廳", strings.Repeat("長", 201), store.NeedMust),
		"long space":       needInput(strings.Repeat("長", 21), "收納", store.NeedMust),
		"unknown priority": needInput("客廳", "收納", "maybe"),
	} {
		t.Run(name, func(t *testing.T) {
			tc.do(http.MethodPost, path, store.NeedsInput{Needs: []store.NeedInput{input}}, http.StatusBadRequest, nil)
		})
	}
	tc.do(http.MethodPost, path, store.NeedsInput{}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path+"/share", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, "/api/cases/999999/needs", nil, http.StatusNotFound, nil)
	need := tc.addNeeds(caseID, needInput("客廳", "收納", store.NeedMust)).Needs[0]
	tc.setNeedStatus(need.ID, store.NeedStatusInput{Status: store.NeedSkipped}, http.StatusBadRequest)
	tc.setNeedStatus(need.ID, store.NeedStatusInput{Status: "done"}, http.StatusBadRequest)
	tc.setNeedStatus(999999, store.NeedStatusInput{Status: store.NeedPlanned}, http.StatusNotFound)

	many := []store.NeedInput{}
	for i := range 150 {
		many = append(many, needInput("客廳", fmt.Sprintf("需求 %d", i), store.NeedWant))
	}
	tc.do(http.MethodPost, path, store.NeedsInput{Needs: many}, http.StatusBadRequest, nil)
	if got := len(tc.needs(caseID).Needs); got != 1 {
		t.Fatalf("%d needs after a refused batch, want 1", got)
	}
}

func TestClientConfirmsNeedsWithNotesAndAdditions(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust), needInput("主臥", "更衣室", store.NeedWant))
	before := tc.shareView(token)
	if before.Kind != store.ShareNeeds || !before.Needs.Awaiting || before.Needs.Confirmed != nil || len(before.Needs.Lines) != 2 {
		t.Fatalf("client view before confirming = %+v", before.Needs)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 1 || summary.UnsentShares != 0 || summary.NeedsToReview != 0 {
		t.Fatalf("summary while waiting = %+v", summary)
	}

	confirmed := tc.confirmNeeds(token, store.NeedsReply{Seen: before.Needs.Seen,
		Notes: []store.ListNoteInput{{ID: before.Needs.Lines[0].ID, Note: " 要放吸塵器 "}, {ID: before.Needs.Lines[1].ID}},
		Added: []store.NeedAddition{{Space: "陽台", Text: "曬衣桿", Priority: store.NeedMust}, {Space: "客廳", Text: "大收納櫃", Priority: store.NeedMust}},
	}, http.StatusOK)
	if confirmed.Awaiting || confirmed.Confirmed == nil || confirmed.Confirmed.Version != 1 || confirmed.Confirmed.ConfirmedBy != "王太太" ||
		len(confirmed.Confirmed.Lines) != 3 || confirmed.Confirmed.Lines[0].Note != "要放吸塵器" || !confirmed.Confirmed.Lines[2].AddedByClient {
		t.Fatalf("confirmed = %+v", confirmed.Confirmed)
	}

	summary := tc.listedCases()[caseID]
	if summary.ClientTodos != 0 || summary.NeedsToReview != 2 || summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary after confirming = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityNeedsConfirmed || activity[0].Title != "需求清單第 1 版" || activity[0].By != "王太太" {
		t.Fatalf("activity = %+v", activity)
	}
	progress := tc.anonymous().shareView(tc.progressToken(caseID))
	if progress.Progress.Needs == nil || progress.Progress.Needs.Title != "需求清單 第 1 版" || progress.Progress.Needs.Token != token || progress.Progress.Summary.NeedsToReview != 0 {
		t.Fatalf("progress needs document = %+v", progress.Progress.Needs)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/needs/reviewed", caseID), nil, http.StatusOK, nil)
	if left := tc.listedCases()[caseID].NeedsToReview; left != 0 {
		t.Fatalf("%d needs still to review", left)
	}
	tc.confirmNeeds(token, store.NeedsReply{}, http.StatusConflict)
	again := tc.confirmNeeds(token, store.NeedsReply{Added: []store.NeedAddition{{Space: "玄關", Text: "穿鞋椅", Priority: store.NeedWant}}}, http.StatusOK)
	if again.Confirmed.Version != 2 || len(again.Lines) != 4 {
		t.Fatalf("adding to a confirmed list = %+v", again)
	}
}

func TestNeedsChangedAfterTheClientLookedAreNotConfirmed(t *testing.T) {
	t.Parallel()
	for name, tt := range map[string]struct {
		change  func(tc *testClient, caseID, needID int64)
		refused bool
	}{
		"nothing": {func(*testClient, int64, int64) {}, false},
		"designer-only status": {func(tc *testClient, _, needID int64) {
			tc.setNeedStatus(needID, store.NeedStatusInput{Status: store.NeedPlanned}, http.StatusOK)
		}, false},
		"left out with a reason": {func(tc *testClient, _, needID int64) {
			tc.setNeedStatus(needID, store.NeedStatusInput{Status: store.NeedSkipped, Reason: "坪數不夠"}, http.StatusOK)
		}, true},
		"text": {func(tc *testClient, _, needID int64) {
			tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d", needID), needInput("客廳", "小收納櫃", store.NeedMust), http.StatusOK, nil)
		}, true},
		"priority": {func(tc *testClient, _, needID int64) {
			tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d", needID), needInput("客廳", "大收納櫃", store.NeedIfBudget), http.StatusOK, nil)
		}, true},
		"one more": {func(tc *testClient, caseID, _ int64) {
			tc.addNeeds(caseID, needInput("廚房", "洗碗機", store.NeedMust))
		}, true},
		"one less": {func(tc *testClient, _, needID int64) {
			tc.do(http.MethodDelete, fmt.Sprintf("/api/needs/%d", needID), nil, http.StatusOK, nil)
		}, true},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newNeedsCase(t)
			token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust), needInput("主臥", "更衣室", store.NeedWant))
			seen := tc.shareView(token).Needs
			tt.change(tc, caseID, seen.Lines[0].ID)
			tc.markShareSent(token)
			reply := store.NeedsReply{Seen: seen.Seen, Added: []store.NeedAddition{{Space: "陽台", Text: "曬衣桿", Priority: store.NeedMust}}}
			if !tt.refused {
				tc.confirmNeeds(token, reply, http.StatusOK)
				return
			}
			tc.confirmNeeds(token, reply, http.StatusConflict)
			list := tc.needs(caseID)
			if len(list.Confirmations) != 0 || slices.ContainsFunc(list.Needs, func(need store.Need) bool { return need.AddedByClient }) {
				t.Fatalf("a refused confirmation still saved something: %+v", list)
			}
		})
	}
}

func TestConfirmingNeedsChecksTheRequest(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust))
	shown := tc.shareView(token).Needs
	client := tc.anonymous()
	path := "/api/share/" + token + "/needs-confirm"
	client.do(http.MethodPost, path, confirmNeedsRequest{Name: "王太太"}, http.StatusConflict, nil)
	client.do(http.MethodPost, path, confirmNeedsRequest{NeedsReply: store.NeedsReply{Seen: shown.Seen}}, http.StatusBadRequest, nil)
	tooMany := make([]store.NeedAddition, 21)
	for i := range tooMany {
		tooMany[i] = store.NeedAddition{Space: "客廳", Text: fmt.Sprintf("需求 %d", i), Priority: store.NeedMust}
	}
	tc.confirmNeeds(token, store.NeedsReply{Added: tooMany}, http.StatusBadRequest)
	tc.confirmNeeds(token, store.NeedsReply{Added: []store.NeedAddition{{Space: "客廳", Text: strings.Repeat("長", 201), Priority: store.NeedMust}}}, http.StatusBadRequest)
	tc.confirmNeeds(token, store.NeedsReply{Notes: []store.ListNoteInput{{ID: shown.Lines[0].ID, Note: strings.Repeat("長", 201)}}}, http.StatusBadRequest)
	tc.confirmNeeds(token, store.NeedsReply{Notes: []store.ListNoteInput{{ID: 999999, Note: "別案的需求"}}}, http.StatusConflict)
	tc.do(http.MethodPost, "/api/share/"+tc.progressToken(caseID)+"/needs-confirm", confirmNeedsRequest{Name: "王太太", NeedsReply: store.NeedsReply{Seen: shown.Seen}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", confirmRequest{Name: "王太太"}, http.StatusBadRequest, nil)
	if list := tc.needs(caseID); len(list.Confirmations) != 0 || len(list.Needs) != 1 {
		t.Fatalf("refused requests changed the list: %+v", list)
	}
}

func TestEditingConfirmedNeedsNeedsAnotherConfirmation(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust))
	tc.confirmNeeds(token, store.NeedsReply{}, http.StatusOK)
	need := tc.needNamed(caseID, "大收納櫃")

	tc.setNeedStatus(need.ID, store.NeedStatusInput{Status: store.NeedSkipped, Reason: "坪數不夠"}, http.StatusOK)
	if list := tc.needs(caseID); list.Awaiting {
		t.Fatal("leaving a need out must not ask the client to confirm again")
	}

	edit := func(text string) store.NeedList {
		var list store.NeedList
		tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d", need.ID), needInput("客廳", text, store.NeedMust), http.StatusOK, &list)
		return list
	}
	if list := edit("頂天收納櫃"); !list.Awaiting || list.SentAt != nil || list.Confirmations[0].Lines[0].Text != "大收納櫃" {
		t.Fatalf("after editing = %+v", list)
	}
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 1 || summary.ClientTodos != 0 {
		t.Fatalf("an edited list should wait to be sent again: %+v", summary)
	}
	if list := edit("大收納櫃"); list.Awaiting {
		t.Fatal("undoing the edit should leave the confirmation standing")
	}
	edit("頂天收納櫃")
	if again := tc.shareNeeds(caseID); again != token {
		t.Fatalf("sending again made a new link %s, want %s", again, token)
	}
	tc.markShareSent(token)
	view := tc.shareView(token).Needs
	if !view.Awaiting || view.Confirmed.Version != 1 || view.Confirmed.Lines[0].Text != "大收納櫃" || view.Lines[0].Text != "頂天收納櫃" {
		t.Fatalf("client view of the change = %+v", view)
	}
	if confirmed := tc.confirmNeeds(token, store.NeedsReply{}, http.StatusOK); confirmed.Confirmed.Version != 2 {
		t.Fatalf("second confirmation = %+v", confirmed.Confirmed)
	}
	if versions := tc.needs(caseID).Confirmations; len(versions) != 2 || versions[1].Lines[0].Text != "大收納櫃" {
		t.Fatalf("the first confirmed version must stay as it was: %+v", versions)
	}
}

func TestUnansweredNeedsAreDueAReminder(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	remind := func(wantStatus int) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/needs/reminded", caseID), nil, wantStatus, nil)
	}
	remind(http.StatusConflict)
	token := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust))
	if due := tc.listedCases()[caseID].ClientRemindsDue; due != 0 {
		t.Fatalf("%d reminders due on the day it was sent", due)
	}
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	if due := tc.listedCases()[caseID].ClientRemindsDue; due != 1 {
		t.Fatalf("%d reminders due after three days, want 1", due)
	}
	var todos []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if len(todos) != 1 || todos[0].Kind != todoNeeds || todos[0].WaitingDays != 3 || todos[0].Token != token {
		t.Fatalf("client todos = %+v", todos)
	}
	remind(http.StatusOK)
	if due := tc.listedCases()[caseID].ClientRemindsDue; due != 0 {
		t.Fatalf("%d reminders due right after reminding", due)
	}
	tc.confirmNeeds(token, store.NeedsReply{}, http.StatusOK)
	remind(http.StatusConflict)
}

func TestNeedsOfferIntakeAnswersAndMeasuredRooms(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseFromIntake("林宅", store.IntakeHouseResale, 28)
	room := func(name string) store.MeasurementInput {
		return store.MeasurementInput{Name: name, LengthCm: 300, WidthCm: 300}
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), measurementsRequest{Items: []store.MeasurementInput{room("主臥"), room("和室"), room("主臥")}}, http.StatusOK, nil)
	list := tc.needs(caseID)
	if !slices.Equal(list.Rooms, []string{"主臥", "和室"}) || list.Intake.Spaces != intakeAnswers().Spaces || len(list.Needs) != 0 || list.Awaiting {
		t.Fatalf("needs of a new case = %+v", list)
	}
	other := tc.needs(tc.newCase("陳宅"))
	if len(other.Rooms) != 0 || other.Intake.Spaces != "" || other.ShareToken != "" {
		t.Fatalf("needs without an intake = %+v", other)
	}
}

func TestNeedsAreExportedAndDeletedWithTheCase(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	tc.seedConfirmedNeeds(caseID)
	var export struct {
		Needs             []store.Need             `json:"needs"`
		NeedConfirmations []store.NeedConfirmation `json:"needConfirmations"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Needs) != 3 || len(export.NeedConfirmations) != 1 {
		t.Fatalf("export = %+v", export)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/needs", caseID), nil, http.StatusNotFound, nil)
}

func TestFactsAboutTheHomeAreSharedButNeverPlanned(t *testing.T) {
	t.Parallel()
	tc, caseID := newNeedsCase(t)
	token := tc.sentNeeds(caseID, needInput("全室", "家裡有養貓", store.NeedFact), needInput("客廳", "貓跳台", store.NeedMust))
	cat, tower := tc.needNamed(caseID, "家裡有養貓"), tc.needNamed(caseID, "貓跳台")
	tc.setNeedStatus(cat.ID, store.NeedStatusInput{Status: store.NeedPlanned}, http.StatusConflict)
	view := tc.anonymous().shareView(token)
	if len(view.Needs.Lines) != 2 || view.Needs.Lines[0].Priority != store.NeedFact {
		t.Fatalf("client sees %+v", view.Needs)
	}
	tc.confirmNeeds(token, store.NeedsReply{Seen: view.Needs.Seen, Added: []store.NeedAddition{{Text: "有養狗", Priority: store.NeedFact}}}, http.StatusBadRequest)

	tc.setNeedStatus(tower.ID, store.NeedStatusInput{Status: store.NeedSkipped, Reason: "太佔空間"}, http.StatusOK)
	tc.do(http.MethodPut, fmt.Sprintf("/api/needs/%d", tower.ID), needInput("客廳", "已經有貓跳台", store.NeedFact), http.StatusOK, nil)
	if fact := tc.needNamed(caseID, "已經有貓跳台"); fact.Status != store.NeedOpen || fact.SkipReason != "" {
		t.Fatalf("a need turned into a fact = %+v", fact)
	}
}

func TestNeedsListBringsWhatWasWrittenWhenTheCaseWasMade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	if list := tc.needs(caseID); list.CaseNotes != "" {
		t.Fatalf("notes = %q", list.CaseNotes)
	}
	tc.updateCase(caseID, func(input *store.CaseInput) { input.Notes = "常下廚\n想要大餐桌、\"很多\"收納" })
	if list := tc.needs(caseID); list.CaseNotes != "常下廚\n想要大餐桌、\"很多\"收納" {
		t.Fatalf("notes = %q", list.CaseNotes)
	}
	first := needInput("餐廳", "大餐桌", store.NeedWant)
	first.SourceKey = "case:想要大餐桌"
	reworded := first
	reworded.Text = "六人大餐桌"
	tc.addNeeds(caseID, first)
	tc.addNeeds(caseID, reworded)
	if list := tc.needs(caseID); len(list.Needs) != 1 || list.Needs[0].Text != "大餐桌" {
		t.Fatalf("tapping twice made %+v", list.Needs)
	}
	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+tc.shareNeeds(caseID), nil, http.StatusOK, &raw)
	if strings.Contains(string(raw), "常下廚") {
		t.Fatal("the client link shows the case notes")
	}
}
