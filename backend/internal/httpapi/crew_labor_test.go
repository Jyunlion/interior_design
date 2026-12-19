package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDayRateExcludesAgreedPay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
		store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-01", AgreedPay: agreedPay(50000), DayRate: agreedPay(2500)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
		store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-01", DayRate: agreedPay(store.MaxCrewDayRate + 1)}, http.StatusBadRequest, nil)
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-01", DayRate: agreedPay(2500)})
	entry := tc.caseScheduleEntry(caseID, id)
	if entry.DayRate == nil || *entry.DayRate != 2500 || entry.AgreedPay != nil || len(entry.LaborDays) != 0 {
		t.Fatalf("day-rate schedule: %+v", entry)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/agreed-pay", id), map[string]any{"agreedPay": 65000}, http.StatusConflict, nil)
}

func TestCrewReportsLaborDaysOnDayRateSchedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	lump := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-28", AgreedPay: agreedPay(65000)})
	client := tc.anonymous()
	report := func(token string, body map[string]any, status int) shareView {
		var view shareView
		client.do(http.MethodPost, "/api/share/"+token+"/labor-days", body, status, &view)
		return view
	}
	lumpToken := tc.assignmentLink(lump)
	report(lumpToken, map[string]any{"name": "阿明", "workOn": "2026-12-01", "workers": 2}, http.StatusConflict)
	var lumpView shareView
	client.do(http.MethodGet, "/api/share/"+lumpToken, nil, http.StatusOK, &lumpView)
	if lumpView.Crew.Labor != nil {
		t.Fatalf("lump-sum link has no labor section: %+v", lumpView.Crew.Labor)
	}

	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-24", EndsOn: "2026-12-05", DayRate: agreedPay(2500)})
	token := tc.assignmentLink(id)
	report(token, map[string]any{"name": " ", "workOn": "2026-12-01", "workers": 2}, http.StatusBadRequest)
	report(token, map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 0}, http.StatusBadRequest)
	report(token, map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": store.MaxCrewLaborWorkers + 1}, http.StatusBadRequest)
	report(token, map[string]any{"name": "阿土", "workOn": "2026-12-02", "workers": 2}, http.StatusBadRequest)
	report(token, map[string]any{"name": "阿土", "workOn": "2026-11-23", "workers": 2}, http.StatusBadRequest)
	report(token, map[string]any{"name": "阿土", "workOn": "12/01", "workers": 2}, http.StatusBadRequest)
	report(token, map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 2, "extra": 1}, http.StatusBadRequest)

	report(token, map[string]any{"name": "阿土", "workOn": "2026-11-24", "workers": 1}, http.StatusOK)
	*tc.clock = tc.clock.Add(time.Minute)
	report(token, map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 2, "note": "貼磚"}, http.StatusOK)
	view := report(token, map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 3, "note": "加一個小工"}, http.StatusOK)
	labor := view.Crew.Labor
	if labor == nil || labor.DayRate != 2500 || len(labor.Days) != 2 || labor.Days[0].WorkOn != "2026-12-01" || labor.Days[0].Workers != 3 || labor.Days[0].Note != "加一個小工" || labor.Days[1].Workers != 1 {
		t.Fatalf("crew sees own labor days, one per date: %+v", labor)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿土", "amount": 5000, "description": "出工兩天"}, http.StatusCreated, &view)
	if view.Crew.Labor.Claimed != 5000 {
		t.Fatalf("labor section shows claimed: %+v", view.Crew.Labor)
	}

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	var labored []store.Activity
	for _, activity := range activities {
		if activity.Kind == store.ActivityCrewLaborDay {
			labored = append(labored, activity)
		}
	}
	if len(labored) != 2 || labored[0].Title != "泥作出工 12/1 3 人" || labored[0].By != "阿土" || labored[0].Detail != "加一個小工" || labored[0].CaseID != caseID {
		t.Fatalf("labor activity: %+v", labored)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	report(progress.Token, map[string]any{"name": "業主", "workOn": "2026-12-01", "workers": 2}, http.StatusBadRequest)
}

func TestDesignerCorrectsAndDeletesLaborDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-01", DayRate: agreedPay(2500)})
	token := tc.assignmentLink(id)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/labor-days", map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 3}, http.StatusOK, nil)
	path := func(date string) string { return fmt.Sprintf("/api/schedule/%d/labor-days/%s", id, date) }

	var saved store.CrewAssignment
	tc.do(http.MethodPut, path("2026-12-01"), store.CrewLaborDayInput{Workers: 2, Note: "實際兩人"}, http.StatusOK, &saved)
	day := saved.LaborDays[0]
	if day.Workers != 2 || day.Note != "實際兩人" || day.ReportedBy != "阿土" || day.CorrectedAt == nil {
		t.Fatalf("designer correction keeps reporter: %+v", day)
	}
	tc.do(http.MethodPut, path("2026-11-02"), store.CrewLaborDayInput{Workers: 1}, http.StatusOK, &saved)
	if len(saved.LaborDays) != 2 || saved.LaborDays[1].ReportedBy != "" || saved.LaborDays[1].CorrectedAt != nil {
		t.Fatalf("designer adds any past date: %+v", saved.LaborDays)
	}
	tc.do(http.MethodPut, path("2026-11-03"), store.CrewLaborDayInput{Workers: 21}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path("bad"), store.CrewLaborDayInput{Workers: 1}, http.StatusBadRequest, nil)

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	for _, activity := range activities {
		if activity.Kind == store.ActivityCrewLaborDay && activity.By == "" {
			t.Fatalf("designer-entered days are not crew replies: %+v", activity)
		}
	}

	tc.do(http.MethodDelete, path("2026-11-02"), nil, http.StatusOK, &saved)
	if len(saved.LaborDays) != 1 {
		t.Fatalf("deleted: %+v", saved.LaborDays)
	}
	tc.do(http.MethodDelete, path("2026-11-02"), nil, http.StatusNotFound, nil)

	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/labor-days", map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 4}, http.StatusConflict, nil)
	entry := tc.caseScheduleEntry(caseID, id)
	if entry.LaborDays[0].Workers != 2 || entry.LaborDays[0].CorrectedAt == nil {
		t.Fatalf("crew re-report keeps the correction: %+v", entry.LaborDays)
	}
}

func TestCrewCannotReportLaborBeforeStartDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-28", DayRate: agreedPay(2500)})
	token := tc.assignmentLink(id)
	client := tc.anonymous()
	var failure errorResponse
	client.do(http.MethodPost, "/api/share/"+token+"/labor-days", map[string]any{"name": "阿土", "workOn": "2026-11-27", "workers": 2}, http.StatusBadRequest, &failure)
	if failure.Message != "進場日之前不能回報出工，日期不對請 LINE 設計師" {
		t.Fatalf("before start date message: %+v", failure)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/labor-days", map[string]any{"name": "阿土", "workOn": "2026-11-28", "workers": 2}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/labor-days/%s", id, "2026-11-20"), map[string]any{"workers": 1}, http.StatusOK, nil)
}

func TestCrewLaborReportConfirmsEntry(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	client := tc.anonymous()
	crewView := func(token string) shareView {
		var view shareView
		client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		return view
	}

	pending := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿財", StartsOn: "2026-11-28", EndsOn: "2026-12-05", DayRate: agreedPay(2800)})
	token := tc.assignmentLink(pending)
	client.do(http.MethodPost, "/api/share/"+token+"/pay-ack", map[string]any{"name": "阿財", "amount": 2800, "perDay": true}, http.StatusOK, nil)
	if view := crewView(token); view.Crew.ConfirmedAt != nil {
		t.Fatalf("pay ack alone does not confirm entry: %+v", view.Crew)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/labor-days", map[string]any{"name": "阿財", "workOn": "2026-12-01", "workers": 2}, http.StatusOK, nil)
	view := crewView(token)
	if view.Crew.ConfirmedAt == nil || view.Crew.ConfirmedBy != "阿財" {
		t.Fatalf("labor report confirms entry: %+v", view.Crew)
	}
	confirmedAt := *view.Crew.ConfirmedAt
	*tc.clock = tc.clock.Add(time.Minute)
	client.do(http.MethodPost, "/api/share/"+token+"/labor-days", map[string]any{"name": "小明", "workOn": "2026-11-30", "workers": 1}, http.StatusOK, nil)
	if view := crewView(token); !view.Crew.ConfirmedAt.Equal(confirmedAt) || view.Crew.ConfirmedBy != "阿財" {
		t.Fatalf("later reports keep the first confirmation: %+v", view.Crew)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", pending), store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿財", StartsOn: "2026-11-29", EndsOn: "2026-12-05", DayRate: agreedPay(2800)}, http.StatusOK, nil)
	if view := crewView(token); view.Crew.ConfirmedAt != nil {
		t.Fatalf("date change still clears the confirmation: %+v", view.Crew)
	}

	asked := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿德", StartsOn: "2026-11-28", EndsOn: "2026-12-10", DayRate: agreedPay(2500)})
	askedToken := tc.assignmentLink(asked)
	client.do(http.MethodPost, "/api/share/"+askedToken+"/reschedule", map[string]any{"name": "阿德", "startsOn": "2026-12-08", "reason": "前一場延誤"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+askedToken+"/labor-days", map[string]any{"name": "阿德", "workOn": "2026-12-01", "workers": 1}, http.StatusOK, nil)
	if view := crewView(askedToken); view.Crew.ConfirmedAt != nil || view.Crew.Reschedule == nil {
		t.Fatalf("labor report leaves a pending reschedule for the designer: %+v", view.Crew)
	}
}
