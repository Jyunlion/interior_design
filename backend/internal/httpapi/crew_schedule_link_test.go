package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) assign(caseID int64, input store.CrewAssignmentInput) int64 {
	tc.t.Helper()
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusCreated, &assignment)
	return assignment.ID
}

func (tc *testClient) assignmentLink(assignmentID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignmentID), nil, http.StatusOK, &link)
	return link.Token
}

func (tc *testClient) getScheduleFeed(token, ifNoneMatch string, wantStatus int) (http.Header, string) {
	tc.t.Helper()
	request, err := http.NewRequest(http.MethodGet, tc.server.URL+"/api/share/"+token+"/schedule.ics", nil)
	if err != nil {
		tc.t.Fatal(err)
	}
	if ifNoneMatch != "" {
		request.Header.Set("If-None-Match", ifNoneMatch)
	}
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	if response.StatusCode != wantStatus {
		tc.t.Fatalf("schedule feed status %d, want %d: %s", response.StatusCode, wantStatus, body)
	}
	return response.Header, string(body)
}

type crewScheduleFixture struct {
	contactPath, confirmedLink, doneLink, statementLink      string
	demolitionID, paintID, mudID, pastID, doneID, archivedID int64
}

func seedCrewSchedule(tc *testClient) crewScheduleFixture {
	tc.t.Helper()
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計", Phone: "02-1234-5678", TaxID: "12345678", Address: "台北市工作室路 1 號", BankName: "台灣銀行", BankAccount: "998877665544"}, http.StatusOK, nil)
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Phone: "0911-000-111", Aliases: []string{"水電阿明"}, Note: "週日不接"}, http.StatusCreated, &ming)
	lin := tc.newCase("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", lin), map[string]any{"name": "林宅", "clientName": "林小姐", "clientPhone": "0922-333-444", "address": "台北市信義路 99 號"}, http.StatusOK, nil)
	wang := tc.newCase("王宅")
	confirmed := tc.assign(lin, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-03", EndsOn: "2026-12-05", Note: "先拉總開關"})
	mud := tc.assign(lin, store.CrewAssignmentInput{Trade: "泥作", CrewName: "陳師傅", CrewPhone: "0933-222-111", StartsOn: "2026-12-04", EndsOn: "2026-12-04"})
	demolition := tc.assign(lin, store.CrewAssignmentInput{Trade: "拆除", CrewName: "水電阿明", StartsOn: "2026-11-28", EndsOn: "2026-12-02"})
	past := tc.assign(lin, store.CrewAssignmentInput{Trade: "冷氣", CrewName: "阿明", StartsOn: "2026-11-20", EndsOn: "2026-11-22"})
	paint := tc.assign(lin, store.CrewAssignmentInput{Trade: "油漆", CrewName: "小張", CrewPhone: "0911000111", StartsOn: "2026-12-10", EndsOn: "2026-12-10"})
	tc.assign(lin, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿明", StartsOn: "2026-10-01", EndsOn: "2026-10-02"})
	done := tc.assign(lin, store.CrewAssignmentInput{Trade: "燈具", CrewName: "阿明", StartsOn: "2026-12-01", EndsOn: "2026-12-02"})
	archived := tc.assign(wang, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-08", EndsOn: "2026-12-08"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", wang), nil, http.StatusOK, nil)
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-25", Payee: "阿明", Trade: "水電", Amount: 77777})

	fixture := crewScheduleFixture{contactPath: fmt.Sprintf("/api/crew-contacts/%d", ming.ID), confirmedLink: tc.assignmentLink(confirmed), doneLink: tc.assignmentLink(done),
		demolitionID: demolition, paintID: paint, mudID: mud, pastID: past, doneID: done, archivedID: archived}
	tc.anonymous().do(http.MethodPost, "/api/share/"+fixture.confirmedLink+"/confirm", map[string]string{"name": "阿明"}, http.StatusOK, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+fixture.doneLink+"/done", map[string]any{"name": "阿明", "photoIds": []int64{}}, http.StatusOK, nil)
	var statement shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/statement-link", nil, http.StatusOK, &statement)
	fixture.statementLink = statement.Token
	return fixture
}

var crewScheduleSecrets = []string{"林小姐", "0922-333-444", "陳師傅", "0933-222-111", "0911-000-111", "0911000111", "先拉總開關", "77777", "王宅", "週日不接", "12345678", "工作室路", "998877665544", "台灣銀行", "caseId", "泥作"}

func TestCrewScheduleLinkListsUpcomingVisitsAcrossCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/crew-contacts/1/schedule-link", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodDelete, "/api/crew-contacts/1/schedule-link", nil, http.StatusUnauthorized, nil)
	tc.login()
	fixture := seedCrewSchedule(tc)
	tc.do(http.MethodPost, "/api/crew-contacts/999999/schedule-link", nil, http.StatusNotFound, nil)

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fixture.contactPath, nil, http.StatusOK, &detail)
	if detail.ScheduleToken != "" {
		t.Fatalf("no schedule link yet: %q", detail.ScheduleToken)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/schedule-link", nil, http.StatusOK, &link)
	tc.do(http.MethodGet, fixture.contactPath, nil, http.StatusOK, &detail)
	if link.Token == "" || detail.ScheduleToken != link.Token || detail.StatementToken == link.Token {
		t.Fatalf("schedule token = %q, detail %q", link.Token, detail.ScheduleToken)
	}

	client := tc.anonymous()
	var raw json.RawMessage
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	if keys := fmt.Sprint(jsonKeys(t, raw)); keys != "[kind schedule studio]" {
		t.Fatalf("view keys = %s", keys)
	}
	for _, secret := range crewScheduleSecrets {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("schedule leaks %q: %s", secret, raw)
		}
	}
	var view struct {
		Kind     string             `json:"kind"`
		Studio   store.Studio       `json:"studio"`
		Schedule store.CrewSchedule `json:"schedule"`
	}
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	if view.Kind != "crew_schedule" || view.Studio.Name != "木與光設計" || view.Studio.Phone != "02-1234-5678" || view.Schedule.CrewName != "阿明" {
		t.Fatalf("view = %s", raw)
	}
	var visitKeys struct {
		Schedule struct {
			Visits []json.RawMessage `json:"visits"`
		} `json:"schedule"`
	}
	if err := json.Unmarshal(raw, &visitKeys); err != nil {
		t.Fatal(err)
	}
	if keys := fmt.Sprint(jsonKeys(t, visitKeys.Schedule.Visits[0])); keys != "[address caseName confirmed crewToken endsOn fingerprint id offDays rescheduling startsOn trade workHours]" {
		t.Fatalf("visit keys = %s", keys)
	}
	for index := range view.Schedule.Visits {
		view.Schedule.Visits[index].ID, view.Schedule.Visits[index].Fingerprint = 0, ""
	}
	want := []store.CrewScheduleVisit{
		{Trade: "拆除", CaseName: "林宅", Address: "台北市信義路 99 號", StartsOn: "2026-11-28", EndsOn: "2026-12-02"},
		{Trade: "水電", CaseName: "林宅", Address: "台北市信義路 99 號", StartsOn: "2026-12-03", EndsOn: "2026-12-05", Confirmed: true, CrewToken: fixture.confirmedLink},
		{Trade: "油漆", CaseName: "林宅", Address: "台北市信義路 99 號", StartsOn: "2026-12-10", EndsOn: "2026-12-10"},
	}
	if fmt.Sprintf("%+v", view.Schedule.Visits) != fmt.Sprintf("%+v", want) {
		t.Fatalf("visits = %+v", view.Schedule.Visits)
	}

	client.do(http.MethodGet, "/api/share/"+link.Token+"/photos/1", nil, http.StatusNotFound, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "阿明"}, http.StatusNotFound, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/statement-reply", map[string]string{"status": "ok", "name": "阿明"}, http.StatusNotFound, nil)

	var rotated shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/schedule-link", nil, http.StatusOK, &rotated)
	if rotated.Token == link.Token {
		t.Fatal("rotate should issue a new token")
	}
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, "/api/share/"+rotated.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fixture.contactPath+"/schedule-link", nil, http.StatusNoContent, nil)
	client.do(http.MethodGet, "/api/share/"+rotated.Token, nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, "/api/share/"+fixture.statementLink, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, fixture.contactPath, nil, http.StatusOK, &detail)
	if detail.ScheduleToken != "" || detail.StatementToken != fixture.statementLink {
		t.Fatalf("after revoke: schedule %q statement %q", detail.ScheduleToken, detail.StatementToken)
	}
	tc.do(http.MethodDelete, "/api/crew-contacts/999999/schedule-link", nil, http.StatusNotFound, nil)
}

func TestCrewScheduleFeedIsCachedAndRevocable(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	fixture := seedCrewSchedule(tc)
	var link shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/schedule-link", nil, http.StatusOK, &link)
	client := tc.anonymous()

	header, body := client.getScheduleFeed(link.Token, "", http.StatusOK)
	if header.Get("Content-Type") != "text/calendar; charset=utf-8" || header.Get("Cache-Control") != calendarCacheControl || header.Get("ETag") == "" || header.Get("X-Robots-Tag") != "noindex" {
		t.Fatalf("headers = %v", header)
	}
	for _, want := range []string{
		"X-WR-CALNAME:木與光設計・阿明 進場行程",
		"SUMMARY:進場｜水電（林宅）",
		"DTSTART;VALUE=DATE:20261203",
		"DTEND;VALUE=DATE:20261206",
		"已確認進場",
		"/s/" + fixture.confirmedLink,
		"SUMMARY:進場｜燈具（林宅）（已完工）",
		"SUMMARY:進場｜冷氣（林宅）",
		"SUMMARY:進場｜油漆（林宅）",
		"設計師還沒傳進場連結",
		"LOCATION:台北市信義路 99 號",
		"UID:crew-visit-",
		"TRANSP:OPAQUE",
	} {
		if !strings.Contains(strings.ReplaceAll(body, "\r\n ", ""), want) {
			t.Fatalf("feed missing %q:\n%s", want, body)
		}
	}
	for _, secret := range append(crewScheduleSecrets, "木作") {
		if strings.Contains(body, secret) {
			t.Fatalf("feed leaks %q:\n%s", secret, body)
		}
	}

	etag := header.Get("ETag")
	client.getScheduleFeed(link.Token, etag, http.StatusNotModified)
	tc.assign(tc.newCase("張宅"), store.CrewAssignmentInput{Trade: "系統櫃", CrewName: "阿明", StartsOn: "2026-12-20", EndsOn: "2026-12-21"})
	header, body = client.getScheduleFeed(link.Token, etag, http.StatusOK)
	if header.Get("ETag") == etag || !strings.Contains(body, "系統櫃（張宅）") {
		t.Fatalf("feed not refreshed after a new assignment: %s", body)
	}

	client.getScheduleFeed("guess", "", http.StatusNotFound)
	client.getScheduleFeed(fixture.statementLink, "", http.StatusNotFound)
	client.getScheduleFeed(fixture.confirmedLink, "", http.StatusNotFound)
	tc.do(http.MethodDelete, fixture.contactPath+"/schedule-link", nil, http.StatusNoContent, nil)
	client.getScheduleFeed(link.Token, "", http.StatusNotFound)
	client.getScheduleFeed(link.Token, header.Get("ETag"), http.StatusNotFound)
}
