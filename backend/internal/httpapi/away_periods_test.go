package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) goAway(input store.AwayPeriodInput) store.AwayPeriod {
	tc.t.Helper()
	var period store.AwayPeriod
	tc.do(http.MethodPost, "/api/away-periods", input, http.StatusCreated, &period)
	return period
}

func (tc *testClient) awayPlan(id int64) store.AwayPlan {
	tc.t.Helper()
	var plan store.AwayPlan
	tc.do(http.MethodGet, fmt.Sprintf("/api/away-periods/%d", id), nil, http.StatusOK, &plan)
	return plan
}

func TestAwayPlanListsWhatFallsInThoseDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	milestones := tc.setMilestones(caseID, 300000, 700000)
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2027-01-07", EndsOn: "2027-01-13"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "只有週日", StartsOn: "2027-01-10", EndsOn: "2027-01-11"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "清潔", CrewName: "之後才來", StartsOn: "2027-01-20", EndsOn: "2027-01-21"})
	tc.setTrigger(milestones[1].ID, domain.BillingTriggerTradeStart, "木作", http.StatusOK)
	appointments := fmt.Sprintf("/api/cases/%d/appointments", caseID)
	tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2027-01-08", StartsAt: "10:00", Title: "丈量", Note: "帶鑰匙"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2027-01-12", Title: "驗收"}, http.StatusCreated, nil)
	orders := fmt.Sprintf("/api/cases/%d/material-orders", caseID)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "磁磚", Vendor: "冠軍", OrderedOn: "2026-12-01", ExpectedOn: "2027-01-09"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "燈具", Vendor: "光明", OrderedOn: "2026-12-01", ExpectedOn: "2027-01-15"}, http.StatusCreated, nil)
	todos := fmt.Sprintf("/api/cases/%d/todos", caseID)
	tc.do(http.MethodPost, todos, map[string]any{"title": "叫料", "dueOn": "2027-01-07"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, todos, map[string]any{"title": "回來再做", "dueOn": "2027-01-18"}, http.StatusCreated, nil)
	schedule := tc.read("/api/schedule?from=2027-01-01&to=2027-01-31")

	period := tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10", Note: " 帶爸媽去日本 "})
	if period.Note != "帶爸媽去日本" {
		t.Fatalf("note = %q", period.Note)
	}
	plan := tc.awayPlan(period.ID)
	if len(plan.Crews) != 1 || plan.Crews[0].CrewName != "阿木" || plan.Crews[0].From != "2027-01-07" || plan.Crews[0].To != "2027-01-09" {
		t.Fatalf("crews on site = %+v", plan.Crews)
	}
	if len(plan.Appointments) != 1 || plan.Appointments[0].Title != "丈量" {
		t.Fatalf("appointments = %+v", plan.Appointments)
	}
	if len(plan.Installments) != 1 || plan.Installments[0].MilestoneID != milestones[1].ID || plan.Installments[0].Amount != 700000 || plan.Installments[0].On != "2027-01-07" || plan.Installments[0].Ready {
		t.Fatalf("installments = %+v", plan.Installments)
	}
	if len(plan.Deliveries) != 1 || plan.Deliveries[0].Vendor != "冠軍" {
		t.Fatalf("deliveries = %+v", plan.Deliveries)
	}
	if len(plan.FollowUps) != 1 || plan.FollowUps[0].Kind != store.AwayFollowTodo || plan.FollowUps[0].Title != "叫料" {
		t.Fatalf("follow-ups = %+v", plan.FollowUps)
	}
	if after := tc.read("/api/schedule?from=2027-01-01&to=2027-01-31"); after != schedule {
		t.Fatalf("days away changed the schedule: %s", firstDifference(schedule, after))
	}
}

func TestTellingAboutDaysAwayIsRemembered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	period := tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10"})
	path := fmt.Sprintf("/api/away-periods/%d", period.ID)
	for _, person := range []string{"case:12", "crew:阿木"} {
		tc.do(http.MethodPost, path+"/sent", store.AwaySentInput{Person: person}, http.StatusOK, nil)
	}
	for _, person := range []string{"", "crew: ", "case:abc", "somebody", "crew:" + strings.Repeat("木", 200)} {
		tc.do(http.MethodPost, path+"/sent", store.AwaySentInput{Person: person}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPost, "/api/away-periods/99999/sent", store.AwaySentInput{Person: "case:12"}, http.StatusNotFound, nil)

	tc.do(http.MethodPut, path, store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10", Note: "日本"}, http.StatusOK, nil)
	if sent := tc.awayPlan(period.ID).Sent; len(sent) != 2 || sent[0].Person != "case:12" || sent[0].SentAt.IsZero() {
		t.Fatalf("a new private note forgot who was told: %+v", sent)
	}
	tc.do(http.MethodPut, path, store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-12", Note: "日本"}, http.StatusOK, nil)
	if sent := tc.awayPlan(period.ID).Sent; len(sent) != 0 {
		t.Fatalf("people told the old days still count: %+v", sent)
	}
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, path, nil, http.StatusNotFound, nil)
	tc.do(http.MethodPut, path, store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10"}, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusNotFound, nil)
}

func TestDaysAwayRefuseWrongRanges(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.do(http.MethodGet, "/api/away-periods", nil, http.StatusUnauthorized, nil)
	tc.login()
	period := tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10"})
	for _, input := range []store.AwayPeriodInput{
		{StartsOn: "2027-01-20", EndsOn: "2027-01-19"},
		{StartsOn: "", EndsOn: "2027-01-19"},
		{StartsOn: "2027-02-01", EndsOn: "2027-04-04"},
		{StartsOn: "2027-01-10", EndsOn: "2027-01-10"},
		{StartsOn: "2027-02-01", EndsOn: "2027-02-01", Note: strings.Repeat("字", 201)},
	} {
		tc.do(http.MethodPost, "/api/away-periods", input, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/away-periods/%d", period.ID), store.AwayPeriodInput{StartsOn: "2027-01-08", EndsOn: "2027-01-11"}, http.StatusOK, nil)
	tc.goAway(store.AwayPeriodInput{StartsOn: "2027-02-01", EndsOn: "2027-04-03"})
}

func TestClientLinkCarriesDaysAwayWithoutTheNote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2027-01-05", Title: "丈量"}, http.StatusCreated, nil)
	token := tc.progressToken(caseID)
	tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10", Note: "住院檢查"})
	tc.goAway(store.AwayPeriodInput{StartsOn: "2026-11-01", EndsOn: "2026-11-02"})
	client := tc.anonymous()
	view := client.shareView(token)
	if away := view.Progress.Appointments[0].DaysAway; len(away) != 1 || away[0] != (store.ShareAwayDays{StartsOn: "2027-01-07", EndsOn: "2027-01-10"}) {
		t.Fatalf("days away on the client link = %+v", away)
	}
	if body := client.read("/api/share/" + token); strings.Contains(body, "住院檢查") {
		t.Fatalf("the private note is on the client link: %s", body)
	}
}

func TestCalendarFeedShowsDaysAwayWithoutTheNote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	path := calendarPath(tc.calendarFeedToken(http.MethodPost))
	tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10", Note: "住院檢查"})
	body := tc.read(path)
	for _, want := range []string{"SUMMARY:我不在", "DTSTART;VALUE=DATE:20270107", "DTEND;VALUE=DATE:20270111"} {
		if !strings.Contains(body, want) {
			t.Fatalf("feed misses %q:\n%s", want, body)
		}
	}
	if strings.Contains(body, "住院檢查") {
		t.Fatalf("the private note is in the feed:\n%s", body)
	}
}

func (tc *testClient) tellAway(period store.AwayPeriod, person string) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/away-periods/%d/sent", period.ID), store.AwaySentInput{Person: person}, http.StatusOK, nil)
}

func (tc *testClient) dayReminderVisits(day string) []store.AppointmentReminder {
	tc.t.Helper()
	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day="+day, nil, http.StatusOK, &reminders)
	return reminders.Appointments
}

func TestAVisitTheClientWasToldWillMoveIsNoLongerOn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	appointments := fmt.Sprintf("/api/cases/%d/appointments", caseID)
	var visit, later store.Appointment
	tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2027-01-08", StartsAt: "10:00", Title: "丈量", Agreed: true}, http.StatusCreated, &visit)
	tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2027-01-20", Title: "選材", Agreed: true}, http.StatusCreated, &later)
	token := tc.progressToken(caseID)
	feed := calendarPath(tc.calendarFeedToken(http.MethodPost))
	period := tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10"})
	if reminders := tc.dayReminderVisits("2027-01-08"); len(reminders) != 1 || reminders[0].Moving {
		t.Fatalf("a visit nobody was told about = %+v", reminders)
	}

	tc.tellAway(period, fmt.Sprintf("case:%d", caseID))
	if reminders := tc.dayReminderVisits("2027-01-08"); len(reminders) != 1 || !reminders[0].Moving {
		t.Fatalf("the visit does not say it moves: %+v", reminders)
	}
	if plan := tc.awayPlan(period.ID); !plan.Appointments[0].Moving {
		t.Fatalf("the plan does not say it moves: %+v", plan.Appointments)
	}
	if body := tc.read(feed); !strings.Contains(body, "SUMMARY:要改時間｜業主到場｜丈量") || strings.Contains(body, "要改時間｜業主到場｜選材") {
		t.Fatalf("feed:\n%s", body)
	}
	client := tc.anonymous()
	shared := client.shareView(token).Progress.Appointments
	if !shared[0].Moving || shared[1].Moving {
		t.Fatalf("client link = %+v", shared)
	}
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", token, visit.ID), store.AppointmentReplyInput{Name: "王小姐", Status: store.AppointmentReplyOK, Seen: []string{visit.Fingerprint()}}, http.StatusConflict, nil)
	var agenda struct{ Next *store.AgendaAppointment }
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/meeting-agenda", caseID), nil, http.StatusOK, &agenda)
	if agenda.Next == nil || agenda.Next.StartsOn != "2027-01-20" {
		t.Fatalf("the agenda is for %+v", agenda.Next)
	}

	update := func(input store.AppointmentInput) store.Appointment {
		var saved store.Appointment
		tc.do(http.MethodPut, fmt.Sprintf("/api/appointments/%d", visit.ID), input, http.StatusOK, &saved)
		return saved
	}
	if saved := update(store.AppointmentInput{StartsOn: "2027-01-08", StartsAt: "10:00", Title: "丈量", Note: "帶鑰匙"}); !saved.Moving {
		t.Fatal("a new note made the visit count again")
	}
	if saved := update(store.AppointmentInput{StartsOn: "2027-01-08", StartsAt: "10:00", Title: "丈量", Agreed: true}); saved.Moving || !saved.Agreed {
		t.Fatalf("agreeing on the same time after all = %+v", saved)
	}
	tc.tellAway(period, fmt.Sprintf("case:%d", caseID))
	if saved := update(store.AppointmentInput{StartsOn: "2027-01-12", StartsAt: "10:00", Title: "丈量"}); saved.Moving {
		t.Fatal("a new day still counts as moving")
	}
}

func TestTheClientsNewTimeSettlesAMovingVisit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	var visit store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2027-01-08", StartsAt: "10:00", Title: "丈量"}, http.StatusCreated, &visit)
	token := tc.progressToken(caseID)
	tc.tellAway(tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10"}), fmt.Sprintf("case:%d", caseID))
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", token, visit.ID), store.AppointmentReplyInput{Name: "王小姐", Status: store.AppointmentReplyReschedule, StartsOn: "2027-01-12"}, http.StatusOK, nil)
	var moved store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/reschedule/accept", visit.ID), nil, http.StatusOK, &moved)
	if moved.Moving || moved.StartsOn != "2027-01-12" {
		t.Fatalf("after accepting = %+v", moved)
	}
}

func TestANewClientToldToMoveIsWaitingForANewTime(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("陳先生", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	meeting := fmt.Sprintf("/api/client-intakes/%d/meeting", intake.ID)
	tc.do(http.MethodPut, meeting, store.IntakeMeetingInput{MeetingOn: "2027-01-08", MeetingAt: "14:00"}, http.StatusOK, nil)
	tc.tellAway(tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10"}), fmt.Sprintf("intake:%d", intake.ID))
	if reminders := tc.dayReminderVisits("2027-01-08"); len(reminders) != 1 || !reminders[0].Moving {
		t.Fatalf("reminders = %+v", reminders)
	}
	if leads := tc.read("/api/leads"); strings.Contains(leads, "2027-01-08") {
		t.Fatalf("the lead still says it is booked: %s", leads)
	}
	var saved store.ClientIntake
	tc.do(http.MethodPut, meeting, store.IntakeMeetingInput{MeetingOn: "2027-01-08", MeetingAt: "14:00"}, http.StatusOK, &saved)
	if saved.MeetingMoving {
		t.Fatal("a time written down again still counts as moving")
	}
}

func TestAwayPlanOffersOtherClientsWhoseSiteIsBeingBuilt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	building, visited, designing := tc.newCase("施工中"), tc.newCase("有約"), tc.newCase("設計中")
	for _, id := range []int64{building, visited} {
		tc.assign(id, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-10", EndsOn: "2027-01-13"})
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", visited), store.AppointmentInput{StartsOn: "2027-01-08", Title: "丈量"}, http.StatusCreated, nil)
	plan := tc.awayPlan(tc.goAway(store.AwayPeriodInput{StartsOn: "2027-01-07", EndsOn: "2027-01-10"}).ID)
	if len(plan.OtherClients) != 1 || plan.OtherClients[0].CaseID != building || plan.OtherClients[0].CaseName != "施工中" {
		t.Fatalf("other clients = %+v, not %d", plan.OtherClients, designing)
	}
}
