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

func (tc *testClient) drawingViews(caseID int64) caseDrawingViews {
	tc.t.Helper()
	var views caseDrawingViews
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/drawing-views", caseID), nil, http.StatusOK, &views)
	return views
}

func (tc *testClient) sharedCrew(token string) *shareCrew {
	tc.t.Helper()
	var view shareView
	tc.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view.Crew
}

func (views caseDrawingViews) stateOf(assignmentID int64) string {
	for _, crew := range views.Crews {
		if crew.AssignmentID == assignmentID {
			return string(crew.State)
		}
	}
	return ""
}

func (tc *testClient) newDrawingVersion(caseID int64, drawing store.CaseDocument, fields map[string]string) store.CaseDocument {
	tc.t.Helper()
	fields["groupId"] = fmt.Sprint(drawing.GroupID)
	*tc.clock = tc.clock.Add(time.Hour)
	version := tc.uploadDocument(caseID, fields, "application/pdf", "%PDF-1.4 "+fields["note"], http.StatusCreated)
	*tc.clock = tc.clock.Add(time.Hour)
	return version
}

func TestCrewConfirmsAChangedDrawingAndTheDesignerSeesWhoHasNot(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	soon := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-24", EndsOn: "2026-12-26"})
	working := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電工程", CrewName: "阿電", StartsOn: "2026-12-19", EndsOn: "2026-12-26"})
	unopened := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿新", StartsOn: "2026-12-25", EndsOn: "2026-12-26"})
	carpenter := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-20", EndsOn: "2026-12-26"})
	finished := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿完", StartsOn: "2026-12-10", EndsOn: "2026-12-12"})
	first := tc.uploadDocument(caseID, map[string]string{"title": "配電圖", "category": "drawing", "trades": "水電"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	*tc.clock = tc.clock.Add(time.Hour)
	soonToken, workingToken, unopenedToken, carpenterToken, finishedToken := tc.assignmentLink(soon), tc.assignmentLink(working), tc.assignmentLink(unopened), tc.assignmentLink(carpenter), tc.assignmentLink(finished)
	for _, token := range []string{soonToken, workingToken, carpenterToken, finishedToken} {
		if shown := crew.sharedCrew(token); len(shown.Updates) != 0 {
			t.Fatalf("a first version is not a change: %+v", shown.Updates)
		}
	}
	crew.do(http.MethodPost, "/api/share/"+finishedToken+"/done", map[string]any{"name": "阿完"}, http.StatusOK, nil)

	second := tc.newDrawingVersion(caseID, first, map[string]string{"note": "廚房插座右移", "revisionTrades": "水電"})
	if !second.NeedsCrewCheck || !slices.Equal(second.RevisionTrades, []string{"水電"}) {
		t.Fatalf("uploaded = %+v", second)
	}
	views := tc.drawingViews(caseID)
	for id, want := range map[int64]string{soon: "waiting", working: "waiting", unopened: "unopened", carpenter: "", finished: ""} {
		if got := views.stateOf(id); got != want {
			t.Errorf("crew %d is %q, want %q", id, got, want)
		}
	}
	if unseen := tc.listedCases()[caseID].UnseenDrawings; len(unseen) != 2 || unseen[0].AssignmentID != working || unseen[1].AssignmentID != soon || unseen[0].Title != "配電圖" || unseen[0].Version != 2 {
		t.Fatalf("unseen = %+v", unseen)
	}
	for _, readiness := range tc.crewReadiness(caseID) {
		hasGap := slices.ContainsFunc(readiness.Gaps, func(gap store.ReadinessGap) bool {
			return gap.Kind == store.GapDrawingUpdate && gap.ID == second.ID && gap.Names[0] == "配電圖 第 2 版"
		})
		if hasGap != (readiness.AssignmentID == soon) {
			t.Fatalf("readiness = %+v", readiness)
		}
	}
	for _, token := range []string{carpenterToken, finishedToken, unopenedToken} {
		if shown := crew.sharedCrew(token); len(shown.Updates) != 0 {
			t.Fatalf("this crew has nothing to confirm: %+v", shown.Updates)
		}
	}
	if state := tc.drawingViews(caseID).stateOf(unopened); state != "seen" {
		t.Fatalf("a crew that first opens the newest version has seen it: %q", state)
	}

	updates := crew.sharedCrew(soonToken).Updates
	if len(updates) != 1 || updates[0].DocumentID != second.ID || updates[0].Title != "配電圖" || len(updates[0].Changes) != 1 || updates[0].Changes[0].Note != "廚房插座右移" || updates[0].Previous == nil || updates[0].Previous.DocumentID != first.ID {
		t.Fatalf("updates = %+v", updates)
	}
	oldFile := func(token string) string { return fmt.Sprintf("/api/share/%s/documents/%d", token, first.ID) }
	if file := crew.raw(http.MethodGet, oldFile(soonToken)); file.StatusCode != http.StatusOK || string(file.Body) != "%PDF-1.4 v1" {
		t.Fatalf("previous version = %d %q", file.StatusCode, file.Body)
	}
	crew.do(http.MethodGet, oldFile(carpenterToken), nil, http.StatusNotFound, nil)

	path := "/api/share/" + soonToken + "/drawing-views"
	crew.do(http.MethodPost, path, store.DrawingViewInput{Name: " ", DocumentID: second.ID}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, store.DrawingViewInput{Name: "小明", DocumentID: first.ID}, http.StatusConflict, nil)
	crew.do(http.MethodPost, path, store.DrawingViewInput{Name: "小明", DocumentID: 999}, http.StatusNotFound, nil)
	crew.do(http.MethodPost, "/api/share/"+carpenterToken+"/drawing-views", store.DrawingViewInput{Name: "阿木", DocumentID: second.ID}, http.StatusConflict, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", first.ID), nil, http.StatusNoContent, nil)
	var view shareView
	for _, name := range []string{"小明", "第二次按"} {
		crew.do(http.MethodPost, path, store.DrawingViewInput{Name: name, DocumentID: second.ID}, http.StatusOK, &view)
	}
	if len(view.Crew.Updates) != 0 || len(view.Crew.DrawingViews) != 1 || view.Crew.DrawingViews[0].By != "小明" || view.Crew.DrawingViews[0].DocumentID != second.ID {
		t.Fatalf("after confirming = %+v %+v", view.Crew.Updates, view.Crew.DrawingViews)
	}
	views = tc.drawingViews(caseID)
	if len(views.Views) != 1 || views.Views[0].By != "小明" || views.Views[0].Version != 2 || views.Views[0].Trade != "水電" || views.Views[0].CrewName != "阿明" || !views.Views[0].At.Equal(*tc.clock) || views.stateOf(soon) != "seen" {
		t.Fatalf("views = %+v", views)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", second.ID), nil, http.StatusConflict, nil)

	tc.newDrawingVersion(caseID, first, map[string]string{"note": "只換圖框", "affectsCrews": "false"})
	if state := tc.drawingViews(caseID).stateOf(soon); state != "seen" {
		t.Fatalf("a version that affects nobody asks nobody: %q", state)
	}
	tc.newDrawingVersion(caseID, first, map[string]string{"note": "弱電箱移位"})
	if state := tc.drawingViews(caseID).stateOf(carpenter); state != "waiting" {
		t.Fatalf("a change without trades goes to everyone still working: %q", state)
	}
	updates = crew.sharedCrew(workingToken).Updates
	if len(updates) != 1 || len(updates[0].Changes) != 2 || updates[0].Changes[0].Note != "弱電箱移位" || updates[0].Changes[1].Note != "廚房插座右移" {
		t.Fatalf("a crew two changes behind reads both, without the one that affects nobody: %+v", updates)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", soon), nil, http.StatusNoContent, nil)
	if kept := tc.drawingViews(caseID).Views; len(kept) != 1 || kept[0].CrewName != "阿明" || kept[0].AssignmentID != 0 {
		t.Fatalf("the record outlives the schedule row: %+v", kept)
	}
	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.DrawingViews) != 1 || export.DrawingViews[0].By != "小明" {
		t.Fatalf("export = %+v", export.DrawingViews)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if archived := tc.archivedSummary(caseID); archived.UnseenDrawings != nil {
		t.Fatalf("archived case reminds: %+v", archived.UnseenDrawings)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
}

func TestNewVersionAddsItsTradesToATaggedDrawingOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	upload := func(fields map[string]string) store.CaseDocument {
		return tc.uploadDocument(caseID, fields, "application/pdf", "%PDF-1.4", http.StatusCreated)
	}
	tagged := upload(map[string]string{"title": "配電圖", "category": "drawing", "trades": "水電"})
	plain := upload(map[string]string{"title": "平面圖", "category": "drawing"})
	contract := upload(map[string]string{"title": "合約", "category": "contract"})
	if second := tc.newDrawingVersion(caseID, tagged, map[string]string{"revisionTrades": "弱電"}); !slices.Equal(second.Trades, []string{"水電", "弱電"}) || !slices.Equal(tc.caseDocument(caseID, tagged.ID).Trades, second.Trades) {
		t.Fatalf("tags = %v", second.Trades)
	}
	if second := tc.newDrawingVersion(caseID, plain, map[string]string{"revisionTrades": "弱電"}); len(second.Trades) != 0 {
		t.Fatalf("a drawing for everyone stays for everyone: %v", second.Trades)
	}
	if second := tc.newDrawingVersion(caseID, contract, map[string]string{}); second.NeedsCrewCheck {
		t.Fatal("a contract is never checked by crews")
	}
	late := tc.newDrawingVersion(caseID, plain, map[string]string{})
	if retagged := tc.tagDrawing(late.ID, http.StatusOK, "木作"); !slices.Equal(retagged.RevisionTrades, []string{"木作"}) {
		t.Fatalf("tagging after upload narrows the check: %v", retagged.RevisionTrades)
	}
}

func TestClientSeesWhatChangedAndTheVersionTheySignedBefore(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	client := tc.anonymous()
	first := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	firstToken := tc.requestDrawingApproval(first.ID, http.StatusOK)
	signature, _ := signaturePNG(t)
	client.do(http.MethodPost, "/api/share/"+firstToken+"/confirm", map[string]string{"name": "林小姐", "signature": signature}, http.StatusOK, nil)
	tc.newDrawingVersion(caseID, first, map[string]string{"note": "內部草稿版", "clientVisible": "false"})
	if documents := tc.progressView(caseID).Progress.Documents; len(documents) != 0 {
		t.Fatalf("a hidden newest version hides the drawing: %+v", documents)
	}
	third := tc.newDrawingVersion(caseID, first, map[string]string{"note": "主臥門改向", "revisionTrades": "木作"})

	var view shareView
	client.do(http.MethodGet, "/api/share/"+tc.requestDrawingApproval(third.ID, http.StatusOK), nil, http.StatusOK, &view)
	shown := view.DrawingApproval.Document
	if shown.Note != "主臥門改向" || shown.NeedsCrewCheck || len(shown.RevisionTrades) != 0 || shown.PreviousApproval == nil || shown.PreviousApproval.Version != 1 || shown.PreviousApproval.ConfirmedBy != "林小姐" || shown.PreviousApproval.ShareToken != firstToken {
		t.Fatalf("approval page = %+v", shown)
	}
	progress := tc.progressView(caseID).Progress.Documents
	if len(progress) != 1 || progress[0].Note != "主臥門改向" || progress[0].PreviousApproval == nil || progress[0].PreviousApproval.Version != 1 || progress[0].PreviousApproval.ShareToken != "" {
		t.Fatalf("progress = %+v", progress)
	}
	if _, body := client.fetch("/api/share/" + firstToken); !strings.Contains(string(body), "林小姐") || strings.Contains(string(body), "內部草稿版") {
		t.Fatalf("the signed version stays provable: %s", body)
	}
}
