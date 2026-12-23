package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type realDaysEnv struct {
	*testClient
	crew   *testClient
	caseID int64
	visit  int64
	token  string
}

func newRealDaysEnv(t *testing.T, input store.CrewAssignmentInput) realDaysEnv {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	visit := tc.assign(caseID, input)
	return realDaysEnv{testClient: tc, crew: tc.anonymous(), caseID: caseID, visit: visit, token: tc.assignmentLink(visit)}
}

func (env realDaysEnv) ask(startsOn, endsOn string, want int) (*shareCrew, errorResponse) {
	env.t.Helper()
	var view shareView
	var failure errorResponse
	target := any(&view)
	if want != http.StatusOK {
		target = &failure
	}
	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/reschedule", store.CrewRescheduleInput{Name: "阿明", StartsOn: startsOn, EndsOn: endsOn, Reason: "前一場延誤"}, want, target)
	return view.Crew, failure
}

func (env realDaysEnv) accept() store.CrewAssignment {
	env.t.Helper()
	var accepted store.CrewAssignment
	env.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", env.visit), nil, http.StatusOK, &accepted)
	return accepted
}

func TestRescheduleToAnOffDayStartsOnTheFirstWorkingDay(t *testing.T) {
	t.Parallel()
	for _, tt := range []struct {
		name                     string
		planned                  store.CrewAssignmentInput
		askStart, askEnd         string
		startsOn, endsOn, picked string
	}{
		{"three working days from a Sunday", store.CrewAssignmentInput{StartsOn: "2026-12-14", EndsOn: "2026-12-16"}, "2026-12-20", "", "2026-12-21", "2026-12-23", "2026-12-20"},
		{"one working day from a Sunday", store.CrewAssignmentInput{StartsOn: "2026-12-14"}, "2026-12-20", "", "2026-12-21", "2026-12-21", "2026-12-20"},
		{"a holiday picked with its own end", store.CrewAssignmentInput{StartsOn: "2026-12-14"}, "2026-12-25", "2026-12-26", "2026-12-26", "2026-12-26", "2026-12-25"},
		{"a working day", store.CrewAssignmentInput{StartsOn: "2026-12-14"}, "2026-12-22", "", "2026-12-22", "2026-12-22", ""},
		{"a crew that works on Sundays", store.CrewAssignmentInput{StartsOn: "2026-12-12", EndsOn: "2026-12-14", SundayWork: true}, "2026-12-20", "", "2026-12-20", "2026-12-22", ""},
	} {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			tt.planned.Trade, tt.planned.CrewName = "水電", "阿明"
			env := newRealDaysEnv(t, tt.planned)
			asked, _ := env.ask(tt.askStart, tt.askEnd, http.StatusOK)
			seen := env.caseScheduleEntry(env.caseID, env.visit).Reschedule
			for who, request := range map[string]*store.CrewRescheduleRequest{"crew": asked.Reschedule, "designer": seen} {
				if request.StartsOn != tt.startsOn || request.EndsOn != tt.endsOn || request.PickedStartsOn != tt.picked {
					t.Fatalf("%s sees %+v, want %s to %s picked %q", who, request, tt.startsOn, tt.endsOn, tt.picked)
				}
			}
			var activity []store.Activity
			env.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
			if want := "水電改到 " + activityDay(tt.startsOn); !strings.HasPrefix(activity[0].Title, want) {
				t.Fatalf("activity = %q, want %q", activity[0].Title, want)
			}
			if accepted := env.accept(); accepted.StartsOn != tt.startsOn || accepted.EndsOn != tt.endsOn {
				t.Fatalf("accepted %s to %s, want %s to %s", accepted.StartsOn, accepted.EndsOn, tt.startsOn, tt.endsOn)
			}
		})
	}
}

func activityDay(isoDate string) string {
	return parseDay(isoDate).Format("1/2")
}

func TestRescheduleToDaysNobodyCanWorkIsRefused(t *testing.T) {
	t.Parallel()
	env := newRealDaysEnv(t, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14"})
	if _, failure := env.ask("2026-12-20", "2026-12-20", http.StatusBadRequest); failure.Message != "這段期間都不能施工，請改選可以施工的日子" {
		t.Fatalf("message = %q", failure.Message)
	}
	env.setOffWeekdays(0, 1, 2, 3, 4, 5, 6)
	env.ask("2026-12-20", "2026-12-20", http.StatusOK)
}

func (env realDaysEnv) setOffWeekdays(days ...int) {
	env.t.Helper()
	env.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", env.caseID), map[string]any{"name": "王宅", "offWeekdays": days}, http.StatusOK, nil)
}

func TestRescheduleFollowsDaysClosedAfterTheCrewAsked(t *testing.T) {
	t.Parallel()
	env := newRealDaysEnv(t, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14"})
	env.ask("2026-12-21", "2026-12-23", http.StatusOK)
	env.setOffWeekdays(0, 1)
	if request := env.caseScheduleEntry(env.caseID, env.visit).Reschedule; request.StartsOn != "2026-12-22" || request.PickedStartsOn != "2026-12-21" {
		t.Fatalf("request = %+v", request)
	}
	if accepted := env.accept(); accepted.StartsOn != "2026-12-22" || accepted.EndsOn != "2026-12-23" {
		t.Fatalf("accepted = %s to %s", accepted.StartsOn, accepted.EndsOn)
	}
}

func TestAcceptingARescheduleActsLikeAManualChange(t *testing.T) {
	t.Parallel()
	const startsOn, endsOn = "2026-12-22", "2026-12-24"
	for _, opened := range []string{"never confirmed", "confirmed"} {
		t.Run(opened, func(t *testing.T) {
			t.Parallel()
			after := func(change func(realDaysEnv)) string {
				env := newRealDaysEnv(t, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-13", EndsOn: "2026-12-16"})
				var contact store.CrewContact
				env.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
				var own shareLinkResponse
				env.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &own)
				demolition := env.assign(env.caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿土", StartsOn: "2026-12-10", EndsOn: "2026-12-11"})
				env.assign(env.caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿德", StartsOn: "2026-12-17", EndsOn: "2026-12-18"})
				env.crew.do(http.MethodPost, "/api/share/"+env.assignmentLink(demolition)+"/done", map[string]any{"name": "阿土"}, http.StatusOK, nil)
				page := env.crew.shareView(env.token)
				if opened == "confirmed" {
					env.crew.do(http.MethodPost, "/api/share/"+env.token+"/confirm", confirmRequest{Name: "阿明", Seen: []string{page.Fingerprint}}, http.StatusOK, nil)
				}
				env.ask(startsOn, endsOn, http.StatusOK)
				change(env)
				var schedule []caseCrewAssignment
				env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", env.caseID), nil, http.StatusOK, &schedule)
				var visits crewScheduleView
				env.crew.do(http.MethodGet, "/api/share/"+own.Token, nil, http.StatusOK, &visits)
				crewPage := env.crew.shareView(env.token).Crew
				summary := env.listedCases()[env.caseID]
				var activity []store.Activity
				env.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
				everything, err := json.Marshal(map[string]any{"schedule": schedule, "own": visits.Schedule.Visits[0].DateChange, "confirmed": visits.Schedule.Visits[0].Confirmed,
					"crew": []any{crewPage.StartsOn, crewPage.EndsOn, crewPage.ConfirmedAt, crewPage.DateChange, crewPage.Reschedule, crewPage.Neighbors}, "readiness": summary.CrewReadiness, "activity": activity})
				if err != nil {
					t.Fatal(err)
				}
				return string(everything)
			}
			manual := after(func(env realDaysEnv) {
				env.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", env.visit), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: startsOn, EndsOn: endsOn}, http.StatusOK, nil)
			})
			accepted := after(func(env realDaysEnv) { env.accept() })
			if manual != accepted {
				t.Fatalf("a manual change leaves\n%s\naccepting leaves\n%s", manual, accepted)
			}
		})
	}
}

func TestVisitsAreListedInTheOrderCrewsReallyEnter(t *testing.T) {
	t.Parallel()
	env := newRealDaysEnv(t, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-19", EndsOn: "2026-12-23"})
	env.setOffWeekdays(0, 6)
	other := env.newCase("林宅")
	early := env.assign(other, store.CrewAssignmentInput{Trade: "冷氣", CrewName: "阿明", StartsOn: "2026-12-20", SundayWork: true})
	var contact store.CrewContact
	env.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
	var link shareLinkResponse
	env.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &link)
	var view crewScheduleView
	env.crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	own := []int64{}
	for _, visit := range view.Schedule.Visits {
		own = append(own, visit.ID)
	}
	var schedule []store.CrewAssignment
	env.do(http.MethodGet, "/api/schedule?from=2026-12-14&to=2026-12-27", nil, http.StatusOK, &schedule)
	designer := []int64{}
	for _, visit := range schedule {
		designer = append(designer, visit.ID)
	}
	if want := []int64{early, env.visit}; !slices.Equal(own, want) || !slices.Equal(designer, want) {
		t.Fatalf("own schedule %v, designer %v, want %v", own, designer, want)
	}
}

func TestNoReminderForAVisitWithoutAnyWorkingDay(t *testing.T) {
	t.Parallel()
	env := newRealDaysEnv(t, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-20"})
	var reminders store.DayReminders
	env.do(http.MethodGet, "/api/day-reminders?day=2026-12-20", nil, http.StatusOK, &reminders)
	if len(reminders.Crews) != 0 {
		t.Fatalf("reminded to enter on a day nobody works: %+v", reminders.Crews)
	}
}

func TestFinishedVisitCannotBeMovedByAnOldRequest(t *testing.T) {
	t.Parallel()
	env := newRealDaysEnv(t, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-01"})
	env.ask("2026-12-03", "", http.StatusOK)
	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	if request := env.caseScheduleEntry(env.caseID, env.visit).Reschedule; request != nil {
		t.Fatalf("a finished visit still asks for new dates: %+v", request)
	}
	env.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", env.visit), nil, http.StatusConflict, nil)
	if kinds := env.activityKinds(); slices.Contains(kinds, store.ActivityCrewReschedule) {
		t.Fatalf("activity = %v", kinds)
	}
}
