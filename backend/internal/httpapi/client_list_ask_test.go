package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) askCabinetsChange(token, message string, reply store.CabinetsReply, wantStatus int) *store.ClientCabinets {
	tc.t.Helper()
	if reply.Seen == "" {
		reply.Seen = tc.anonymous().shareView(token).Cabinets.Seen
	}
	var view shareView
	target := any(&view)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/cabinets-ask-change", askCabinetsChangeRequest{Message: message, confirmCabinetsRequest: confirmCabinetsRequest{Name: "王媽媽", CabinetsReply: reply}}, wantStatus, target)
	return view.Cabinets
}

func (tc *testClient) activityKinds() []store.ActivityKind {
	tc.t.Helper()
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	kinds := []store.ActivityKind{}
	for _, activity := range activities {
		kinds = append(kinds, activity.Kind)
	}
	return kinds
}

func TestAskingForAChangeDoesNotConfirm(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	carpenter := tc.crewLink(caseID, "系統家具")
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120), cabinetSpec("主臥", "衣櫃", 240))
	shown := tc.anonymous().shareView(token).Cabinets
	wardrobe := shown.Lines[1].ID

	tc.askCabinetsChange(token, "  ", store.CabinetsReply{}, http.StatusBadRequest)
	asked := tc.askCabinetsChange(token, "先不要做", store.CabinetsReply{Notes: []store.ListNoteInput{{ID: wardrobe, Note: "放不下，要窄一點"}}}, http.StatusOK)
	if asked.Confirmed != nil || !asked.Awaiting || asked.Ask == nil || asked.Ask.Answered || asked.Ask.AskedBy != "王媽媽" || asked.Ask.Message != "先不要做" || !slices.Equal(asked.Ask.LineIDs, []int64{wardrobe}) {
		t.Fatalf("after asking the client sees %+v, ask %+v", asked, asked.Ask)
	}
	tc.confirmCabinets(token, store.CabinetsReply{Seen: shown.Seen}, http.StatusConflict)

	list := tc.cabinets(caseID)
	if len(list.Confirmations) != 0 || !list.Awaiting || list.Unsent || list.Ask == nil || list.Ask.Lines[1].ClientNote != "放不下，要窄一點" || !list.Cabinets[1].NeedsReview {
		t.Fatalf("the designer sees %+v, ask %+v", list, list.Ask)
	}
	summary := tc.listedCases()[caseID]
	if !slices.Equal(summary.ListsAsked, []store.ShareKind{store.ShareCabinets}) || summary.CabinetsToReview != 0 || summary.ClientTodos != 0 || summary.UnsentShares != 0 {
		t.Fatalf("summary = %+v", summary)
	}
	if todos := tc.designerTodos(caseID); len(todos) != 0 {
		t.Fatalf("still waiting for the client: %+v", todos)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/cabinets/reminded", caseID), nil, http.StatusConflict, nil)
	progress := tc.anonymous().shareView(tc.progressToken(caseID)).Progress
	if len(progress.Todos) != 1 || !progress.Todos[0].Asked {
		t.Fatalf("progress todos = %+v", progress.Todos)
	}
	if kinds := tc.activityKinds(); !slices.Contains(kinds, "cabinets_change_asked") || slices.Contains(kinds, store.ActivityCabinetsConfirmed) {
		t.Fatalf("activity = %v", kinds)
	}
	if crew := tc.anonymous().shareView(carpenter).Crew.Cabinets; crew.ConfirmedAt != nil || !crew.Revising || len(crew.Lines) != 0 {
		t.Fatalf("the crew sees %+v", crew)
	}

	again := tc.askCabinetsChange(token, "門板也要換", store.CabinetsReply{Notes: []store.ListNoteInput{{ID: shown.Lines[0].ID, Note: "太深"}}}, http.StatusOK)
	if again.Ask.Message != "先不要做\n門板也要換" || len(again.Ask.LineIDs) != 2 {
		t.Fatalf("a second ask before the designer answers = %+v", again.Ask)
	}

	tc.editCabinet(wardrobe, cabinetSpec("主臥", "衣櫃", 200))
	if editing := tc.cabinets(caseID); editing.Ask == nil || editing.Ask.Answered || !editing.Unsent {
		t.Fatalf("while editing = %+v", editing)
	}
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.ListsAsked, []store.ShareKind{store.ShareCabinets}) || summary.UnsentShares != 0 {
		t.Fatalf("while editing summary = %+v", summary)
	}
	tc.markShareSent(token)
	answered := tc.anonymous().shareView(token).Cabinets
	if answered.Ask == nil || !answered.Ask.Answered || !answered.Awaiting || *answered.Ask.Lines[1].WidthCm != 240 || *answered.Lines[1].WidthCm != 200 {
		t.Fatalf("after the new version the client sees %+v, ask %+v", answered, answered.Ask)
	}
	if summary := tc.listedCases()[caseID]; len(summary.ListsAsked) != 0 || summary.ClientTodos != 1 {
		t.Fatalf("after sending summary = %+v", summary)
	}
	confirmed := tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	if confirmed.Ask != nil || confirmed.Awaiting || confirmed.Confirmed.Version != 1 || *confirmed.Confirmed.Lines[1].WidthCm != 200 {
		t.Fatalf("confirmed = %+v", confirmed)
	}
}

func TestAskingAfterConfirmingHoldsTheCrewAtTheConfirmedVersion(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	carpenter := tc.crewLink(caseID, "系統家具")
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	tc.askCabinetsChange(token, "鞋子放不下", store.CabinetsReply{}, http.StatusOK)
	crew := func() *store.CrewCabinets { return tc.anonymous().shareView(carpenter).Crew.Cabinets }
	if held := crew(); !held.Revising || held.Version != 1 || *held.Lines[0].WidthCm != 120 {
		t.Fatalf("the crew sees %+v", held)
	}
	if _, body := tc.anonymous().shareGet("/api/share/" + carpenter); strings.Contains(body, "鞋子放不下") || strings.Contains(body, "王媽媽") {
		t.Fatalf("the crew reads the client's words: %s", body)
	}
	tc.markShareSent(token)
	if resent := tc.anonymous().shareView(token).Cabinets; !resent.Awaiting || !resent.Ask.Answered {
		t.Fatalf("sent back without a change = %+v", resent)
	}
	if held := crew(); !held.Revising {
		t.Fatalf("the client has not agreed again, but the crew may cut: %+v", held)
	}
	if again := tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK); again.Confirmed.Version != 2 || again.Ask != nil {
		t.Fatalf("agreed again = %+v", again)
	}
	if free := crew(); free.Revising || free.Version != 2 {
		t.Fatalf("after agreeing again the crew sees %+v", free)
	}
}

func TestChangingTheirMindConfirmsTheSameList(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.askCabinetsChange(token, "鞋子放不下", store.CabinetsReply{}, http.StatusOK)
	if confirmed := tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK); confirmed.Confirmed == nil || confirmed.Ask != nil {
		t.Fatalf("confirmed = %+v", confirmed)
	}
	if summary := tc.listedCases()[caseID]; len(summary.ListsAsked) != 0 {
		t.Fatalf("summary = %+v", summary)
	}
}

func TestOutletsAndNeedsCanBeSentBackToo(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	electrician := tc.crewLink(caseID, "水電")
	outlets := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	needs := tc.sentNeeds(caseID, needInput("客廳", "大收納櫃", store.NeedMust))
	ask := func(token, path string, wantStatus int) {
		var view shareView
		tc.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		seen := ""
		if view.Outlets != nil {
			seen = view.Outlets.Seen
		} else if view.Needs != nil {
			seen = view.Needs.Seen
		}
		tc.anonymous().do(http.MethodPost, "/api/share/"+token+path, map[string]any{"name": "王媽媽", "seen": seen, "message": "位置不對"}, wantStatus, nil)
	}
	ask(needs, "/outlets-ask-change", http.StatusBadRequest)
	ask(outlets, "/outlets-ask-change", http.StatusOK)
	ask(needs, "/needs-ask-change", http.StatusOK)
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.ListsAsked, []store.ShareKind{store.ShareNeeds, store.ShareOutlets}) {
		t.Fatalf("summary = %+v", summary)
	}
	if list := tc.outlets(caseID); list.Ask == nil || list.Ask.Message != "位置不對" {
		t.Fatalf("outlets = %+v", list)
	}
	if list := tc.needs(caseID); list.Ask == nil {
		t.Fatalf("needs = %+v", list)
	}
	if crew := tc.anonymous().shareView(electrician).Crew.Outlets; !crew.Revising || crew.ConfirmedAt != nil {
		t.Fatalf("the electrician sees %+v", crew)
	}
}

func TestReadinessSaysTheClientAskedForAChange(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "系統櫃", CrewName: "阿木", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	tc.askCabinetsChange(token, "鞋子放不下", store.CabinetsReply{}, http.StatusOK)
	summary := tc.listedCases()[caseID]
	if len(summary.CrewReadiness) != 1 {
		t.Fatalf("readiness = %+v", summary.CrewReadiness)
	}
	gaps := summary.CrewReadiness[0].Gaps
	if index := slices.IndexFunc(gaps, func(gap store.ReadinessGap) bool { return gap.Kind == store.GapCabinets }); index < 0 || !gaps[index].Asked {
		t.Fatalf("gaps = %+v", gaps)
	}
	var final store.FinalDesign
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/final-design", caseID), nil, http.StatusOK, &final)
	if !strings.Contains(fmt.Sprintf("%+v", final), "Asked:true") {
		t.Fatalf("final design = %+v", final)
	}
}
