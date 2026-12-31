package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var homePagePaths = []string{
	"/api/auth/me", "/api/studio", "/api/todos/due",
	"/api/appointments?from=2026-12-01&to=2026-12-01", "/api/schedule?from=2026-12-01&to=2026-12-01",
	"/api/day-reminders?day=2026-12-02", "/api/backup-status", "/api/activity", "/api/cases",
	"/api/payables/due", "/api/stop-notices", "/api/away-periods", "/api/overpayments", "/api/leads", "/api/borrowed-samples/due", "/api/archived-replies",
}

func (tc *testClient) busyHomeCase(name string) {
	tc.t.Helper()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.sentChangeOrder(caseID, name+"追加插座", 1)
	var crew store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
		store.CrewAssignmentInput{Trade: "水電", CrewName: name + "師傅", StartsOn: "2026-12-02", EndsOn: "2026-12-03"}, http.StatusCreated, &crew)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", crew.ID), nil, http.StatusOK, nil)
	demolition := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: name + "拆除", StartsOn: "2026-11-28", EndsOn: "2026-11-29"}))
	tc.do(http.MethodPost, "/api/share/"+demolition+"/done", map[string]any{"name": name + "拆除", "photoIds": []int64{}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID),
		store.AppointmentInput{StartsOn: "2026-12-02", StartsAt: "10:00", Title: "丈量"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), map[string]any{"title": name + "叫料", "dueOn": "2026-11-30"}, http.StatusCreated, nil)
}

func TestHomePageQueryCountDoesNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	homeQueries := func() map[string]int64 {
		counts := map[string]int64{}
		for _, path := range homePagePaths {
			before := counter.count.Load()
			tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
			counts[path] = counter.count.Load() - before
		}
		return counts
	}
	tc.busyHomeCase("甲")
	single := homeQueries()
	for _, name := range []string{"乙", "丙", "丁", "戊", "己"} {
		tc.busyHomeCase(name)
	}
	many := homeQueries()
	for _, path := range homePagePaths {
		if many[path] != single[path] {
			t.Errorf("GET %s ran %d queries with 1 busy case and %d with 6", path, single[path], many[path])
		}
	}
	t.Logf("home page queries per request: %v", many)
}
