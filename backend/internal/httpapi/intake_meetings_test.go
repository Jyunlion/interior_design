package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) setIntakeMeeting(id int64, on, at string, wantStatus int) store.ClientIntake {
	tc.t.Helper()
	var intake store.ClientIntake
	target := any(&intake)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-intakes/%d/meeting", id), store.IntakeMeetingInput{MeetingOn: on, MeetingAt: at}, wantStatus, target)
	return intake
}

func (tc *testClient) visitsOn(day string) []store.Appointment {
	tc.t.Helper()
	var visits []store.Appointment
	tc.do(http.MethodGet, "/api/appointments?from="+day+"&to="+day, nil, http.StatusOK, &visits)
	return visits
}

func TestIntakeMeetingReplacesTheWaitAndFollowsIntoTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 22, 2, 0, 0, 0, time.UTC)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	tc.setIntakeMeeting(intake.ID, "2026-12-28", "", http.StatusConflict)
	client := tc.anonymous()
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	for _, invalid := range [][2]string{{"", "14:00"}, {"12/28", ""}, {"2026-12-28", "下午"}} {
		tc.setIntakeMeeting(intake.ID, invalid[0], invalid[1], http.StatusBadRequest)
	}
	tc.setIntakeMeeting(intake.ID+1, "2026-12-28", "", http.StatusNotFound)
	client.do(http.MethodPut, fmt.Sprintf("/api/client-intakes/%d/meeting", intake.ID), store.IntakeMeetingInput{MeetingOn: "2026-12-28"}, http.StatusUnauthorized, nil)

	if saved := tc.setIntakeMeeting(intake.ID, "2026-12-28", "14:00", http.StatusOK); saved.MeetingOn != "2026-12-28" || saved.MeetingAt != "14:00" {
		t.Fatalf("saved meeting = %+v", saved)
	}
	arranged := tc.wantLead("王小姐", leadIntakeSubmitted, leadWaitsForClient, leadCreateCase)
	if arranged.NextAppointment == nil || arranged.NextAppointment.StartsOn != "2026-12-28" || arranged.Stale || arranged.MetOn != "" {
		t.Fatalf("arranged lead = %+v", arranged)
	}
	if visits := tc.visitsOn("2026-12-28"); len(visits) != 1 || visits[0].IntakeID != intake.ID || visits[0].CaseName != "王小姐" || visits[0].StartsAt != "14:00" {
		t.Fatalf("visits = %+v", visits)
	}
	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-28", nil, http.StatusOK, &reminders)
	if len(reminders.Appointments) != 1 || reminders.Appointments[0].IntakeID != intake.ID || reminders.Appointments[0].StartsAt != "14:00" ||
		reminders.Appointments[0].Place != "台北市大安區復興南路 1 號" || reminders.Appointments[0].ClientName != "王小姐" || reminders.Appointments[0].ClientPhone != "0912345678" {
		t.Fatalf("day reminders = %+v", reminders.Appointments)
	}
	if body := client.rawGet("/api/share/" + intake.Token); strings.Contains(body, "meetingOn") {
		t.Fatalf("the prospect sees the recorded meeting: %s", body)
	}
	calendar := func() string {
		_, body := tc.anonymous().getCalendar(calendarPath(tc.calendarFeedToken(http.MethodPost)), "", http.StatusOK)
		return strings.ReplaceAll(body, "\r\n ", "")
	}
	event := "DTSTART:20261228T060000Z\r\nDTEND:20261228T070000Z\r\nSUMMARY:新客見面｜王小姐\r\nLOCATION:台北市大安區復興南路 1 號\r\n"
	if body := calendar(); !strings.Contains(body, event) {
		t.Fatalf("feed misses the meeting:\n%s", body)
	}

	tc.passDays(7)
	if passed := tc.wantLead("王小姐", leadIntakeSubmitted, leadWaitsForDesigner, leadCreateCase); passed.NextAppointment != nil || passed.IdleDays != 1 || passed.MetOn != "2026-12-28" {
		t.Fatalf("lead after the meeting = %+v", passed)
	}
	var c store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	visits := tc.visitsOn("2026-12-28")
	if len(visits) != 1 || visits[0].CaseID != c.ID || visits[0].IntakeID != 0 || visits[0].Title != "初次見面" || visits[0].StartsAt != "14:00" {
		t.Fatalf("carried visits = %+v", visits)
	}
	tc.setIntakeMeeting(intake.ID, "2026-12-30", "", http.StatusConflict)
}

func TestPausedOrClearedIntakeMeetingLeavesTheAppointments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	day := tc.clock.AddDate(0, 0, 3).Format(time.DateOnly)
	caseID := tc.newCase("林宅")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: day, StartsAt: "15:00", Title: "丈量"}, http.StatusCreated, nil)
	tc.setIntakeMeeting(intake.ID, day, "09:00", http.StatusOK)
	names := func() []string {
		var names []string
		for _, visit := range tc.visitsOn(day) {
			names = append(names, visit.CaseName)
		}
		return names
	}
	if got := names(); !slices.Equal(got, []string{"王小姐", "林宅"}) {
		t.Fatalf("visits in time order = %v", got)
	}
	path := fmt.Sprintf("/api/client-intakes/%d", intake.ID)
	tc.pause(path, "", http.StatusNoContent)
	if got := names(); !slices.Equal(got, []string{"林宅"}) {
		t.Fatalf("a paused lead has no meeting: %v", got)
	}
	tc.do(http.MethodPost, path+"/resume", nil, http.StatusNoContent, nil)
	tc.setIntakeMeeting(intake.ID, "", "", http.StatusOK)
	tc.wantLead("王小姐", leadIntakeSubmitted, leadWaitsForDesigner, leadCreateCase)
	if got := names(); !slices.Equal(got, []string{"林宅"}) {
		t.Fatalf("a cleared meeting is gone: %v", got)
	}
}

func (tc *testClient) caseFromAgreedMeeting(on, at, caseAddress string) store.Case {
	tc.t.Helper()
	intake := tc.newIntake("吳小姐", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	tc.setIntakeMeeting(intake.ID, on, at, http.StatusOK)
	var c store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{"name": "吳宅", "address": caseAddress}, http.StatusCreated, &c)
	return c
}

func TestCarriedMeetingStaysAgreedUntilItsTimeChanges(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 22, 2, 0, 0, 0, time.UTC)
	tc.login()
	c := tc.caseFromAgreedMeeting("2026-12-26", "14:00", "")
	visits := tc.visitsOn("2026-12-26")
	if len(visits) != 1 {
		t.Fatalf("visits = %+v", visits)
	}
	carried := visits[0]
	if !carried.Agreed || !carried.Prospect || carried.Reply != nil || carried.StartsAt != "14:00" || carried.Place != "台北市大安區復興南路 1 號" {
		t.Fatalf("carried = %+v", carried)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	if shared := client.shareView(link.Token).Progress.Appointments; len(shared) != 1 || !shared[0].Agreed || shared[0].Reply != nil {
		t.Fatalf("shared = %+v", shared)
	}
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	for _, activity := range activities {
		if activity.Kind == store.ActivityAppointmentOK {
			t.Fatalf("the client never replied: %+v", activity)
		}
	}

	path := fmt.Sprintf("/api/appointments/%d", carried.ID)
	input := store.AppointmentInput{StartsOn: "2026-12-26", StartsAt: "15:00", Title: carried.Title, Place: carried.Place}
	var moved store.Appointment
	tc.do(http.MethodPut, path, input, http.StatusOK, &moved)
	if moved.Agreed || moved.Reply != nil {
		t.Fatalf("a moved meeting needs a reply: %+v", moved)
	}
}

func TestCarriedMeetingLeavesThePlaceToTheCaseAddress(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 22, 2, 0, 0, 0, time.UTC)
	tc.login()
	tc.caseFromAgreedMeeting("2026-12-26", "14:00", "台北市大安區復興南路 1 號 5 樓")
	if visits := tc.visitsOn("2026-12-26"); len(visits) != 1 || visits[0].Place != "" {
		t.Fatalf("visits = %+v", visits)
	}
}
