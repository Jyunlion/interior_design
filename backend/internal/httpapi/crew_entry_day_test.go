package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestFirstWorkingDayIsTheSameOnEveryScreen(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 2, 0, 0, 0, time.UTC)
	tc.login()
	contact := tc.newContact(store.CrewContactInput{Name: "阿木", Trades: []string{"木作"}, Phone: "0911-000-111"})
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 300000, 700000)
	tc.requestPayment(ms[0].ID)
	carpentry := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", CrewPhone: "0911-000-111", StartsOn: "2026-12-27", EndsOn: "2026-12-30"})
	token := tc.assignmentLink(carpentry)
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeStart, "木作", http.StatusOK)
	tc.materialOrder(caseID, store.MaterialOrderInput{Item: "木地板", Vendor: "木材行", Trade: "木作", OrderedOn: "2026-12-20", ExpectedOn: "2026-12-29"})

	var detail caseDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	progress := tc.progressView(caseID).Progress
	crew := tc.anonymous().shareView(token).Crew
	var visits crewScheduleView
	tc.anonymous().do(http.MethodGet, "/api/share/"+tc.scheduleLinkFor(contact.ID), nil, http.StatusOK, &visits)
	reminders := func(day string) int {
		var answer store.DayReminders
		tc.do(http.MethodGet, "/api/day-reminders?day="+day, nil, http.StatusOK, &answer)
		return len(answer.Crews)
	}
	firstWithTrade := ""
	for _, day := range progress.WeekAhead {
		if len(day.Trades) > 0 {
			firstWithTrade = day.Date
			break
		}
	}
	var ordered struct {
		Orders []store.MaterialOrder `json:"orders"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/material-orders", caseID), nil, http.StatusOK, &ordered)
	orders := ordered.Orders
	var history store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", contact.ID), nil, http.StatusOK, &history)
	readiness := detail.Summary.CrewReadiness
	if len(visits.Schedule.Visits) != 1 || len(orders) != 1 || len(readiness) != 1 || len(history.Assignments) != 1 {
		t.Fatalf("visits %+v orders %+v readiness %+v history %+v", visits.Schedule.Visits, orders, readiness, history.Assignments)
	}
	for place, got := range map[string]string{
		"case page stage":        detail.Stage.FirstEntryOn,
		"progress link stage":    progress.Stage.FirstEntryOn,
		"progress link schedule": progress.Schedule[0].StartsOn,
		"progress link 7 days":   firstWithTrade,
		"designer schedule":      tc.scheduled(caseID, carpentry).StartsOn,
		"crew link":              crew.StartsOn,
		"my schedule":            visits.Schedule.Visits[0].StartsOn,
		"billing trigger":        tc.milestones(caseID)[1].Trigger.ExpectedOn,
		"material order":         orders[0].CrewStartsOn,
		"entry check":            readiness[0].StartsOn,
		"crew history":           history.Assignments[0].StartsOn,
	} {
		if got != "2026-12-28" {
			t.Errorf("%s says the crew enters on %q, want 2026-12-28", place, got)
		}
	}
	if sunday, monday := reminders("2026-12-27"), reminders("2026-12-28"); sunday != 0 || monday != 1 {
		t.Errorf("day reminders: Sunday %d, Monday %d; want 0 and 1", sunday, monday)
	}

	*tc.clock = time.Date(2026, 12, 27, 2, 0, 0, 0, time.UTC)
	if ready := tc.milestones(caseID)[1].Trigger; ready.Ready || ready.MetOn != "" {
		t.Errorf("the trade has not entered on Sunday: %+v", ready)
	}
	*tc.clock = time.Date(2026, 12, 28, 2, 0, 0, 0, time.UTC)
	if ready := tc.milestones(caseID)[1].Trigger; !ready.Ready || ready.MetOn != "2026-12-28" {
		t.Errorf("the trade entered on Monday: %+v", ready)
	}
	if entering := tc.caseSummary(caseID).CrewReadiness; len(entering) != 1 {
		t.Errorf("the crew entering today is still checked: %+v", entering)
	}
}

func TestSavingAShiftedStartAgainDoesNotAskTheCrewToReconfirm(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-27", EndsOn: "2026-12-30"})
	token := tc.assignmentLink(id)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "阿木"}, http.StatusOK, nil)
	save := func(startsOn string, sundayWork bool) store.CrewAssignment {
		var saved store.CrewAssignment
		tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", id), store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: startsOn, EndsOn: "2026-12-30", Note: "先放樣", SundayWork: sundayWork}, http.StatusOK, &saved)
		return saved
	}
	if saved := save("2026-12-28", false); saved.ConfirmedAt == nil || saved.DateChange != nil || saved.StartsOn != "2026-12-28" {
		t.Fatalf("nothing the crew sees has changed: %+v", saved)
	}
	if saved := save("2026-12-28", true); saved.ConfirmedAt == nil || saved.StartsOn != "2026-12-28" {
		t.Fatalf("allowing Sunday work keeps the shown start: %+v", saved)
	}
	saved := save("2026-12-27", true)
	if saved.StartsOn != "2026-12-27" || saved.ConfirmedAt != nil || saved.DateChange == nil || saved.DateChange.StartsOn != "2026-12-28" {
		t.Fatalf("a crew working on Sunday enters on Sunday, after having been told Monday: %+v", saved)
	}
}

func TestStageSkipsACrewWithNoWorkingDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-27", EndsOn: "2026-12-27"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-29", EndsOn: "2026-12-30"})
	if got := tc.progressView(caseID).Progress.Stage.FirstEntryOn; got != "2026-12-29" {
		t.Fatalf("first entry = %q, want 2026-12-29", got)
	}
}

func TestCrewCalendarFileStartsOnTheFirstWorkingDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-27", EndsOn: "2026-12-30"})
	body := tc.rawGet("/api/share/" + tc.assignmentLink(id) + "/calendar.ics")
	if !strings.Contains(body, "DTSTART;VALUE=DATE:20261228") || strings.Contains(body, "20261227") {
		t.Fatalf("calendar file: %s", body)
	}
	var raw json.RawMessage
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/final-design", caseID), nil, http.StatusOK, &raw)
	if strings.Contains(string(raw), "2026-12-27") {
		t.Fatalf("final design uses the off day: %s", raw)
	}
}
