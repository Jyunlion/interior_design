package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func stopNoticeByID(tc *testClient, id int64) store.StopNotice {
	tc.t.Helper()
	var listed []store.StopNotice
	tc.do(http.MethodGet, "/api/stop-notices", nil, http.StatusOK, &listed)
	for _, notice := range listed {
		if notice.ID == id {
			return notice
		}
	}
	tc.t.Fatalf("notice %d not listed", id)
	return store.StopNotice{}
}

func TestStopNoticeResumeListsFirstWorkdayAndFirstWeekCrews(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "address": "台北市信義路一段 1 號", "workHours": "9:00-17:00"}, http.StatusOK, nil)
	other := tc.newCase("陳宅")
	tc.assign(other, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿泥", StartsOn: "2026-12-04", EndsOn: "2026-12-05"})
	carpentry := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-01", EndsOn: "2026-12-20"})
	painting := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-06", EndsOn: "2026-12-08"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "地板", CrewName: "阿地", StartsOn: "2026-12-14", EndsOn: "2026-12-15"})
	finished := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿水", StartsOn: "2026-12-04", EndsOn: "2026-12-04"})
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+tc.assignmentLink(painting)+"/confirm", map[string]string{"name": "阿漆"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+tc.assignmentLink(finished)+"/done", map[string]any{"name": "阿水"}, http.StatusOK, nil)

	notice := tc.stopNotice(store.StopNoticeInput{Title: "春節停工公告", StartsOn: "2026-12-02", EndsOn: "2026-12-03", CaseIDs: []int64{caseID}})
	far := tc.stopNotice(store.StopNoticeInput{StartsOn: "2026-12-15", EndsOn: "2026-12-20", CaseIDs: []int64{caseID}})

	if got := stopNoticeByID(tc, far.ID).Resume; got != nil {
		t.Fatalf("a notice ending in more than 3 days should have no resume list: %+v", got)
	}
	resume := stopNoticeByID(tc, notice.ID).Resume
	if resume == nil || len(resume.Cases) != 1 {
		t.Fatalf("resume = %+v", resume)
	}
	entry := resume.Cases[0]
	if entry.CaseID != caseID || entry.ResumesOn != "2026-12-04" || entry.FirstWeekEndsOn != "2026-12-11" ||
		entry.Address != "台北市信義路一段 1 號" || entry.WorkHours != "9:00-17:00" {
		t.Fatalf("resume case = %+v", entry)
	}
	if len(entry.Crews) != 2 {
		t.Fatalf("resume crews should be the unfinished crews within the first 7 working days: %+v", entry.Crews)
	}
	first, second := entry.Crews[0], entry.Crews[1]
	if first.AssignmentID != carpentry || first.EntersOn != "2026-12-04" || first.ConfirmedAt != nil {
		t.Fatalf("carpentry resume crew = %+v", first)
	}
	if second.AssignmentID != painting || second.EntersOn != "2026-12-07" || second.ConfirmedAt == nil {
		t.Fatalf("painting starts on a Sunday and was confirmed: %+v", second)
	}

	*tc.clock = tc.clock.AddDate(0, 0, 9)
	if stopNoticeByID(tc, notice.ID).Resume == nil {
		t.Fatal("resume list should stay 7 days after the notice ends")
	}
	*tc.clock = tc.clock.AddDate(0, 0, 1)
	if got := stopNoticeByID(tc, notice.ID).Resume; got != nil {
		t.Fatalf("resume list should close 8 days after the notice ends: %+v", got)
	}
}

func TestStopNoticeResumeSkipsArchivedCasesAndUsesCaseCalendar(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	weekendOff := tc.newCase("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", weekendOff), map[string]any{"name": "林宅", "offWeekdays": []int{0, 6}}, http.StatusOK, nil)
	archived := tc.newCase("王宅")
	notice := tc.stopNotice(store.StopNoticeInput{StartsOn: "2026-11-30", EndsOn: "2026-12-04", CaseIDs: []int64{weekendOff, archived}})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)

	resume := stopNoticeByID(tc, notice.ID).Resume
	if resume == nil || len(resume.Cases) != 1 || resume.Cases[0].CaseID != weekendOff {
		t.Fatalf("resume should list only active cases: %+v", resume)
	}
	if got := resume.Cases[0]; got.ResumesOn != "2026-12-07" || got.FirstWeekEndsOn != "2026-12-15" || len(got.Crews) != 0 {
		t.Fatalf("resume with Saturday and Sunday off = %+v", got)
	}
}
