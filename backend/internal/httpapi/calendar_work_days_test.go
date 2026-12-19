package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type workDaysFeedFixture struct {
	assignmentID int64
	crewLink     string
	scheduleLink string
	designerPath string
}

func seedWorkDaysFeeds(tc *testClient, sundayWork bool) workDaysFeedFixture {
	tc.t.Helper()
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Phone: "0911-000-111"}, http.StatusCreated, &contact)
	caseID := tc.newCase("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "address": "台北市信義路 99 號", "workHours": "平日 09:00–17:00"}, http.StatusOK, nil)
	tc.stopNotice(store.StopNoticeInput{Title: "大樓消防檢查", StartsOn: "2026-12-29", EndsOn: "2026-12-29", CaseIDs: []int64{caseID}})
	assignmentID := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-24", EndsOn: "2026-12-31", SundayWork: sundayWork})
	var scheduleLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &scheduleLink)
	return workDaysFeedFixture{
		assignmentID: assignmentID,
		crewLink:     tc.assignmentLink(assignmentID),
		scheduleLink: scheduleLink.Token,
		designerPath: calendarPath(tc.calendarFeedToken(http.MethodPost)),
	}
}

func eventDates(body string) []string {
	dates := []string{}
	lines := strings.Split(unfoldICS(body), "\r\n")
	for index, line := range lines {
		if strings.HasPrefix(line, "DTSTART;VALUE=DATE:") && index > 0 {
			dates = append(dates, strings.TrimPrefix(line, "DTSTART;VALUE=DATE:")+"-"+strings.TrimPrefix(lines[index+1], "DTEND;VALUE=DATE:"))
		}
	}
	return dates
}

func wantDates(t *testing.T, name, body string, want ...string) {
	t.Helper()
	got := strings.Join(eventDates(body), " ")
	if got != strings.Join(want, " ") {
		t.Fatalf("%s event dates = %q, want %q:\n%s", name, got, strings.Join(want, " "), unfoldICS(body))
	}
	for _, line := range []string{"可施工時間：平日 09:00–17:00", `不能施工：12/25（五）行憲紀念日、12/27（日）、12/29（二）大樓消防檢查`} {
		if !strings.Contains(strings.ReplaceAll(unfoldICS(body), `\n`, "\n"), line) {
			t.Fatalf("%s ics missing %q:\n%s", name, line, unfoldICS(body))
		}
	}
}

func TestCrewCalendarsSkipCaseOffDaysAndDescribeThem(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	fixture := seedWorkDaysFeeds(tc, false)
	visitor := tc.anonymous()

	_, visit := visitor.getCalendar("/api/share/"+fixture.crewLink+"/calendar.ics", "203.0.113.5", http.StatusOK)
	wantDates(t, "crew link", visit, "20261224-20261225", "20261226-20261227", "20261228-20261229", "20261230-20270101")
	if !strings.Contains(unfoldICS(visit), fmt.Sprintf("UID:crew-visit-%d-part2@interior-design\r\n", fixture.assignmentID)) {
		t.Fatalf("later parts need their own uid:\n%s", visit)
	}

	_, mine := tc.getScheduleFeed(fixture.scheduleLink, "", http.StatusOK)
	wantDates(t, "my schedule", mine, "20261224-20261225", "20261226-20261227", "20261228-20261229", "20261230-20270101")

	_, designer := visitor.getCalendar(fixture.designerPath, "", http.StatusOK)
	wantDates(t, "designer feed", designer, "20261224-20261225", "20261226-20261227", "20261228-20261229", "20261230-20270101")
}

func TestCrewCalendarsKeepSundayWorkOverridingOnlyWeeklySunday(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	fixture := seedWorkDaysFeeds(tc, true)
	visitor := tc.anonymous()

	_, visit := visitor.getCalendar("/api/share/"+fixture.crewLink+"/calendar.ics", "203.0.113.6", http.StatusOK)
	got := strings.Join(eventDates(visit), " ")
	if got != "20261224-20261225 20261226-20261229 20261230-20270101" {
		t.Fatalf("sunday work event dates = %q:\n%s", got, visit)
	}
	text := strings.ReplaceAll(unfoldICS(visit), `\n`, "\n")
	if !strings.Contains(text, "不能施工：12/25（五）行憲紀念日、12/29（二）大樓消防檢查") || strings.Contains(text, "12/27") {
		t.Fatalf("sunday work description:\n%s", text)
	}
}
