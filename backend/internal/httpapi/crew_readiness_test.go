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

func (tc *testClient) crewReadiness(caseID int64) []store.CrewReadiness {
	tc.t.Helper()
	var detail store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	listed := tc.listedCases()[caseID]
	soon := tc.clock.In(domain.Taipei).AddDate(0, 0, store.CrewReadinessWithinDays).Format(time.DateOnly)
	starting := slices.DeleteFunc(slices.Clone(detail.Summary.CrewReadiness), func(crew store.CrewReadiness) bool { return crew.StartsOn > soon })
	if fmt.Sprintf("%+v", listed.CrewReadiness) != fmt.Sprintf("%+v", starting) || listed.MaterialOrdersBlocking != detail.Summary.MaterialOrdersBlocking {
		tc.t.Fatalf("list and detail disagree: %+v and %+v", listed, detail.Summary)
	}
	return listed.CrewReadiness
}

func TestCaseSummaryListsWhatUpcomingCrewsStillLack(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	crew := tc.anonymous()
	caseID, calm := tc.newCase("林宅"), tc.newCase("陳宅")
	plumbing := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-10", EndsOn: "2026-12-19"})
	waterproof := tc.assign(caseID, store.CrewAssignmentInput{Trade: "防水", StartsOn: "2026-12-18", EndsOn: "2026-12-23"})
	tiling := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿泥", StartsOn: "2026-12-24", EndsOn: "2026-12-28"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-30", EndsOn: "2026-12-31"})
	tc.assign(calm, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2027-01-10", EndsOn: "2027-01-12"})

	plumbingToken := tc.assignmentLink(plumbing)
	crew.do(http.MethodPost, "/api/share/"+plumbingToken+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", plumbing), store.CrewReworkInput{Note: "補矽利康"}, http.StatusOK, nil)
	crew.do(http.MethodPost, "/api/share/"+tc.assignmentLink(waterproof)+"/crew-issues", store.CrewIssueInput{Name: "阿防", Description: "樓板有裂縫", Waiting: true}, http.StatusCreated, nil)
	tile := tc.addSelection(caseID, store.SelectionInput{Location: "浴室", Item: "壁磚", Spec: "60x60 灰", Trade: "泥作工程"})
	tc.addSelection(caseID, store.SelectionInput{Item: "乳膠漆", Spec: "白", Trade: "油漆"})
	var order store.MaterialOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), store.MaterialOrderInput{Item: "地磚", Trade: "泥作", ExpectedOn: "2026-12-26"}, http.StatusCreated, &order)
	plan := tc.uploadDocument(caseID, map[string]string{"title": "浴室立面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	drawingToken := tc.requestDrawingApproval(plan.ID, http.StatusOK)

	readiness := tc.crewReadiness(caseID)
	if len(readiness) != 1 || readiness[0].AssignmentID != tiling || readiness[0].StartsOn != "2026-12-24" || readiness[0].CrewName != "阿泥" {
		t.Fatalf("readiness = %+v", readiness)
	}
	want := []string{
		"selections 0 [浴室 壁磚] sent=false", fmt.Sprintf("material %d [地磚] sent=false", order.ID), fmt.Sprintf("drawing %d [浴室立面圖 第 1 版] sent=false", plan.ID),
		fmt.Sprintf("rework %d [] sent=false", plumbing), "issue 1 [樓板有裂縫] sent=false", "crew 0 [] sent=false",
	}
	if got := gapLines(readiness[0].Gaps); strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("gaps =\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	if summary := tc.listedCases()[caseID]; summary.MaterialOrdersLate != 1 || summary.MaterialOrdersBlocking != 1 {
		t.Fatalf("material counts = %+v", summary)
	}
	if calmReadiness := tc.crewReadiness(calm); len(calmReadiness) != 0 {
		t.Fatalf("a crew three weeks away is not checked yet: %+v", calmReadiness)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	for _, token := range []string{progress.Token, tc.assignmentLink(tiling)} {
		_, body := crew.fetch("/api/share/" + token)
		if strings.Contains(string(body), "crewReadiness") || strings.Contains(string(body), "materialOrdersBlocking") || strings.Contains(string(body), "selectionRemindsDue") {
			t.Fatalf("share link leaks readiness: %s", body)
		}
	}

	tc.confirmSelections(caseID, tile.ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", order.ID), nil, http.StatusOK, nil)
	signature, _ := signaturePNG(t)
	crew.do(http.MethodPost, "/api/share/"+drawingToken+"/confirm", map[string]string{"name": "林小姐", "signature": signature}, http.StatusOK, nil)
	crew.do(http.MethodPost, "/api/share/"+plumbingToken+"/rework-done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/crew-issues/1/dismiss", nil, http.StatusOK, nil)
	if left := tc.crewReadiness(caseID); len(left) != 1 || len(left[0].Gaps) != 1 || left[0].Gaps[0].Kind != store.GapCrew || !left[0].Gaps[0].Sent {
		t.Fatalf("only the crew confirmation should be left: %+v", left)
	}
	crew.do(http.MethodPost, "/api/share/"+tc.assignmentLink(tiling)+"/confirm", map[string]any{"name": "阿泥"}, http.StatusOK, nil)
	if left := tc.crewReadiness(caseID); len(left) != 0 {
		t.Fatalf("everything is ready: %+v", left)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if archived := tc.archivedSummary(caseID); archived.CrewReadiness != nil {
		t.Fatalf("archived case readiness = %+v", archived.CrewReadiness)
	}
}

func TestCaseDetailListsGapsOfCrewsMoreThanAWeekAhead(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	electrician := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-29", EndsOn: "2026-12-30"})
	tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "主燈", Spec: "吸頂燈", Trade: "水電"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), store.MaterialOrderInput{Item: "開關面板", Trade: "水電", ExpectedOn: "2026-12-31"}, http.StatusCreated, nil)
	var detail store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	readiness := detail.Summary.CrewReadiness
	if len(readiness) != 1 || readiness[0].AssignmentID != electrician || strings.Join(gapLines(readiness[0].Gaps), "\n") != "selections 0 [客廳 主燈] sent=false\nmaterial 1 [開關面板] sent=false\ncrew 0 [] sent=false" {
		t.Fatalf("readiness eight days ahead = %+v", readiness)
	}
	if listed := tc.crewReadiness(caseID); len(listed) != 0 || detail.Summary.MaterialOrdersBlocking != 0 {
		t.Fatalf("the home page keeps to seven days: %+v, blocking %d", listed, detail.Summary.MaterialOrdersBlocking)
	}
}

func gapLines(gaps []store.ReadinessGap) []string {
	lines := []string{}
	for _, gap := range gaps {
		lines = append(lines, fmt.Sprintf("%s %d %v sent=%v", gap.Kind, gap.ID, gap.Names, gap.Sent))
	}
	return lines
}

func TestSelectionRemindersAreCountedApartFromOtherReminders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.addSelection(caseID, store.SelectionInput{Item: "壁磚", Spec: "灰", Trade: "泥作"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; summary.SelectionRemindsDue != 0 {
		t.Fatalf("a link sent today needs no reminder: %+v", summary)
	}
	*tc.clock = tc.clock.AddDate(0, 0, 3)
	tc.login()
	if summary := tc.listedCases()[caseID]; summary.SelectionRemindsDue != 1 || summary.ClientRemindsDue != 1 {
		t.Fatalf("reminders after three days = %+v", summary)
	}
}
