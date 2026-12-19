package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDayRemindersListsArrivalsAndExistingLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/day-reminders?day=2026-12-14", nil, http.StatusUnauthorized, nil)
	tc.login()
	var home store.Case
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "clientName": "王大明", "clientPhone": "0912-345-678", "address": "台北市信義路 1 號"}, http.StatusCreated, &home)
	other := tc.newCase("林宅")

	var plumbing, tiling, finished store.CrewAssignment
	schedule := fmt.Sprintf("/api/cases/%d/schedule", home.ID)
	tc.do(http.MethodPost, schedule, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"}, http.StatusCreated, &plumbing)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", other), store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-14"}, http.StatusCreated, &tiling)
	tc.do(http.MethodPost, schedule, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-12", EndsOn: "2026-12-15"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, schedule, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-14"}, http.StatusCreated, &finished)
	if _, err := tc.store.ReportCrewDone(context.Background(), finished.ID, store.CrewDoneInput{Name: "老張"}); err != nil {
		t.Fatal(err)
	}
	var crewLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", plumbing.ID), nil, http.StatusOK, &crewLink)

	var measure store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", home.ID), store.AppointmentInput{StartsOn: "2026-12-14", StartsAt: "10:00", Title: "丈量"}, http.StatusCreated, &measure)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", other), store.AppointmentInput{StartsOn: "2026-12-14", Title: "選材"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", home.ID), store.AppointmentInput{StartsOn: "2026-12-15", Title: "驗收"}, http.StatusCreated, nil)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", home.ID), nil, http.StatusOK, &progress)

	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", progress.Token, measure.ID),
		map[string]any{"name": "王太太", "status": "ok"}, http.StatusOK, nil)

	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-14", nil, http.StatusOK, &reminders)
	if len(reminders.Crews) != 2 || reminders.Crews[0].ID != tiling.ID || reminders.Crews[1].ID != plumbing.ID {
		t.Fatalf("crews = %+v", reminders.Crews)
	}
	if reminders.Crews[1].ShareToken != crewLink.Token || reminders.Crews[0].ShareToken != "" || reminders.Crews[1].CaseAddress != "台北市信義路 1 號" {
		t.Fatalf("crew tokens = %+v", reminders.Crews)
	}
	if len(reminders.Appointments) != 2 {
		t.Fatalf("appointments = %+v", reminders.Appointments)
	}
	second, first := reminders.Appointments[0], reminders.Appointments[1]
	if first.ID != measure.ID || first.ClientName != "王大明" || first.ClientPhone != "0912-345-678" || first.Address != "台北市信義路 1 號" || first.ProgressToken != progress.Token {
		t.Fatalf("first appointment = %+v", first)
	}
	if first.Reply == nil || first.Reply.Status != store.AppointmentReplyOK || first.Reply.By != "王太太" || second.Reply != nil {
		t.Fatalf("appointment replies = %+v / %+v", first.Reply, second.Reply)
	}
	if second.ProgressToken != "" || second.CaseName != "林宅" || second.ClientPhone != "" {
		t.Fatalf("second appointment = %+v", second)
	}

	tc.do(http.MethodGet, "/api/day-reminders?day=tomorrow", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", other), nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-15", nil, http.StatusOK, &reminders)
	if len(reminders.Crews) != 0 || len(reminders.Appointments) != 1 {
		t.Fatalf("next day = %+v", reminders)
	}
}

func TestDayRemindersListsOpenCrewRequestsNeededThatDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	home := tc.newCase("王宅")
	other := tc.newCase("林宅")
	plumbing := tc.crewLink(home, "水電")
	carpentry := tc.crewLink(other, "木作")
	request := func(token, item, neededOn string) store.CrewRequest {
		crew.do(http.MethodPost, "/api/share/"+token+"/crew-requests", map[string]any{"name": "李師傅", "item": item, "quantity": "10 支", "neededOn": neededOn}, http.StatusCreated, nil)
		for _, caseID := range []int64{home, other} {
			var listed []store.CrewRequest
			tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-requests", caseID), nil, http.StatusOK, &listed)
			for _, created := range listed {
				if created.Item == item {
					return created
				}
			}
		}
		t.Fatalf("crew request %q not created", item)
		return store.CrewRequest{}
	}
	pipe := request(plumbing, "PVC 管", "2026-12-14")
	handled := request(plumbing, "水電膠帶", "2026-12-14")
	request(plumbing, "開關面板", "2026-12-15")
	request(plumbing, "插座", "")
	archived := request(carpentry, "角材", "2026-12-14")
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/handle", handled.ID), map[string]any{"reply": "明天帶過去"}, http.StatusOK, nil)

	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-14", nil, http.StatusOK, &reminders)
	if len(reminders.CrewRequests) != 2 || reminders.CrewRequests[0].ID != pipe.ID || reminders.CrewRequests[1].ID != archived.ID {
		t.Fatalf("crew requests = %+v", reminders.CrewRequests)
	}
	first := reminders.CrewRequests[0]
	if first.CaseName != "王宅" || first.CaseID != home || first.Trade != "水電" || first.Item != "PVC 管" || first.Quantity != "10 支" || first.PhotoIDs == nil {
		t.Fatalf("first crew request = %+v", first)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", other), nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-14", nil, http.StatusOK, &reminders)
	if len(reminders.CrewRequests) != 1 || reminders.CrewRequests[0].ID != pipe.ID {
		t.Fatalf("archived case requests should be hidden: %+v", reminders.CrewRequests)
	}
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-20", nil, http.StatusOK, &reminders)
	if reminders.CrewRequests == nil || len(reminders.CrewRequests) != 0 {
		t.Fatalf("empty day = %+v", reminders.CrewRequests)
	}
}
