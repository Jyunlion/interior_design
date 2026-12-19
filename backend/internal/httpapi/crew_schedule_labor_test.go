package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func visitLaborPath(token string, id int64) string {
	return fmt.Sprintf("/api/share/%s/visits/%d/labor", token, id)
}

type crewScheduleLaborFixture struct {
	contactPath string
	caseID      int64
	activeID    int64
	upcomingID  int64
	lumpID      int64
	otherID     int64
	doneID      int64
	archivedID  int64
}

func seedCrewScheduleLabor(tc *testClient) crewScheduleLaborFixture {
	tc.t.Helper()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Aliases: []string{"泥作阿明"}}, http.StatusCreated, &ming)
	lin := tc.newCase("林宅")
	wang := tc.newCase("王宅")
	fixture := crewScheduleLaborFixture{
		contactPath: fmt.Sprintf("/api/crew-contacts/%d", ming.ID),
		caseID:      lin,
		activeID:    tc.assign(lin, store.CrewAssignmentInput{Trade: "泥作", CrewName: "泥作阿明", StartsOn: "2026-11-28", EndsOn: "2026-12-03", DayRate: agreedPay(24681)}),
		upcomingID:  tc.assign(lin, store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿明", StartsOn: "2026-12-05", EndsOn: "2026-12-06", DayRate: agreedPay(24681)}),
		lumpID:      tc.assign(lin, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-02", AgreedPay: agreedPay(97531)}),
		otherID:     tc.assign(lin, store.CrewAssignmentInput{Trade: "油漆", CrewName: "陳師傅", StartsOn: "2026-11-28", EndsOn: "2026-12-03", DayRate: agreedPay(2500)}),
		doneID:      tc.assign(lin, store.CrewAssignmentInput{Trade: "打石", CrewName: "阿明", StartsOn: "2026-11-29", EndsOn: "2026-12-02", DayRate: agreedPay(2500)}),
		archivedID:  tc.assign(wang, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿明", StartsOn: "2026-11-29", EndsOn: "2026-12-02", DayRate: agreedPay(2500)}),
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(fixture.doneID)+"/done", map[string]any{"name": "阿明", "photoIds": []int64{}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", wang), nil, http.StatusOK, nil)
	return fixture
}

func TestCrewScheduleShowsTodayLaborWithoutMoney(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	fixture := seedCrewScheduleLabor(tc)
	var link shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/schedule-link", nil, http.StatusOK, &link)

	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	for _, secret := range []string{"24681", "97531", "dayRate", "agreedPay", "claimed", "payable", "amount"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("schedule leaks %q: %s", secret, raw)
		}
	}
	var view crewScheduleView
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	active := scheduleVisit(t, view, fixture.activeID)
	if active.Labor == nil || *active.Labor != (store.CrewScheduleLabor{}) {
		t.Fatalf("active day-rate visit labor = %+v", active.Labor)
	}
	for _, id := range []int64{fixture.upcomingID, fixture.lumpID} {
		if labor := scheduleVisit(t, view, id).Labor; labor != nil {
			t.Fatalf("visit %d should not offer a labor report: %+v", id, labor)
		}
	}
}

func TestCrewScheduleReportsTodayLaborOnlyForThisCrew(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	fixture := seedCrewScheduleLabor(tc)
	var link shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/schedule-link", nil, http.StatusOK, &link)
	crew := tc.anonymous()
	report := map[string]any{"name": "阿明", "workers": 3}

	for _, id := range []int64{fixture.upcomingID, fixture.lumpID, fixture.otherID, fixture.doneID, fixture.archivedID, 999999} {
		var failure errorResponse
		crew.do(http.MethodPost, visitLaborPath(link.Token, id), report, http.StatusNotFound, &failure)
		if failure.Error != "visit_not_found" {
			t.Fatalf("visit %d error = %+v", id, failure)
		}
	}
	var failure errorResponse
	crew.do(http.MethodPost, visitLaborPath("guess", fixture.activeID), report, http.StatusNotFound, &failure)
	if failure.Error != "link_not_found" {
		t.Fatalf("bad token error = %+v", failure)
	}
	crew.do(http.MethodPost, visitLaborPath(tc.assignmentLink(fixture.activeID), fixture.activeID), report, http.StatusNotFound, nil)
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), map[string]any{"name": " ", "workers": 3}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), map[string]any{"name": "阿明", "workers": 0}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), map[string]any{"name": "阿明", "workers": store.MaxCrewLaborWorkers + 1}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), map[string]any{"name": "阿明", "workers": 3, "workOn": "2026-11-30"}, http.StatusBadRequest, nil)

	var view crewScheduleView
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), report, http.StatusOK, &view)
	active := scheduleVisit(t, view, fixture.activeID)
	if view.Kind != store.ShareCrewSchedule || active.Labor == nil || active.Labor.TodayWorkers != 3 || !active.Confirmed {
		t.Fatalf("after report = %+v labor %+v", active, active.Labor)
	}
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), map[string]any{"name": "阿明", "workers": 2}, http.StatusOK, &view)
	if labor := scheduleVisit(t, view, fixture.activeID).Labor; labor == nil || labor.TodayWorkers != 2 {
		t.Fatalf("re-report labor = %+v", labor)
	}
	entry := tc.caseScheduleEntry(fixture.caseID, fixture.activeID)
	if len(entry.LaborDays) != 1 || entry.LaborDays[0].WorkOn != "2026-12-01" || entry.LaborDays[0].Workers != 2 || entry.LaborDays[0].ReportedBy != "阿明" || entry.ConfirmedBy != "阿明" {
		t.Fatalf("designer sees %+v confirmed by %q", entry.LaborDays, entry.ConfirmedBy)
	}
	if other := tc.caseScheduleEntry(fixture.caseID, fixture.otherID); len(other.LaborDays) != 0 {
		t.Fatalf("other crew's schedule touched: %+v", other.LaborDays)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/labor-days/2026-12-01", fixture.activeID), store.CrewLaborDayInput{Workers: 4}, http.StatusOK, nil)
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if labor := scheduleVisit(t, view, fixture.activeID).Labor; labor == nil || *labor != (store.CrewScheduleLabor{TodayWorkers: 4, DesignerSet: true}) {
		t.Fatalf("designer-set labor = %+v", labor)
	}
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), report, http.StatusConflict, nil)

	tc.do(http.MethodDelete, fixture.contactPath+"/schedule-link", nil, http.StatusNoContent, nil)
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), report, http.StatusNotFound, nil)
}
