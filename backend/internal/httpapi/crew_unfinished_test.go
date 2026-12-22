package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewMarksUnfinishedWorkItemsWhenReportingDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	token := tc.crewLink(caseID, "木作")
	tc.confirmedQuoteVersion(caseID,
		costedItem("木作", "客廳電視櫃", "尺", 8500, "", ""),
		costedItem("木作", "天花板", "坪", 12250, "", ""),
	)
	tc.decidedChangeOrder(caseID, "加做層板", "", true, costedItem("木作", "書房層板", "片", 3000, "", ""))

	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	items := view.Crew.Work.Items
	if len(items) != 3 || !strings.HasPrefix(items[0].Key, "quote:") || !strings.HasPrefix(items[2].Key, "change_order:") {
		t.Fatalf("work item keys: %+v", items)
	}

	done := "/api/share/" + token + "/done"
	client.do(http.MethodPost, done, map[string]any{"name": "李師傅", "unfinishedItemKeys": []string{"quote:999999:0"}}, http.StatusConflict, nil)
	client.do(http.MethodPost, done, map[string]any{
		"name": "李師傅", "unfinishedItemKeys": []string{items[2].Key, items[1].Key, items[2].Key},
	}, http.StatusOK, &view)
	want := []store.CrewUnfinishedItem{
		{Key: items[1].Key, Name: "天花板"},
		{Key: items[2].Key, Name: "書房層板", ChangeOrderNumber: 1},
	}
	if fmt.Sprint(view.Crew.Unfinished) != fmt.Sprint(want) {
		t.Fatalf("crew unfinished: %+v", view.Crew.Unfinished)
	}

	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	if len(schedule) != 1 || fmt.Sprint(schedule[0].Unfinished) != fmt.Sprint(want) {
		t.Fatalf("schedule unfinished: %+v", schedule)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if crewDoneTitle(activity) != "木作完工（2 項未完成）" {
		t.Fatalf("activity: %+v", activity)
	}
}

func TestCrewDoneWithoutUnfinishedFieldStillWorks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("陳宅")
	token := tc.crewLink(caseID, "水電")
	tc.confirmedQuoteVersion(caseID, costedItem("水電", "總開關箱", "組", 1000, "", ""))

	var view shareView
	client.do(http.MethodPost, "/api/share/"+token+"/done", map[string]any{"name": "阿明", "note": "完成"}, http.StatusOK, &view)
	if view.Crew.DoneAt == nil || view.Crew.Unfinished == nil || len(view.Crew.Unfinished) != 0 {
		t.Fatalf("done without field: %+v", view.Crew)
	}
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	if len(schedule) != 1 || schedule[0].Unfinished == nil || len(schedule[0].Unfinished) != 0 {
		t.Fatalf("schedule: %+v", schedule)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if crewDoneTitle(activity) != "水電完工" {
		t.Fatalf("activity: %+v", activity)
	}
}

func crewDoneTitle(activity []store.Activity) string {
	for _, entry := range activity {
		if entry.Kind == store.ActivityCrewDone {
			return entry.Title
		}
	}
	return ""
}
