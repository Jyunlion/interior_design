package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewRequestsRescheduleAndDesignerAcceptsIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "clientName": "林小姐"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-14", "endsOn": "2026-12-16"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", assignment.ID), nil, http.StatusConflict, nil)
	crew.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]any{"name": "阿明"}, http.StatusOK, nil)

	reschedule := "/api/share/" + link.Token + "/reschedule"
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿明", "startsOn": "2026-12-18", "reason": " "}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿明", "startsOn": "2026-12-18", "reason": strings.Repeat("雨", 301)}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿明", "startsOn": "2026-11-30", "reason": "前一場延誤"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿明", "startsOn": "2026-12-14", "reason": "前一場延誤"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿明", "startsOn": "2026-12-18", "endsOn": "2026-12-17", "reason": "前一場延誤"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿明", "startsOn": "2026-12-18", "reason": "前一場延誤", "phone": "x"}, http.StatusBadRequest, nil)

	var view shareView
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿明", "startsOn": "2026-12-18", "reason": "前一場延誤"}, http.StatusOK, &view)
	if view.Crew.ConfirmedAt != nil || view.Crew.Reschedule == nil || view.Crew.Reschedule.StartsOn != "2026-12-18" || view.Crew.Reschedule.EndsOn != "2026-12-21" || view.Crew.Reschedule.Reason != "前一場延誤" {
		t.Fatalf("crew view after request: %+v", view.Crew)
	}
	_, body := crew.fetch("/api/share/" + link.Token)
	if raw := string(body); strings.Contains(raw, "林小姐") || strings.Contains(raw, "total") {
		t.Fatalf("crew link leaks client data: %s", body)
	}

	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityCrewReschedule || activity[0].Title != "水電改到 12/18～12/21" || activity[0].By != "阿明" || activity[0].Detail != "前一場延誤" || activity[0].AssignmentID == 0 {
		t.Fatalf("activity: %+v", activity)
	}

	var accepted store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", assignment.ID), nil, http.StatusOK, &accepted)
	if accepted.StartsOn != "2026-12-18" || accepted.EndsOn != "2026-12-21" || accepted.Reschedule != nil || accepted.ConfirmedAt != nil {
		t.Fatalf("accepted: %+v", accepted)
	}
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 0 {
		t.Fatalf("handled request should leave the activity feed: %+v", activity)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/dismiss", assignment.ID), nil, http.StatusConflict, nil)
}

func TestDesignerKeepsDatesAndDoneBlocksReschedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "木作", "startsOn": "2026-12-10"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	reschedule := "/api/share/" + link.Token + "/reschedule"

	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿德", "startsOn": "2026-12-12", "endsOn": "2026-12-13", "reason": "材料還沒到"}, http.StatusOK, nil)
	var kept store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/dismiss", assignment.ID), nil, http.StatusOK, &kept)
	if kept.StartsOn != "2026-12-10" || kept.EndsOn != "2026-12-10" || kept.Reschedule != nil {
		t.Fatalf("dismissed: %+v", kept)
	}

	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿德", "startsOn": "2026-12-12", "reason": "材料還沒到"}, http.StatusOK, nil)
	var edited store.CrewAssignment
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", assignment.ID), map[string]any{"trade": "木作", "startsOn": "2026-12-10", "note": "記得帶梯子"}, http.StatusOK, &edited)
	if edited.Reschedule == nil {
		t.Fatal("editing other fields should keep the pending request")
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", assignment.ID), map[string]any{"trade": "木作", "startsOn": "2026-12-11"}, http.StatusOK, &edited)
	if edited.Reschedule != nil {
		t.Fatalf("changing dates should settle the request: %+v", edited.Reschedule)
	}

	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿德", "startsOn": "2026-12-15", "reason": "材料還沒到"}, http.StatusOK, nil)
	var confirmed shareView
	crew.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", confirmRequest{Name: "阿德", Seen: []string{tc.shownPage(link.Token)}}, http.StatusOK, &confirmed)
	if confirmed.Crew.Reschedule != nil || confirmed.Crew.ConfirmedAt == nil {
		t.Fatalf("confirming original dates should withdraw the request: %+v", confirmed.Crew)
	}

	crew.do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": "阿德", "photoIds": []int64{}}, http.StatusOK, nil)
	var failure errorResponse
	crew.do(http.MethodPost, reschedule, map[string]any{"name": "阿德", "startsOn": "2026-12-15", "reason": "材料還沒到"}, http.StatusConflict, &failure)
	if failure.Message != "已經回報完工，不能再改期；有問題請直接 LINE 設計師" {
		t.Fatalf("done message: %+v", failure)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	crew.do(http.MethodPost, "/api/share/"+progress.Token+"/reschedule", map[string]any{"name": "阿德", "startsOn": "2026-12-15", "reason": "x"}, http.StatusBadRequest, nil)
}
