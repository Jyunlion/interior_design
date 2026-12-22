package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewScheduleAcrossCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home, office store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "address": "台北市信義區松仁路 100 號"}, http.StatusCreated, &home)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林辦公室"}, http.StatusCreated, &office)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", home.ID), store.CrewAssignmentInput{StartsOn: "2026-12-11"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", home.ID), store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-11", EndsOn: "2026-12-10"}, http.StatusBadRequest, nil)
	var plumbing store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", home.ID), store.CrewAssignmentInput{
		Trade: "水電", CrewName: "阿明", CrewPhone: "0912-345-678", StartsOn: "2026-12-11", EndsOn: "2026-12-13", Note: "管線重拉",
	}, http.StatusCreated, &plumbing)
	if plumbing.CaseName != "王宅" || plumbing.CaseAddress == "" || plumbing.EndsOn != "2026-12-13" {
		t.Fatalf("created assignment: %+v", plumbing)
	}
	var tiling store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", office.ID), store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-20"}, http.StatusCreated, &tiling)
	if tiling.EndsOn != "2026-12-20" {
		t.Fatalf("single day assignment should end on start: %+v", tiling)
	}

	var upcoming []store.CrewAssignment
	tc.do(http.MethodGet, "/api/schedule?from=2026-12-12&to=2026-12-13", nil, http.StatusOK, &upcoming)
	if len(upcoming) != 1 || upcoming[0].ID != plumbing.ID {
		t.Fatalf("upcoming = %+v", upcoming)
	}
	tc.do(http.MethodGet, "/api/schedule?from=2026-12-01&to=2026-12-31", nil, http.StatusOK, &upcoming)
	if len(upcoming) != 2 {
		t.Fatalf("month = %+v", upcoming)
	}
	tc.do(http.MethodGet, "/api/schedule?from=2026-12-01&to=2027-06-01", nil, http.StatusBadRequest, nil)

	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", tiling.ID), store.CrewAssignmentInput{Trade: "泥作", CrewName: "陳師傅", StartsOn: "2026-12-21", EndsOn: "2026-12-22"}, http.StatusOK, &tiling)
	if tiling.CrewName != "陳師傅" || tiling.StartsOn != "2026-12-21" {
		t.Fatalf("updated = %+v", tiling)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", office.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/schedule?from=2026-12-01&to=2026-12-31", nil, http.StatusOK, &upcoming)
	if len(upcoming) != 1 {
		t.Fatalf("archived cases should be hidden: %+v", upcoming)
	}
	var caseSchedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", office.ID), nil, http.StatusOK, &caseSchedule)
	if len(caseSchedule) != 1 {
		t.Fatalf("case schedule = %+v", caseSchedule)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", tiling.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", tiling.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", office.ID), nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/schedule?from=2026-12-01&to=2026-12-31", nil, http.StatusUnauthorized, nil)
}

func TestProgressLinkShowsUpcomingTradesWithoutCrewDetails(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	for _, input := range []store.CrewAssignmentInput{
		{Trade: "拆除", StartsOn: "2026-11-20", EndsOn: "2026-11-22"},
		{Trade: "水電", CrewName: "阿明", CrewPhone: "0912345678", StartsOn: "2026-11-30", EndsOn: "2026-12-02"},
		{Trade: "泥作", StartsOn: "2026-12-15"},
		{Trade: "木作", StartsOn: "2026-12-16"},
	} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), input, http.StatusCreated, nil)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &link)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	got := []string{}
	for _, item := range view.Progress.Upcoming {
		got = append(got, item.Trade)
	}
	if fmt.Sprint(got) != "[水電 泥作]" {
		t.Fatalf("upcoming = %+v", view.Progress.Upcoming)
	}
	if len(view.Progress.Schedule) != 4 || view.Progress.Schedule[0].Trade != "拆除" || view.Progress.Schedule[0].EndsOn != "2026-11-22" {
		t.Fatalf("schedule = %+v", view.Progress.Schedule)
	}
}
