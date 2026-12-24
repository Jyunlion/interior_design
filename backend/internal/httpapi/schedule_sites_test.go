package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestScheduleSitesListOpenSitesWithTheirCalendars(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	create := func(fields map[string]any) int64 {
		var created store.CaseWithSummary
		tc.do(http.MethodPost, "/api/cases", fields, http.StatusCreated, &created)
		return created.ID
	}
	visit := func(caseID int64, startsOn string) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "水電", StartsOn: startsOn}, http.StatusCreated, nil)
	}
	booked := create(map[string]any{"name": "王宅", "offWeekdays": []int{0, 6}, "extraOffDates": []string{"2026-12-23"}})
	visit(booked, "2026-12-11")
	betweenCrews := create(map[string]any{"name": "林宅"})
	visit(betweenCrews, "2026-10-01")
	startsSoon := create(map[string]any{"name": "陳宅", "startOn": "2026-12-18"})
	create(map[string]any{"name": "還在談"})
	create(map[string]any{"name": "明年開工", "startOn": "2027-03-01"})
	finished := create(map[string]any{"name": "做完了", "startOn": "2026-09-01"})
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/construction-finished", finished), store.ConstructionFinishedInput{Finished: true}, http.StatusOK, nil)
	archived := create(map[string]any{"name": "封存"})
	visit(archived, "2026-12-11")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)

	var sites []store.ScheduleSite
	tc.do(http.MethodGet, "/api/schedule/sites?from=2026-12-10&to=2026-12-23", nil, http.StatusOK, &sites)
	ids := []int64{}
	for _, site := range sites {
		ids = append(ids, site.CaseID)
	}
	if !slices.Equal(ids, []int64{booked, betweenCrews, startsSoon}) {
		t.Fatalf("sites = %+v", sites)
	}
	calendar := sites[0].WorkCalendar
	if sites[0].CaseName != "王宅" || !slices.Equal(calendar.OffWeekdays, []int{0, 6}) ||
		!slices.Contains(calendar.OffDates, domain.OffDay{Date: "2026-12-23", Reason: domain.ExtraOffDayReason}) ||
		!slices.Contains(calendar.OffDates, domain.OffDay{Date: "2026-12-25", Reason: "行憲紀念日"}) {
		t.Fatalf("calendar = %+v", sites[0])
	}

	tc.do(http.MethodGet, "/api/schedule/sites?from=2026-12-10&to=2027-06-01", nil, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodGet, "/api/schedule/sites?from=2026-12-10&to=2026-12-23", nil, http.StatusUnauthorized, nil)
}
