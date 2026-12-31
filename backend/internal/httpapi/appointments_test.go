package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseAppointmentsCRUDAndValidation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/appointments?from=2026-12-01&to=2026-12-31", nil, http.StatusUnauthorized, nil)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 17, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	path := fmt.Sprintf("/api/cases/%d/appointments", caseID)

	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-20", Title: " "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "12/20", Title: "丈量"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "25:00", Title: "丈量"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-20", Title: strings.Repeat("長", 101)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"startsOn": "2026-12-20", "title": "丈量", "cost": 100}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/cases/999999/appointments", store.AppointmentInput{StartsOn: "2026-12-20", Title: "丈量"}, http.StatusNotFound, nil)

	var tiles, measure store.Appointment
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "14:00", Title: " 選材 ", Place: "冠軍建材台北店", Note: "約 2 小時"}, http.StatusCreated, &tiles)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-18", Title: "丈量"}, http.StatusCreated, &measure)
	if tiles.Title != "選材" || tiles.CaseName != "王宅" || tiles.StartsAt != "14:00" {
		t.Fatalf("created = %+v", tiles)
	}

	var listed caseAppointments
	tc.do(http.MethodGet, path, nil, http.StatusOK, &listed)
	if len(listed.Appointments) != 2 || listed.Appointments[0].ID != measure.ID || listed.ProgressToken == "" {
		t.Fatalf("listed = %+v", listed)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	tc.do(http.MethodGet, path, nil, http.StatusOK, &listed)
	if listed.ProgressToken != link.Token {
		t.Fatalf("progress token = %q, want %q", listed.ProgressToken, link.Token)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/appointments/%d", measure.ID), store.AppointmentInput{StartsOn: "2026-12-22", StartsAt: "09:30", Title: "驗收"}, http.StatusOK, &measure)
	if measure.Title != "驗收" || measure.StartsOn != "2026-12-22" {
		t.Fatalf("updated = %+v", measure)
	}
	tc.do(http.MethodPut, "/api/appointments/999999", store.AppointmentInput{StartsOn: "2026-12-22", Title: "驗收"}, http.StatusNotFound, nil)

	var between []store.Appointment
	tc.do(http.MethodGet, "/api/appointments?from=2026-12-20&to=2026-12-21", nil, http.StatusOK, &between)
	if len(between) != 1 || between[0].ID != tiles.ID {
		t.Fatalf("between = %+v", between)
	}
	tc.do(http.MethodGet, "/api/appointments?from=bad&to=2026-12-21", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/appointments?from=2026-12-01&to=2026-12-31", nil, http.StatusOK, &between)
	if len(between) != 0 {
		t.Fatalf("archived case appointments should be hidden: %+v", between)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/appointments/%d", tiles.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/appointments/%d", tiles.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, path, nil, http.StatusOK, &listed)
	if len(listed.Appointments) != 1 {
		t.Fatalf("after delete = %+v", listed)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, path, nil, http.StatusNotFound, nil)
}

func TestProgressShowsUpcomingAppointmentsWithoutLeaks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 17, 0, 0, 0, time.UTC)
	caseID := tc.newCase("林宅")
	path := fmt.Sprintf("/api/cases/%d/appointments", caseID)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-13", Title: "昨天的丈量"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-16", StartsAt: "10:00", Title: "家電進場", Note: "請留人在家"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-14", Title: "水電確認", Place: "現場"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "水電", CrewName: "王師傅", CrewPhone: "0911-000-111", StartsOn: "2026-12-14", EndsOn: "2026-12-15",
	}, http.StatusCreated, nil)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)

	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	var view struct {
		Progress struct {
			Appointments []map[string]any `json:"appointments"`
		} `json:"progress"`
	}
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	titles := []string{}
	for _, appointment := range view.Progress.Appointments {
		titles = append(titles, appointment["title"].(string))
		for _, hidden := range []string{"caseId", "createdAt"} {
			if _, ok := appointment[hidden]; ok {
				t.Errorf("share appointment should not expose %q: %v", hidden, appointment)
			}
		}
	}
	if got := fmt.Sprint(titles); got != "[水電確認 家電進場]" {
		t.Fatalf("upcoming from Taipei today = %s", got)
	}
	for _, leak := range []string{"0911-000-111", "王師傅"} {
		if strings.Contains(string(raw), leak) {
			t.Errorf("progress share leaks %q", leak)
		}
	}
}

func TestCalendarFeedListsClientAppointments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("陳宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), store.CaseInput{Name: "陳宅", Address: "新北市板橋區文化路 1 號"}, http.StatusOK, nil)
	path := fmt.Sprintf("/api/cases/%d/appointments", caseID)
	var timed, allDay store.Appointment
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-15", StartsAt: "09:30", Title: "丈量"}, http.StatusCreated, &timed)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-18", Title: "選材", Place: "冠軍建材", Note: "帶平面圖"}, http.StatusCreated, &allDay)

	token := tc.calendarFeedToken(http.MethodPost)
	_, body := tc.anonymous().getCalendar(calendarPath(token), "", http.StatusOK)
	unfolded := strings.ReplaceAll(body, "\r\n ", "")
	wants := []string{
		fmt.Sprintf("UID:appointment-%d@interior-design\r\n", timed.ID),
		"DTSTART:20261215T013000Z\r\nDTEND:20261215T023000Z\r\nSUMMARY:業主到場｜丈量（陳宅）\r\nLOCATION:新北市板橋區文化路 1 號\r\n",
		fmt.Sprintf("UID:appointment-%d@interior-design\r\n", allDay.ID),
		"DTSTART;VALUE=DATE:20261218\r\nDTEND;VALUE=DATE:20261219\r\nSUMMARY:業主到場｜選材（陳宅）\r\nLOCATION:冠軍建材\r\nDESCRIPTION:帶平面圖\r\n",
	}
	for _, want := range wants {
		if !strings.Contains(unfolded, want) {
			t.Errorf("feed missing %q\n%s", want, unfolded)
		}
	}
}

func TestClientRepliesToAppointmentAndDesignerResolves(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 17, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")
	path := fmt.Sprintf("/api/cases/%d/appointments", caseID)
	var tiles, measure, past, foreign store.Appointment
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "14:00", Title: "選材"}, http.StatusCreated, &tiles)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-18", Title: "丈量"}, http.StatusCreated, &measure)
	tc.do(http.MethodPost, path, store.AppointmentInput{StartsOn: "2026-12-10", Title: "過去的行程"}, http.StatusCreated, &past)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", otherID), store.AppointmentInput{StartsOn: "2026-12-20", Title: "別案"}, http.StatusCreated, &foreign)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	reply := func(id int64) string { return fmt.Sprintf("/api/share/%s/appointments/%d/reply", link.Token, id) }

	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: " ", Status: store.AppointmentReplyOK}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: "王太太", Status: "maybe"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-12"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-22", StartsAt: "9am"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-22", Message: strings.Repeat("長", 101)}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, reply(tiles.ID), map[string]any{"name": "王太太", "status": "ok", "extra": 1}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, reply(foreign.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyOK}, http.StatusNotFound, nil)
	client.do(http.MethodPost, reply(past.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyOK}, http.StatusConflict, nil)

	var view shareView
	client.do(http.MethodPost, reply(measure.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyOK, StartsOn: "2026-12-30"}, http.StatusOK, &view)
	if got := view.Progress.Appointments[0]; got.ID != measure.ID || got.Reply == nil || got.Reply.Status != store.AppointmentReplyOK || got.Reply.StartsOn != "" {
		t.Fatalf("ok reply = %+v", got)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-22", Message: " 那天要上班 "}, http.StatusOK, &view)
	if got := view.Progress.Appointments[1].Reply; got == nil || got.StartsOn != "2026-12-22" || got.Message != "那天要上班" || got.By != "王太太" {
		t.Fatalf("reschedule reply = %+v", got)
	}

	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	for _, c := range cases {
		if c.ID == caseID && c.Summary.AppointmentRequests != 1 {
			t.Fatalf("summary = %+v", c.Summary)
		}
	}
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	got := []string{}
	for _, activity := range activities {
		got = append(got, string(activity.Kind)+":"+activity.By+":"+activity.Title+":"+activity.Detail)
	}
	if fmt.Sprint(got) != "[appointment_reschedule:王太太:選材改到 12/22:那天要上班 appointment_ok:王太太:丈量 12/18:]" {
		t.Fatalf("activity = %v", got)
	}
	if activities[0].Appointment == nil || activities[0].Appointment.ID != tiles.ID || activities[1].Appointment != nil {
		t.Fatalf("activity appointment = %+v", activities)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/reschedule/accept", measure.ID), nil, http.StatusConflict, nil)
	var accepted store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/reschedule/accept", tiles.ID), nil, http.StatusOK, &accepted)
	if accepted.StartsOn != "2026-12-22" || accepted.StartsAt != "14:00" || accepted.Reply != nil {
		t.Fatalf("accepted = %+v", accepted)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/reschedule/accept", tiles.ID), nil, http.StatusConflict, nil)

	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-23", StartsAt: "10:30"}, http.StatusOK, nil)
	var dismissed store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/reschedule/dismiss", tiles.ID), nil, http.StatusOK, &dismissed)
	if dismissed.StartsOn != "2026-12-22" || dismissed.Reply != nil {
		t.Fatalf("dismissed = %+v", dismissed)
	}
	client.do(http.MethodPost, reply(tiles.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-23", StartsAt: "10:30"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/reschedule/accept", tiles.ID), nil, http.StatusOK, &accepted)
	if accepted.StartsOn != "2026-12-23" || accepted.StartsAt != "10:30" {
		t.Fatalf("accepted with time = %+v", accepted)
	}

	var edited store.Appointment
	tc.do(http.MethodPut, fmt.Sprintf("/api/appointments/%d", measure.ID), store.AppointmentInput{StartsOn: "2026-12-18", Title: "丈量", Note: "帶平面圖"}, http.StatusOK, &edited)
	if edited.Reply == nil {
		t.Fatalf("editing only the note should keep the reply: %+v", edited)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/appointments/%d", measure.ID), store.AppointmentInput{StartsOn: "2026-12-18", StartsAt: "10:00", Title: "丈量"}, http.StatusOK, &edited)
	if edited.Reply != nil {
		t.Fatalf("changing the time should clear the reply: %+v", edited)
	}
}

func TestDesignerMarksAppointmentAsAgreed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 14, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	input := store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "14:00", Title: "選材", Agreed: true}
	var appointment store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), input, http.StatusCreated, &appointment)
	if !appointment.Agreed || appointment.Prospect || appointment.Reply != nil {
		t.Fatalf("created = %+v", appointment)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	replyPath := fmt.Sprintf("/api/share/%s/appointments/%d/reply", link.Token, appointment.ID)
	reschedule := store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-22"}
	client.do(http.MethodPost, replyPath, reschedule, http.StatusOK, nil)
	var dismissed store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/reschedule/dismiss", appointment.ID), nil, http.StatusOK, &dismissed)
	if dismissed.Agreed || dismissed.Reply != nil {
		t.Fatalf("a client who asked to move has not agreed: %+v", dismissed)
	}

	client.do(http.MethodPost, replyPath, reschedule, http.StatusOK, nil)
	path := fmt.Sprintf("/api/appointments/%d", appointment.ID)
	tc.do(http.MethodPut, path, input, http.StatusOK, &appointment)
	if appointment.Agreed || appointment.Reply == nil || appointment.Reply.Status != store.AppointmentReplyReschedule {
		t.Fatalf("saving an old form must not drop the client's request: %+v", appointment)
	}
	input.StartsOn = "2026-12-22"
	tc.do(http.MethodPut, path, input, http.StatusOK, &appointment)
	if !appointment.Agreed || appointment.Reply != nil {
		t.Fatalf("a new time settled by phone is agreed: %+v", appointment)
	}
	client.do(http.MethodPost, replyPath, store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyOK, Seen: []string{appointment.Fingerprint()}}, http.StatusOK, nil)
	tc.do(http.MethodPut, path, input, http.StatusOK, &appointment)
	if appointment.Reply == nil || appointment.Reply.By != "王太太" {
		t.Fatalf("the client's own reply stays: %+v", appointment)
	}
}

func TestAcceptingAnswersOnlyTheTimeTheDesignerSaw(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("改時間宅")
	var visit store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "14:00", Title: "選材"}, http.StatusCreated, &visit)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	ask := func(startsAt string) {
		tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", link.Token, visit.ID),
			store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-22", StartsAt: startsAt}, http.StatusOK, nil)
	}
	ask("10:00")
	ask("16:30")
	path := fmt.Sprintf("/api/appointments/%d/reschedule/", visit.ID)
	seen := store.AppointmentWish{StartsOn: "2026-12-22", StartsAt: "10:00"}

	var refused errorResponse
	tc.do(http.MethodPost, path+"accept", seen, http.StatusConflict, &refused)
	if refused.Error != "content_changed" || !strings.Contains(refused.Message, "業主剛改了想要的時間") {
		t.Fatalf("the designer is told %+v", refused)
	}
	tc.do(http.MethodPost, path+"dismiss", seen, http.StatusConflict, nil)

	var accepted store.Appointment
	tc.do(http.MethodPost, path+"accept", store.AppointmentWish{StartsOn: "2026-12-22", StartsAt: "16:30"}, http.StatusOK, &accepted)
	if accepted.StartsOn != "2026-12-22" || accepted.StartsAt != "16:30" || accepted.Reply != nil {
		t.Fatalf("accepted = %+v", accepted)
	}
}
