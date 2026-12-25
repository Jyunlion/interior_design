package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const weekFrom = "2026-12-07"

func (tc *testClient) crewWeek(from string) map[string]store.CrewWeekPerson {
	tc.t.Helper()
	var week store.CrewWeek
	tc.do(http.MethodGet, "/api/crew-week?from="+from, nil, http.StatusOK, &week)
	people := map[string]store.CrewWeekPerson{}
	for _, person := range week.People {
		people[person.Name] = person
	}
	return people
}

func (tc *testClient) tellDates(person store.CrewWeekPerson) time.Time {
	tc.t.Helper()
	input := store.CrewDatesToldInput{}
	for _, visit := range person.Visits {
		input.Visits = append(input.Visits, store.CrewDatesTold{ID: visit.ID, StartsOn: visit.StartsOn, EndsOn: visit.EndsOn})
	}
	var told store.CrewDatesToldResult
	tc.do(http.MethodPost, "/api/crew-dates-told", input, http.StatusOK, &told)
	return told.SentAt
}

func (tc *testClient) moveVisit(caseID, id int64, startsOn, endsOn string) {
	tc.t.Helper()
	input := tc.caseScheduleEntry(caseID, id).CrewAssignmentInput
	input.StartsOn, input.EndsOn = startsOn, endsOn
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", id), input, http.StatusOK, nil)
}

func TestCrewWeekMergesOnePersonAcrossCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/crew-week?from="+weekFrom, nil, http.StatusUnauthorized, nil)
	tc.login()
	wang, lin := tc.newCase("王宅"), tc.newCase("林宅")
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳志明", Phone: "0912-345-678", Aliases: []string{"阿明"}}, http.StatusCreated, &contact)
	tc.assign(wang, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-09", EndsOn: "2026-12-10"})
	tc.assign(lin, store.CrewAssignmentInput{Trade: "水電", CrewName: "明哥", CrewPhone: "0912345678", StartsOn: "2026-12-03", EndsOn: "2026-12-07"})
	tc.assign(wang, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", CrewPhone: "02-1", StartsOn: "2026-12-11"})
	tc.assign(lin, store.CrewAssignmentInput{Trade: "油漆", CrewName: "漆師傅", CrewPhone: "021", StartsOn: "2026-12-12"})
	tc.assign(wang, store.CrewAssignmentInput{Trade: "清潔", StartsOn: "2026-12-11"})
	tc.assign(wang, store.CrewAssignmentInput{Trade: "木作", CrewName: "下下週的", StartsOn: "2026-12-14"})
	tc.assign(wang, store.CrewAssignmentInput{Trade: "泥作", CrewName: "只剩週日", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})

	people := tc.crewWeek(weekFrom)
	if len(people) != 3 {
		t.Fatalf("people = %+v", people)
	}
	ming := people["陳志明"]
	if ming.ContactID != contact.ID || len(ming.Visits) != 2 || ming.Visits[0].CaseName != "林宅" || ming.Visits[1].StartsOn != "2026-12-09" || ming.State != store.CrewWeekUnsent {
		t.Fatalf("merged by alias and phone = %+v", ming)
	}
	if painter := people["阿漆"]; len(painter.Visits) != 2 || painter.ContactID != 0 {
		t.Fatalf("merged by phone without a contact = %+v", painter)
	}
	if people["清潔師傅"].State != store.CrewWeekUnsent {
		t.Fatalf("unnamed crew = %+v", people)
	}

	var week, again store.CrewWeek
	tc.do(http.MethodPost, "/api/crew-week/links", store.CrewWeekLinksInput{From: weekFrom}, http.StatusOK, &week)
	tc.do(http.MethodPost, "/api/crew-week/links", store.CrewWeekLinksInput{From: weekFrom}, http.StatusOK, &again)
	for i, person := range week.People {
		if (person.ContactID != 0) != (person.ScheduleToken != "") || person.ScheduleToken != again.People[i].ScheduleToken {
			t.Fatalf("schedule link = %+v / %+v", person, again.People[i])
		}
		for j, visit := range person.Visits {
			if visit.ShareToken == "" || visit.ShareToken != again.People[i].Visits[j].ShareToken {
				t.Fatalf("visit link = %+v", visit)
			}
		}
	}
	tc.do(http.MethodGet, "/api/crew-week?from=soon", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", wang), nil, http.StatusOK, nil)
	if people := tc.crewWeek(weekFrom); len(people["陳志明"].Visits) != 1 || len(people["清潔師傅"].Visits) != 0 {
		t.Fatalf("archived case still listed = %+v", people)
	}
}

func TestCrewWeekFollowsWhatTheCrewWasTold(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	id := tc.assign(home, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-08", EndsOn: "2026-12-09"})
	crew, token := tc.anonymous(), tc.assignmentLink(id)
	state := func(from string) store.CrewWeekState {
		t.Helper()
		return tc.crewWeek(from)["阿木"].State
	}
	reminded := func(day string) bool {
		t.Helper()
		var reminders store.DayReminders
		tc.do(http.MethodGet, "/api/day-reminders?day="+day, nil, http.StatusOK, &reminders)
		return len(reminders.Crews) == 1 && reminders.Crews[0].SentAt != nil
	}

	sentAt := tc.tellDates(tc.crewWeek(weekFrom)["阿木"])
	if person := tc.crewWeek(weekFrom)["阿木"]; person.State != store.CrewWeekSent || person.SentAt == nil || !person.SentAt.Equal(sentAt) || !reminded("2026-12-08") {
		t.Fatalf("after sending = %+v", person)
	}
	undo := store.CrewDatesUntoldInput{VisitIDs: []int64{id}, SentAt: sentAt}
	tc.do(http.MethodPost, "/api/crew-dates-told/undo", undo, http.StatusNoContent, nil)
	if got := state(weekFrom); got != store.CrewWeekUnsent || reminded("2026-12-08") {
		t.Fatalf("after undo = %s", got)
	}

	tc.tellDates(tc.crewWeek(weekFrom)["阿木"])
	tc.moveVisit(home, id, "2026-12-15", "2026-12-16")
	moved := tc.crewWeek(weekFrom)["阿木"]
	if moved.State != store.CrewWeekChanged || moved.Visits[0].Before == nil || moved.Visits[0].Before.StartsOn != "2026-12-08" || moved.Visits[0].StartsOn != "2026-12-15" {
		t.Fatalf("moved out of the week = %+v", moved)
	}
	if got := state("2026-12-14"); got != store.CrewWeekChanged || reminded("2026-12-15") {
		t.Fatalf("in the new week = %s", got)
	}
	*tc.clock = tc.clock.Add(time.Minute)
	resentAt := tc.tellDates(moved)
	if people := tc.crewWeek(weekFrom); len(people) != 0 || state("2026-12-14") != store.CrewWeekSent {
		t.Fatalf("after telling the new dates = %+v", people)
	}
	tc.do(http.MethodPost, "/api/crew-dates-told/undo", store.CrewDatesUntoldInput{VisitIDs: []int64{id}, SentAt: resentAt}, http.StatusNoContent, nil)
	if got := state(weekFrom); got != store.CrewWeekChanged {
		t.Fatalf("undoing the second message = %s", got)
	}

	crew.do(http.MethodPost, "/api/share/"+token+"/reschedule", map[string]any{"name": "阿木", "startsOn": "2026-12-17", "endsOn": "", "reason": "別案延後"}, http.StatusOK, nil)
	if got := state("2026-12-14"); got != store.CrewWeekReschedule {
		t.Fatalf("after asking to reschedule = %s", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/dismiss", id), nil, http.StatusOK, nil)
	if _, err := tc.store.ConfirmCrewAssignment(context.Background(), id, store.Requester{Name: "阿木", Seen: []string{crew.shareView(token).Fingerprint}}); err != nil {
		t.Fatal(err)
	}
	if got := state("2026-12-14"); got != store.CrewWeekConfirmed {
		t.Fatalf("after confirming = %s", got)
	}
	tc.moveVisit(home, id, "2026-12-18", "2026-12-18")
	if person := tc.crewWeek("2026-12-14")["阿木"]; person.State != store.CrewWeekChanged || person.Visits[0].Before.StartsOn != "2026-12-15" {
		t.Fatalf("changed after confirming = %+v", person)
	}

	replaced := tc.caseScheduleEntry(home, id).CrewAssignmentInput
	replaced.CrewName = "阿土"
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", id), replaced, http.StatusOK, nil)
	if person := tc.crewWeek("2026-12-14")["阿土"]; person.State != store.CrewWeekUnsent || person.SentAt != nil {
		t.Fatalf("a replacement was never told = %+v", person)
	}
	*tc.clock = time.Date(2026, 12, 19, 1, 0, 0, 0, time.UTC)
	if people := tc.crewWeek("2026-12-14"); len(people) != 0 {
		t.Fatalf("visits already over = %+v", people)
	}
	tc.do(http.MethodPost, "/api/crew-dates-told", store.CrewDatesToldInput{}, http.StatusBadRequest, nil)
}

func TestCrewWeekKeepsAToldVisitMovedToADayOff(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	id := tc.assign(home, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-08"})
	tc.assign(home, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-13"})
	tc.tellDates(tc.crewWeek(weekFrom)["阿木"])
	tc.moveVisit(home, id, "2026-12-13", "2026-12-13")
	people := tc.crewWeek(weekFrom)
	if moved := people["阿木"]; moved.State != store.CrewWeekChanged || moved.Visits[0].Before.StartsOn != "2026-12-08" {
		t.Fatalf("told visit moved to a Sunday = %+v", moved)
	}
	if _, listed := people["阿漆"]; listed {
		t.Fatalf("a visit without working days and never told = %+v", people["阿漆"])
	}
}

func TestCrewWeekNeverCarriesClientsOrMoney(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.Case
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "信義案", "clientName": "業主大明", "clientPhone": "0987-654-321", "address": "台北市信義路 1 號"}, http.StatusCreated, &home)
	pay := int64(98765)
	tc.assign(home.ID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-08", AgreedPay: &pay})
	body := tc.rawGet("/api/crew-week?from=" + weekFrom)
	for _, secret := range []string{"業主大明", "0987-654-321", "98765"} {
		if strings.Contains(body, secret) {
			t.Errorf("crew week carries %s: %s", secret, body)
		}
	}
}
