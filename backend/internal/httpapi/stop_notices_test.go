package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) stopNotice(input store.StopNoticeInput) store.StopNotice {
	tc.t.Helper()
	var notice store.StopNotice
	tc.do(http.MethodPost, "/api/stop-notices", input, http.StatusCreated, &notice)
	return notice
}

func caseOffReason(tc *testClient, caseID int64, date string) string {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.WorkCalendar == nil {
		tc.t.Fatal("case has no work calendar")
	}
	return c.WorkCalendar.OffReason(date)
}

func TestStopNoticeValidatesAndListsCasesWithUnfinishedCrews(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	active := tc.newCase("林宅")
	archived := tc.newCase("舊案")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)
	tc.assign(active, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-10", EndsOn: "2026-12-20"})
	tc.assign(active, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿土", StartsOn: "2026-11-20", EndsOn: "2026-11-25"})

	for _, bad := range []store.StopNoticeInput{
		{StartsOn: "2027-02-05", EndsOn: "2027-02-14"},
		{StartsOn: "2027-02-14", EndsOn: "2027-02-05", CaseIDs: []int64{active}},
		{StartsOn: "2027-02-05", EndsOn: "2027-05-05", CaseIDs: []int64{active}},
		{StartsOn: "春節", EndsOn: "2027-02-14", CaseIDs: []int64{active}},
		{StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{archived}},
		{StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{999999}},
		{Title: strings.Repeat("停", 31), StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{active}},
	} {
		tc.do(http.MethodPost, "/api/stop-notices", bad, http.StatusBadRequest, nil)
	}

	notice := tc.stopNotice(store.StopNoticeInput{Title: "  ", StartsOn: "2027-02-05", EndsOn: "2027-02-14", Message: " 期間暫停施工 ", CaseIDs: []int64{active, active}})
	if notice.Title != store.DefaultStopNoticeTitle || notice.Message != "期間暫停施工" {
		t.Fatalf("normalized notice = %+v", notice)
	}
	if len(notice.Cases) != 1 || notice.Cases[0].Name != "林宅" {
		t.Fatalf("notice cases = %+v", notice.Cases)
	}
	crews := notice.Cases[0].Crews
	if len(crews) != 1 || crews[0].CrewName != "阿木" || crews[0].AssignmentID == 0 {
		t.Fatalf("notice should list only the unfinished crew: %+v", crews)
	}

	var listed []store.StopNotice
	tc.do(http.MethodGet, "/api/stop-notices", nil, http.StatusOK, &listed)
	if len(listed) != 1 || listed[0].ID != notice.ID {
		t.Fatalf("listed = %+v", listed)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/stop-notices/%d", notice.ID), store.StopNoticeInput{Title: "春節停工公告", StartsOn: "2027-02-06", EndsOn: "2027-02-14", CaseIDs: []int64{active}}, http.StatusOK, &notice)
	if notice.Title != "春節停工公告" || notice.StartsOn != "2027-02-06" {
		t.Fatalf("updated = %+v", notice)
	}
	tc.do(http.MethodPut, "/api/stop-notices/999999", store.StopNoticeInput{StartsOn: "2027-02-06", EndsOn: "2027-02-14", CaseIDs: []int64{active}}, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/stop-notices/%d", notice.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/stop-notices/%d", notice.ID), nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, "/api/stop-notices", nil, http.StatusUnauthorized, nil)
}

func TestStopNoticeKeepsCaseItAlreadyCoversAfterArchiving(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	notice := tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{caseID}})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/stop-notices/%d", notice.ID), store.StopNoticeInput{Message: "改內容", StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{caseID}}, http.StatusOK, nil)
}

func TestStopNoticeDaysJoinCaseCalendarUntilDeleted(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	covered := tc.newCase("林宅")
	other := tc.newCase("陳宅")
	notice := tc.stopNotice(store.StopNoticeInput{Title: "春節停工公告", StartsOn: "2027-02-01", EndsOn: "2027-02-03", CaseIDs: []int64{covered}})
	if got := caseOffReason(tc, covered, "2027-02-02"); got != "春節停工公告" {
		t.Fatalf("covered case off reason = %q", got)
	}
	if got := caseOffReason(tc, other, "2027-02-02"); got != "" {
		t.Fatalf("other case should keep working on 2/2, got %q", got)
	}
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", covered), nil, http.StatusOK, &c)
	if len(c.ExtraOffDates) != 0 {
		t.Fatalf("notice days must not be stored as the case's own off dates: %v", c.ExtraOffDates)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/stop-notices/%d", notice.ID), nil, http.StatusNoContent, nil)
	if got := caseOffReason(tc, covered, "2027-02-02"); got != "" {
		t.Fatalf("deleting the notice should restore the calendar, got %q", got)
	}
}

func TestStopNoticeDaysAreSkippedWhenCountingWorkingDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "finishOn": "2027-01-29", "offWeekdays": []int{}, "workOnHolidays": true}, http.StatusOK, nil)
	tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-01-30", EndsOn: "2027-02-05", CaseIDs: []int64{caseID}})
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	end, err := c.WorkCalendar.AddWorkingDays("2027-01-29", 1)
	if err != nil || end != "2027-02-06" {
		t.Fatalf("first working day after the notice = %q, %v", end, err)
	}
}

func TestStopNoticeBannerShowsOnLinksOnlyWhileCurrentOrWithinTwoWeeks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	covered := tc.newCase("林宅")
	other := tc.newCase("陳宅")
	assignment := tc.assign(covered, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-10", EndsOn: "2026-12-20"})
	crewToken := tc.assignmentLink(assignment)
	tc.assign(other, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿木", StartsOn: "2026-12-10", EndsOn: "2026-12-20"})
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿木", Trades: []string{"木作"}}, http.StatusCreated, &contact)
	var scheduleLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &scheduleLink)
	progress := map[int64]string{}
	for _, id := range []int64{covered, other} {
		var link shareLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", id), nil, http.StatusOK, &link)
		progress[id] = link.Token
	}
	notice := tc.stopNotice(store.StopNoticeInput{Title: "年終大掃除停工", StartsOn: "2026-12-15", EndsOn: "2026-12-16", Message: "社區大掃除", CaseIDs: []int64{covered}})
	tc.stopNotice(store.StopNoticeInput{Title: "太遠的公告", StartsOn: "2026-12-16", EndsOn: "2026-12-17", CaseIDs: []int64{covered}})

	client := tc.anonymous()
	titles := func(notices []store.ShareStopNotice) []string {
		names := []string{}
		for _, notice := range notices {
			names = append(names, notice.Title)
		}
		return names
	}
	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress[covered], nil, http.StatusOK, &view)
	if got := titles(view.StopNotices); !slices.Equal(got, []string{"年終大掃除停工"}) {
		t.Fatalf("progress notices on 12/1 = %v", got)
	}
	if view.StopNotices[0].Message != "社區大掃除" || view.StopNotices[0].CaseNames != nil {
		t.Fatalf("progress notice = %+v", view.StopNotices[0])
	}
	view = shareView{}
	client.do(http.MethodGet, "/api/share/"+progress[other], nil, http.StatusOK, &view)
	if len(view.StopNotices) != 0 {
		t.Fatalf("another case's notice leaked: %+v", view.StopNotices)
	}
	view = shareView{}
	client.do(http.MethodGet, "/api/share/"+crewToken, nil, http.StatusOK, &view)
	if got := titles(view.StopNotices); !slices.Equal(got, []string{"年終大掃除停工"}) {
		t.Fatalf("crew link notices = %v", got)
	}
	var schedule crewScheduleView
	client.do(http.MethodGet, "/api/share/"+scheduleLink.Token, nil, http.StatusOK, &schedule)
	if len(schedule.StopNotices) != 1 || !slices.Equal(schedule.StopNotices[0].CaseNames, []string{"林宅"}) {
		t.Fatalf("crew schedule notices = %+v", schedule.StopNotices)
	}

	*tc.clock = tc.clock.AddDate(0, 0, 15)
	view = shareView{}
	client.do(http.MethodGet, "/api/share/"+progress[covered], nil, http.StatusOK, &view)
	if got := titles(view.StopNotices); !slices.Equal(got, []string{"年終大掃除停工", "太遠的公告"}) {
		t.Fatalf("progress notices on 12/16 = %v", got)
	}
	*tc.clock = tc.clock.AddDate(0, 0, 2)
	view = shareView{}
	client.do(http.MethodGet, "/api/share/"+progress[covered], nil, http.StatusOK, &view)
	if len(view.StopNotices) != 0 {
		t.Fatalf("past notices should drop off: %v", titles(view.StopNotices))
	}

	var export map[string]any
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", covered), nil, http.StatusOK, &export)
	exported, _ := export["stopNotices"].([]any)
	if len(exported) != 2 || !strings.Contains(fmt.Sprint(exported[0]), notice.Title) {
		t.Fatalf("case export stop notices = %v", export["stopNotices"])
	}
	var otherExport map[string]any
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", other), nil, http.StatusOK, &otherExport)
	if fmt.Sprint(otherExport["stopNotices"]) != "[]" {
		t.Fatalf("other case export = %v", otherExport["stopNotices"])
	}
}

func stopNoticeSentSummary(tc *testClient, id int64) store.StopNoticeCase {
	tc.t.Helper()
	var listed []store.StopNotice
	tc.do(http.MethodGet, "/api/stop-notices", nil, http.StatusOK, &listed)
	for _, notice := range listed {
		if notice.ID == id && len(notice.Cases) > 0 {
			return notice.Cases[0]
		}
	}
	tc.t.Fatalf("notice %d not listed with a case: %+v", id, listed)
	return store.StopNoticeCase{}
}

func TestStopNoticeRecordsClientAndCrewSendsSeparately(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	other := tc.newCase("王宅")
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-10", EndsOn: "2027-01-20"})
	notice := tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-02-05", EndsOn: "2027-02-14", Message: "暫停施工", CaseIDs: []int64{caseID}})
	path := fmt.Sprintf("/api/stop-notices/%d/sent", notice.ID)

	linked := stopNoticeSentSummary(tc, notice.ID)
	if linked.ClientSentAt != nil || linked.Crews[0].SentAt != nil {
		t.Fatalf("nothing is sent yet: %+v", linked)
	}
	tc.do(http.MethodPost, path, store.StopNoticeSentInput{CaseID: caseID}, http.StatusOK, nil)
	linked = stopNoticeSentSummary(tc, notice.ID)
	if linked.ClientSentAt == nil || linked.Crews[0].SentAt != nil {
		t.Fatalf("only the client text is sent: %+v", linked)
	}
	tc.do(http.MethodPost, path, store.StopNoticeSentInput{CaseID: caseID}, http.StatusOK, nil)
	tc.do(http.MethodPost, path, store.StopNoticeSentInput{CaseID: caseID, AssignmentID: assignment}, http.StatusOK, nil)
	linked = stopNoticeSentSummary(tc, notice.ID)
	if linked.ClientSentAt == nil || linked.Crews[0].SentAt == nil {
		t.Fatalf("client and crew texts are both sent: %+v", linked)
	}

	tc.do(http.MethodPost, path, store.StopNoticeSentInput{CaseID: other}, http.StatusNotFound, nil)
	tc.do(http.MethodPost, path, store.StopNoticeSentInput{CaseID: caseID, AssignmentID: 999999}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/stop-notices/999999/sent", store.StopNoticeSentInput{CaseID: caseID}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPost, path, store.StopNoticeSentInput{CaseID: caseID}, http.StatusUnauthorized, nil)
}

func TestStopNoticeEditClearsSendsOnlyWhenWordingOrDatesChange(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	other := tc.newCase("王宅")
	input := store.StopNoticeInput{StartsOn: "2027-02-05", EndsOn: "2027-02-14", Message: "暫停施工", CaseIDs: []int64{caseID, other}}
	notice := tc.stopNotice(input)
	path := fmt.Sprintf("/api/stop-notices/%d", notice.ID)
	tc.do(http.MethodPost, path+"/sent", store.StopNoticeSentInput{CaseID: caseID}, http.StatusOK, nil)

	tc.do(http.MethodPut, path, input, http.StatusOK, &notice)
	if notice.Cases[0].ClientSentAt == nil && notice.Cases[1].ClientSentAt == nil {
		t.Fatalf("saving without changes must keep the send marks: %+v", notice.Cases)
	}

	input.CaseIDs = []int64{other}
	tc.do(http.MethodPut, path, input, http.StatusOK, nil)
	input.CaseIDs = []int64{caseID, other}
	tc.do(http.MethodPut, path, input, http.StatusOK, &notice)
	for _, linked := range notice.Cases {
		if linked.ClientSentAt != nil {
			t.Fatalf("a case removed and re-added starts unsent: %+v", linked)
		}
	}

	tc.do(http.MethodPost, path+"/sent", store.StopNoticeSentInput{CaseID: caseID}, http.StatusOK, nil)
	input.EndsOn = "2027-02-16"
	tc.do(http.MethodPut, path, input, http.StatusOK, &notice)
	for _, linked := range notice.Cases {
		if linked.ClientSentAt != nil {
			t.Fatalf("changed dates make earlier sends stale: %+v", linked)
		}
	}
}

func TestStopNoticeListQueryCountIsFlat(t *testing.T) {
	t.Parallel()
	const budget = 5
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	listQueries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/stop-notices", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	first := tc.newCase("林宅")
	tc.assign(first, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-10", EndsOn: "2027-01-20"})
	tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{first}})
	few := listQueries()
	for _, name := range []string{"王宅", "李宅", "陳宅"} {
		caseID := tc.newCase(name)
		tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿水", StartsOn: "2026-12-10", EndsOn: "2027-01-20"})
		sent := tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{caseID}})
		tc.do(http.MethodPost, fmt.Sprintf("/api/stop-notices/%d/sent", sent.ID), store.StopNoticeSentInput{CaseID: caseID}, http.StatusOK, nil)
	}
	many := listQueries()
	if many > budget || many != few {
		t.Fatalf("GET /api/stop-notices ran %d queries with one notice and %d with four, budget %d", few, many, budget)
	}
}

func TestStopNoticeSendsDisappearWithTheirCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	keep := tc.newCase("王宅")
	notice := tc.stopNotice(store.StopNoticeInput{StartsOn: "2027-02-05", EndsOn: "2027-02-14", CaseIDs: []int64{caseID, keep}})
	tc.do(http.MethodPost, fmt.Sprintf("/api/stop-notices/%d/sent", notice.ID), store.StopNoticeSentInput{CaseID: caseID}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	var listed []store.StopNotice
	tc.do(http.MethodGet, "/api/stop-notices", nil, http.StatusOK, &listed)
	if len(listed) != 1 || len(listed[0].Cases) != 1 || listed[0].Cases[0].CaseID != keep {
		t.Fatalf("notice after deleting a case = %+v", listed)
	}
}
