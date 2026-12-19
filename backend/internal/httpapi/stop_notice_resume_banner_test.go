package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestStopNoticeResumeListHonoursCrewSundayWork(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	sunday := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-01", EndsOn: "2026-12-20", SundayWork: true})
	weekdays := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-01", EndsOn: "2026-12-20"})
	notice := tc.stopNotice(store.StopNoticeInput{Title: "春節停工公告", StartsOn: "2026-12-02", EndsOn: "2026-12-05", CaseIDs: []int64{caseID}})

	*tc.clock = tc.clock.AddDate(0, 0, 3)
	entry := stopNoticeByID(tc, notice.ID).Resume.Cases[0]
	if entry.ResumesOn != "2026-12-07" || len(entry.Crews) != 2 {
		t.Fatalf("resume case = %+v", entry)
	}
	entersOn := map[int64]string{}
	for _, crew := range entry.Crews {
		entersOn[crew.AssignmentID] = crew.EntersOn
	}
	if entersOn[sunday] != "2026-12-06" || entersOn[weekdays] != "2026-12-07" {
		t.Fatalf("a Sunday-work crew enters on the first Sunday after the notice: %v", entersOn)
	}
}

func TestStopNoticeResumeBannerReplacesStopBannerUntilCrewFirstWorkday(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	sunday := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-01", EndsOn: "2026-12-20", SundayWork: true})
	weekdays := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-01", EndsOn: "2026-12-20"})
	sundayLink, weekdaysLink := tc.assignmentLink(sunday), tc.assignmentLink(weekdays)
	tc.stopNotice(store.StopNoticeInput{Title: "春節停工公告", StartsOn: "2026-12-02", EndsOn: "2026-12-05", CaseIDs: []int64{caseID}})
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿木", Trades: []string{"木作"}}, http.StatusCreated, &contact)
	var scheduleLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &scheduleLink)

	client := tc.anonymous()
	resumesOn := func(token string) (string, int) {
		var view shareView
		client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		if len(view.StopNotices) == 0 {
			return "", 0
		}
		return view.StopNotices[0].ResumesOn, len(view.StopNotices)
	}
	scheduleResumesOn := func() (string, int) {
		var schedule crewScheduleView
		client.do(http.MethodGet, "/api/share/"+scheduleLink.Token, nil, http.StatusOK, &schedule)
		if len(schedule.StopNotices) == 0 {
			return "", 0
		}
		return schedule.StopNotices[0].ResumesOn, len(schedule.StopNotices)
	}

	*tc.clock = tc.clock.AddDate(0, 0, 3)
	if got, count := resumesOn(sundayLink); got != "" || count != 1 {
		t.Fatalf("before the notice ends the stop banner shows: %q %d", got, count)
	}
	*tc.clock = tc.clock.AddDate(0, 0, 1)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+sundayLink, nil, http.StatusOK, &view)
	if len(view.StopNotices) != 1 || view.StopNotices[0].ResumesOn != "2026-12-06" || view.StopNotices[0].Message != "" || view.StopNotices[0].CaseNames != nil {
		t.Fatalf("Sunday-work crew banner on the last stop day = %+v", view.StopNotices)
	}
	if got, _ := resumesOn(weekdaysLink); got != "2026-12-07" {
		t.Fatalf("weekday crew resumes Monday: %q", got)
	}
	if got, _ := scheduleResumesOn(); got != "2026-12-06" {
		t.Fatalf("my schedule banner = %q", got)
	}

	*tc.clock = tc.clock.AddDate(0, 0, 1)
	if got, count := resumesOn(sundayLink); count != 0 {
		t.Fatalf("Sunday-work crew banner should end on its first working day: %q %d", got, count)
	}
	if got, _ := resumesOn(weekdaysLink); got != "2026-12-07" {
		t.Fatalf("weekday crew still waits for Monday: %q", got)
	}
	if _, count := scheduleResumesOn(); count != 0 {
		t.Fatal("my schedule banner should end once the crew's first working day arrives")
	}
	*tc.clock = tc.clock.AddDate(0, 0, 1)
	if _, count := resumesOn(weekdaysLink); count != 0 {
		t.Fatal("weekday crew banner should end on Monday")
	}
}
