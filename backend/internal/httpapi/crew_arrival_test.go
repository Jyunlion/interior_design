package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) stageOf(caseID int64) string {
	tc.t.Helper()
	var detail caseDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	client, designer := stageLine(view.Progress.Stage), stageLine(detail.Stage)
	if client != designer {
		tc.t.Fatalf("the client reads %s but the designer %s", client, designer)
	}
	return client
}

func (tc *testClient) putVisitOn(visit store.CrewAssignment, startsOn, endsOn string) {
	tc.t.Helper()
	input := visit.CrewAssignmentInput
	input.StartsOn, input.EndsOn = startsOn, endsOn
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", visit.ID), input, http.StatusOK, nil)
}

func (tc *testClient) visitOf(caseID, id int64) store.CrewAssignment {
	tc.t.Helper()
	var visits []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &visits)
	for _, visit := range visits {
		if visit.ID == id {
			return visit
		}
	}
	tc.t.Fatalf("no visit %d", id)
	return store.CrewAssignment{}
}

func TestACrewSaysItArrivedOnceForTheVisit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-29 08:12")
	caseID := tc.newCase("中和吳宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-29", EndsOn: "2026-12-30"})
	later := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "老陳", StartsOn: "2026-12-31", EndsOn: "2026-12-31"})
	path := "/api/share/" + tc.assignmentLink(id) + "/arrived"
	var view shareView
	tc.anonymous().do(http.MethodPost, path, nil, http.StatusOK, &view)
	first := *view.Crew.ArrivedAt
	tc.at("2026-12-29 09:30")
	tc.anonymous().do(http.MethodPost, path, nil, http.StatusOK, &view)
	if !view.Crew.ArrivedAt.Equal(first) || !tc.visitOf(caseID, id).ArrivedAt.Equal(first) {
		t.Fatalf("the first tap is the arrival: %v", view.Crew.ArrivedAt)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(later)+"/arrived", nil, http.StatusConflict, nil)

	tc.putVisitOn(tc.visitOf(caseID, id), "2026-12-30", "2026-12-31")
	if arrived := tc.visitOf(caseID, id).ArrivedAt; arrived != nil {
		t.Fatalf("the crew comes again on the new day: %v", arrived)
	}
	if got := tc.stageOf(caseID); got != "working start= first= current=[] next=[水電 2026-12-30~2026-12-31]" {
		t.Fatalf("the work that began stays begun: %s", got)
	}
	tc.at("2026-12-30 08:00")
	tc.anonymous().do(http.MethodPost, path, nil, http.StatusOK, &view)
	if arrived := view.Crew.ArrivedAt; arrived == nil || arrived.In(taipei).Format(time.DateOnly) != "2026-12-30" {
		t.Fatalf("arrived again: %v", arrived)
	}
}

func TestWorkThatBeganIsNotCalledUnstartedAfterAMove(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-29 12:00")
	visit := func(caseID int64) store.CrewAssignment {
		id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-29", EndsOn: "2026-12-30"})
		tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(id)+"/confirm", map[string]string{"name": "阿明"}, http.StatusOK, nil)
		return tc.visitOf(caseID, id)
	}
	logged, waiting := tc.newCase("有日誌"), tc.newCase("沒來")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", logged), map[string]any{"logDate": "2026-12-29", "summary": "配管", "concealedWork": false, "photoIds": []int64{}}, http.StatusCreated, nil)
	reported := tc.newCase("傳過週報")
	moved := visit(reported)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/weekly-reports", reported), store.WeeklyReportInput{Words: "水電開始了", Photos: []store.WeeklyReportPhotoInput{}}, http.StatusOK, nil)
	tc.putVisitOn(moved, "2026-12-30", "2026-12-31")
	for _, caseID := range []int64{logged, waiting} {
		tc.putVisitOn(visit(caseID), "2026-12-30", "2026-12-31")
	}
	began := "working start= first= current=[] next=[水電 2026-12-30~2026-12-31]"
	if got := tc.stageOf(logged); got != began {
		t.Errorf("a day of work was logged: %s", got)
	}
	if got := tc.stageOf(reported); got != began {
		t.Errorf("the client was told about the first week: %s", got)
	}
	if got := tc.stageOf(waiting); got != "not_started start= first=2026-12-30 current=[] next=[]" {
		t.Errorf("nobody came yet: %s", got)
	}
}
