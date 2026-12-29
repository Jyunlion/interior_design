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

type siteToLeave struct {
	caseID, visit int64
	token         string
	seen          string
}

func (site siteToLeave) left(last bool) store.LeaveInput {
	return store.LeaveInput{Name: "阿德", Last: last, Seen: site.seen}
}

func (tc *testClient) reportsLabor(token, workOn string) *shareLeave {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/labor-days", store.CrewLaborReportInput{Name: "阿德", WorkOn: workOn, Workers: 2}, http.StatusOK, &view)
	return view.Crew.Leave
}

func (tc *testClient) siteToLeave() siteToLeave {
	tc.t.Helper()
	today := tc.clock.In(taipei).Format(time.DateOnly)
	site := siteToLeave{caseID: tc.newCase("離場宅")}
	site.visit = tc.assign(site.caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿德", StartsOn: today, EndsOn: shiftDay(today, 3), SundayWork: true, DayRate: agreedPay(2800)})
	site.token = tc.assignmentLink(site.visit)
	if leave := tc.reportsLabor(site.token, today); leave != nil {
		site.seen = leave.Seen
	}
	return site
}

func (tc *testClient) leaves(token string, input store.LeaveInput, wantStatus int) *shareLeave {
	tc.t.Helper()
	if wantStatus != http.StatusOK {
		tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/leave", input, wantStatus, nil)
		return nil
	}
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/leave", input, wantStatus, &view)
	return view.Crew.Leave
}

func (tc *testClient) at(clock string) {
	tc.t.Helper()
	moment, err := time.ParseInLocation("2006-01-02 15:04", clock, taipei)
	if err != nil {
		tc.t.Fatal(err)
	}
	*tc.clock = moment
}

func TestLeaveChecksDefaultReplaceAndReset(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/leave-checks", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPut, "/api/leave-checks", workStandardsRequest{}, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPut, "/api/cases/1/leave-check", nil, http.StatusUnauthorized, nil)
	tc.login()
	var lists []workStandardView
	tc.do(http.MethodGet, "/api/leave-checks", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultLeaveChecks) || !lists[0].Example || lists[0].Trade != store.EveryTradeLeaves || lists[1].Trade != store.LastOneLeaves {
		t.Fatalf("default lists = %+v", lists)
	}
	own := workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: store.EveryTradeLeaves, Lines: []string{"水關了"}}, {Trade: "泥作", Lines: []string{"攪拌桶洗好", "水關了"}}}}
	tc.do(http.MethodPut, "/api/leave-checks", own, http.StatusOK, &lists)
	if len(lists) != 2 || lists[0].Example {
		t.Fatalf("saved lists = %+v", lists)
	}
	site := tc.siteToLeave()
	leave := tc.shareView(site.token).Crew.Leave
	if leave == nil || !slices.Equal(leave.Lines, []string{"水關了", "攪拌桶洗好"}) || len(leave.LastLines) != 0 {
		t.Fatalf("the crew is not shown the designer's own list: %+v", leave)
	}
	tc.leaves(site.token, site.left(true), http.StatusBadRequest)
	tc.do(http.MethodPut, "/api/leave-checks", workStandardsRequest{Lists: []store.WorkStandardListInput{}}, http.StatusOK, nil)
	if leave := tc.shareView(site.token).Crew.Leave; leave != nil {
		t.Fatalf("asked although the designer removed every item: %+v", leave)
	}
	tc.do(http.MethodDelete, "/api/leave-checks", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultLeaveChecks) {
		t.Fatalf("reset lists = %+v", lists)
	}
}

func TestACrewSaysTheSiteIsSafeAfterReportingTheDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-01 17:20")
	site := tc.siteToLeave()
	asked := tc.shareView(site.token).Crew.Leave
	if asked == nil || !asked.Alone || asked.Answer != nil || len(asked.Lines) != 3 || len(asked.LastLines) != 2 {
		t.Fatalf("asked = %+v", asked)
	}
	first := tc.leaves(site.token, site.left(false), http.StatusOK).Answer
	if first == nil || first.By != "阿德" || first.Last {
		t.Fatalf("answer = %+v", first)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	if again := tc.leaves(site.token, site.left(false), http.StatusOK).Answer; !again.At.Equal(first.At) {
		t.Errorf("a second tap moved the time to %v", again.At)
	}
	last := tc.leaves(site.token, site.left(true), http.StatusOK).Answer
	if !last.Last || !last.At.After(first.At) {
		t.Fatalf("leaving last after all = %+v", last)
	}
	if kept := tc.leaves(site.token, site.left(false), http.StatusOK).Answer; !kept.Last || !kept.At.Equal(last.At) {
		t.Errorf("a later tap took the locked door back: %+v", kept)
	}
	day := tc.scheduled(site.caseID, site.visit).LaborDays[0]
	if day.Leave == nil || !day.Leave.Last || day.Leave.By != "阿德" || !slices.Contains(day.Leave.Lines, "大門鎖好，鑰匙收好") {
		t.Fatalf("labor day = %+v", day.Leave)
	}
	tc.at("2026-12-02 17:00")
	if leave := tc.shareView(site.token).Crew.Leave; leave != nil {
		t.Fatalf("asked before the crew reported the next day: %+v", leave)
	}
	if next := tc.reportsLabor(site.token, "2026-12-02"); next == nil || next.Answer != nil {
		t.Fatalf("the answer of the day before counts for today: %+v", next)
	}
}

func TestACrewPaidForTheWholeJobCanSayTheSiteIsSafeEveryDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-01 17:20")
	caseID := tc.newCase("包工宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "老林", StartsOn: "2026-12-01", EndsOn: "2026-12-02", AgreedPay: agreedPay(87654)})
	token := tc.assignmentLink(visit)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "老林"}, http.StatusOK, nil)
	first := tc.shareView(token).Crew.Leave
	if first == nil || first.Answer != nil {
		t.Fatalf("on the first of two days = %+v", first)
	}
	tc.leaves(token, store.LeaveInput{Name: "老林", Last: true, Seen: first.Seen}, http.StatusOK)
	if leaves := tc.scheduled(caseID, visit).Leaves; len(leaves) != 1 || leaves[0].WorkOn != "2026-12-01" || leaves[0].By != "老林" || !leaves[0].Last {
		t.Fatalf("on the schedule = %+v", leaves)
	}
	tc.at("2026-12-02 17:20")
	if next := tc.shareView(token).Crew.Leave; next == nil || next.Answer != nil {
		t.Fatalf("the answer of the day before counts for today: %+v", next)
	}
	var done shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/done", store.CrewDoneInput{Name: "老林"}, http.StatusOK, &done)
	if done.Crew.Leave == nil || !done.Crew.Leave.Alone {
		t.Fatalf("after reporting done = %+v", done.Crew.Leave)
	}
	tc.leaves(token, store.LeaveInput{Name: "老林", Last: true, Seen: done.Crew.Leave.Seen}, http.StatusOK)
	var history store.CaseHistory
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/history", caseID), nil, http.StatusOK, &history)
	at := slices.IndexFunc(history.Events, func(event store.CaseEvent) bool { return event.What == "最後離開，看過工地都好了" })
	if at < 0 || !strings.Contains(history.Events[at].Detail, "大門鎖好") || history.Events[at].Who != "木作師傅" || history.Events[at].CrewName != "老林" || history.Events[at].PrivateNote != "" {
		t.Fatalf("history = %+v", history.Events)
	}
}

func TestACrewIsNotAskedToLeaveASiteItIsNotWorkingOn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-01 17:20")
	caseID := tc.newCase("包工宅")
	for name, visit := range map[string]store.CrewAssignmentInput{
		"one day only":  {Trade: "玻璃", CrewName: "小玻", StartsOn: "2026-12-01", EndsOn: "2026-12-01"},
		"from tomorrow": {Trade: "木作", CrewName: "老林", StartsOn: "2026-12-02", EndsOn: "2026-12-04"},
		"last week":     {Trade: "泥作", CrewName: "阿德", StartsOn: "2026-11-23", EndsOn: "2026-11-27"},
	} {
		token := tc.assignmentLink(tc.assign(caseID, visit))
		tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": visit.CrewName}, http.StatusOK, nil)
		if leave := tc.shareView(token).Crew.Leave; leave != nil {
			t.Errorf("%s: asked %+v", name, leave)
		}
		tc.leaves(token, store.LeaveInput{Name: visit.CrewName}, http.StatusConflict)
	}
}

func TestTheDoorIsOnlyTakenForGrantedWhenNobodyElseIsOnSite(t *testing.T) {
	t.Parallel()
	for name, tt := range map[string]struct {
		other store.CrewAssignmentInput
		done  bool
		alone bool
	}{
		"another crew today":           {other: store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-03"}},
		"another crew from tomorrow":   {other: store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-02", EndsOn: "2026-12-03"}, alone: true},
		"the same crew in two trades":  {other: store.CrewAssignmentInput{Trade: "防水", CrewName: "阿德", StartsOn: "2026-11-30", EndsOn: "2026-12-03"}, alone: true},
		"a crew that finished earlier": {other: store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-03"}, done: true, alone: true},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			tc.at("2026-11-30 17:00")
			caseID := tc.newCase("離場宅")
			other := tc.assignmentLink(tc.assign(caseID, tt.other))
			if tt.done {
				tc.anonymous().do(http.MethodPost, "/api/share/"+other+"/done", store.CrewDoneInput{Name: "阿明"}, http.StatusOK, nil)
			}
			tc.at("2026-12-01 17:20")
			token := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿德", StartsOn: "2026-12-01", EndsOn: "2026-12-03", DayRate: agreedPay(2800)}))
			if leave := tc.reportsLabor(token, "2026-12-01"); leave == nil || leave.Alone != tt.alone {
				t.Fatalf("leave = %+v, want alone %v", leave, tt.alone)
			}
		})
	}
}

func TestTheLastOfTwoCrewsIsAloneOnceTheOtherOneLeft(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-01 17:20")
	site := tc.siteToLeave()
	other := tc.assignmentLink(tc.assign(site.caseID, store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿財", StartsOn: "2026-12-01", EndsOn: "2026-12-03", DayRate: agreedPay(3000)}))
	if leave := tc.reportsLabor(other, "2026-12-01"); leave.Alone {
		t.Fatalf("alone while the other crew is still there: %+v", leave)
	}
	tc.leaves(site.token, site.left(false), http.StatusOK)
	if leave := tc.shareView(other).Crew.Leave; !leave.Alone {
		t.Fatalf("not alone after the other crew left: %+v", leave)
	}
}

func TestLeavingAfterMidnightCountsForTheDayThatWasWorked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-01 20:00")
	site := tc.siteToLeave()
	tc.at("2026-12-02 00:40")
	if leave := tc.shareView(site.token).Crew.Leave; leave == nil || leave.Answer != nil {
		t.Fatalf("no longer asked after midnight: %+v", leave)
	}
	tc.leaves(site.token, site.left(true), http.StatusOK)
	tc.at("2026-12-02 17:00")
	tomorrow := tc.reportsLabor(site.token, "2026-12-02")
	if tomorrow == nil || tomorrow.Answer != nil {
		t.Fatalf("leaving after midnight answers for the next day: %+v", tomorrow)
	}
	days := tc.scheduled(site.caseID, site.visit).LaborDays
	if days[0].WorkOn != "2026-12-02" || days[0].Leave != nil || days[1].Leave == nil {
		t.Fatalf("labor days = %+v", days)
	}
	if leaves := tc.dayWrapUp().Leaves; leaves == nil || len(leaves) != 0 {
		t.Fatalf("last night is listed as today: %+v", leaves)
	}
}

func TestWrapUpKnowsWhoLeftAndTheDesignerTicksItOff(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-01 15:59")
	site := tc.siteToLeave()
	if leaves := tc.dayWrapUp().Leaves; leaves != nil {
		t.Fatalf("asked before anybody goes home: %+v", leaves)
	}
	tc.at("2026-12-01 17:20")
	if leaves := tc.dayWrapUp().Leaves; leaves == nil || len(leaves) != 0 {
		t.Fatalf("nobody left yet = %+v", leaves)
	}
	tc.leaves(site.token, site.left(false), http.StatusOK)
	if leaves := tc.dayWrapUp().Leaves; len(leaves) != 1 || leaves[0].CaseID != site.caseID || leaves[0].Crew != "泥作 阿德" || leaves[0].Last {
		t.Fatalf("left without the door = %+v", leaves)
	}
	path := fmt.Sprintf("/api/cases/%d/leave-check", site.caseID)
	tc.do(http.MethodPut, path, nil, http.StatusNoContent, nil)
	tc.do(http.MethodPut, path, nil, http.StatusNoContent, nil)
	if leaves := tc.dayWrapUp().Leaves; len(leaves) != 2 || !leaves[1].Last || leaves[1].Crew != "" {
		t.Fatalf("ticked off = %+v", leaves)
	}
	if leave := tc.shareView(site.token).Crew.Leave; leave.Answer.Last {
		t.Fatal("the designer's tick changed what the crew said")
	}
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	if leaves := tc.dayWrapUp().Leaves; len(leaves) != 1 {
		t.Fatalf("taken back = %+v", leaves)
	}
	tc.do(http.MethodPut, "/api/cases/99999/leave-check", nil, http.StatusNotFound, nil)
	onlyEveryone := workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: store.EveryTradeLeaves, Lines: []string{"水關了"}}}}
	tc.do(http.MethodPut, "/api/leave-checks", onlyEveryone, http.StatusOK, nil)
	if leaves := tc.dayWrapUp().Leaves; len(leaves) != 1 || !leaves[0].Last {
		t.Fatalf("the door is still asked about after the designer removed it: %+v", leaves)
	}
	tc.do(http.MethodPut, "/api/leave-checks", workStandardsRequest{Lists: []store.WorkStandardListInput{}}, http.StatusOK, nil)
	if leaves := tc.dayWrapUp().Leaves; leaves != nil {
		t.Fatalf("listed although nothing is checked: %+v", leaves)
	}
}

func TestLeavingAsksAgainWhenTheChecksChangedAndTellsNobodyElse(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.at("2026-12-01 17:20")
	site := tc.siteToLeave()
	tc.do(http.MethodPut, "/api/leave-checks", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: store.EveryTradeLeaves, Lines: []string{"瓦斯關了"}}}}, http.StatusOK, nil)
	tc.leaves(site.token, site.left(false), http.StatusConflict)
	site.seen = tc.shareView(site.token).Crew.Leave.Seen
	tc.leaves(site.token, site.left(false), http.StatusOK)
	other := tc.assignmentLink(tc.assign(site.caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-01"}))
	for who, token := range map[string]string{"the client": tc.progressLink(site.caseID), "another crew": other} {
		if body := tc.anonymous().read("/api/share/" + token); strings.Contains(body, "瓦斯關了") || strings.Contains(body, `"leave"`) {
			t.Errorf("%s sees who left", who)
		}
	}
}

func TestMyScheduleAsksBeforeLeavingEachSite(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	fixture := seedCrewScheduleLabor(tc)
	var link shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/schedule-link", nil, http.StatusOK, &link)
	crew := tc.anonymous()
	leavePath := func(id int64) string { return fmt.Sprintf("/api/share/%s/visits/%d/leave", link.Token, id) }
	crew.do(http.MethodPost, leavePath(fixture.activeID), store.LeaveInput{Name: "阿明"}, http.StatusConflict, nil)
	var view crewScheduleView
	crew.do(http.MethodPost, visitLaborPath(link.Token, fixture.activeID), store.CrewScheduleLaborInput{Name: "阿明", Workers: 2}, http.StatusOK, &view)
	asked := scheduleVisit(t, view, fixture.activeID).Labor.Leave
	if asked == nil || asked.Answer != nil || len(asked.Lines) != 3 || len(asked.LastLines) != 2 {
		t.Fatalf("asked = %+v", asked)
	}
	input := store.LeaveInput{Name: "阿明", Last: true, Seen: asked.Seen}
	for _, id := range []int64{fixture.upcomingID, fixture.lumpID, fixture.otherID, fixture.doneID, fixture.archivedID, 999999} {
		crew.do(http.MethodPost, leavePath(id), input, http.StatusNotFound, nil)
	}
	crew.do(http.MethodPost, leavePath(fixture.activeID), input, http.StatusOK, &view)
	if answer := scheduleVisit(t, view, fixture.activeID).Labor.Leave.Answer; answer == nil || !answer.Last {
		t.Fatalf("answer = %+v", answer)
	}
}
