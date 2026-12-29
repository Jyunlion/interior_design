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

type takeOverSite struct {
	caseID        int64
	before, after int64
	token         string
	seen          string
}

func (site takeOverSite) fine() store.TakeOverInput {
	return store.TakeOverInput{CrewIssueInput: store.CrewIssueInput{Name: "阿彩"}, Fine: true, Seen: site.seen}
}

func (site takeOverSite) problem(description string, photoIDs ...int64) store.TakeOverInput {
	return store.TakeOverInput{CrewIssueInput: store.CrewIssueInput{Name: "阿彩", Description: description, PhotoIDs: photoIDs}, Seen: site.seen}
}

func (tc *testClient) siteToTakeOver() takeOverSite {
	tc.t.Helper()
	today := tc.clock.In(taipei).Format(time.DateOnly)
	site := takeOverSite{caseID: tc.newCase("接手宅")}
	site.before = tc.assign(site.caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "老林木工", CrewPhone: "0987654321", StartsOn: shiftDay(today, -7), EndsOn: shiftDay(today, -1), AgreedPay: agreedPay(87654)})
	site.after = tc.assign(site.caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿彩", StartsOn: today, EndsOn: shiftDay(today, 4)})
	site.token = tc.assignmentLink(site.after)
	if offered := tc.anonymous().shareView(site.token).Crew.TakeOver; offered != nil {
		site.seen = offered.Seen
	}
	return site
}

func (tc *testClient) takeOver(token string, input store.TakeOverInput, wantStatus int) *shareTakeOver {
	tc.t.Helper()
	if wantStatus != http.StatusOK {
		tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/take-over", input, wantStatus, nil)
		return nil
	}
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/take-over", input, wantStatus, &view)
	return view.Crew.TakeOver
}

func TestTakeOverChecksDefaultReplaceAndReset(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/take-over-checks", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPut, "/api/take-over-checks", workStandardsRequest{}, http.StatusUnauthorized, nil)
	tc.login()
	var lists []workStandardView
	tc.do(http.MethodGet, "/api/take-over-checks", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultTakeOverChecks) || !lists[0].Example {
		t.Fatalf("default lists = %+v", lists)
	}
	for _, list := range store.DefaultTakeOverChecks {
		if len(list.Lines) < 3 || len(list.Lines) > 5 {
			t.Errorf("%s has %d checks, want 3 to 5", list.Trade, len(list.Lines))
		}
	}
	tc.do(http.MethodPut, "/api/take-over-checks", workStandardsRequest{Lists: store.DefaultTakeOverChecks}, http.StatusOK, nil)
	six := workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: "油漆", Lines: []string{"一", "二", "三", "四", "五", "六"}}}}
	tc.do(http.MethodPut, "/api/take-over-checks", six, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/take-over-checks", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: "油漆", Lines: []string{"板縫"}}}}, http.StatusOK, &lists)
	if len(lists) != 1 || lists[0].Example {
		t.Fatalf("saved lists = %+v", lists)
	}
	var standards []store.WorkStandardList
	tc.do(http.MethodGet, "/api/work-standards", nil, http.StatusOK, &standards)
	if len(standards) != len(store.DefaultWorkStandards) {
		t.Fatalf("saving take-over checks changed the work standards: %+v", standards)
	}
	site := tc.siteToTakeOver()
	if offered := tc.shareView(site.token).Crew.TakeOver; offered == nil || !slices.Equal(offered.Lines, []string{"板縫"}) {
		t.Fatalf("the crew is not shown the designer's own list: %+v", offered)
	}
	tc.do(http.MethodDelete, "/api/take-over-checks", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultTakeOverChecks) {
		t.Fatalf("reset lists = %+v", lists)
	}
}

func TestTheNextCrewSaysTheSiteIsFine(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	offered := tc.shareView(site.token).Crew.TakeOver
	if offered == nil || offered.AfterTrade != "木作" || len(offered.Lines) != 5 || offered.Answer != nil {
		t.Fatalf("offered = %+v", offered)
	}
	taken := tc.takeOver(site.token, site.fine(), http.StatusOK)
	if taken.Answer == nil || taken.Answer.By != "阿彩" || taken.Answer.Reported {
		t.Fatalf("answer = %+v", taken.Answer)
	}
	first := taken.Answer.At
	if arrived := tc.shareView(site.token).Crew.ArrivedAt; arrived == nil || !arrived.Equal(first) {
		t.Errorf("saying the site is fine recorded the arrival at %v, want %v", arrived, first)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	if again := tc.takeOver(site.token, site.fine(), http.StatusOK); !again.Answer.At.Equal(first) {
		t.Errorf("a second tap moved the time to %v", again.Answer.At)
	}
	visit := tc.scheduled(site.caseID, site.after)
	if visit.TakeOver == nil || visit.TakeOver.AfterTrade != "木作" || !visit.TakeOver.Fine || visit.TakeOver.IssueID != nil || !slices.Equal(visit.TakeOver.Lines, offered.Lines) {
		t.Fatalf("schedule = %+v", visit.TakeOver)
	}
	if tc.scheduled(site.caseID, site.before).TakeOver != nil {
		t.Error("the first crew on site has a take-over")
	}
	history := tc.takeOverEvent(site.caseID)
	if history.What != "接手木作，看過都沒問題" || history.Who != "油漆師傅" || history.CrewName != "阿彩" || !strings.Contains(history.Detail, "釘頭沒有凸出來") || history.PrivateNote != "" || history.Later != "" {
		t.Fatalf("history = %+v", history)
	}

	tc.takeOver(site.token, site.problem("其實轉角有裂"), http.StatusOK)
	history = tc.takeOverEvent(site.caseID)
	if history.Later != "師傅後來回報有問題" || history.PrivateNote != "其實轉角有裂" || !history.At.Equal(first) {
		t.Fatalf("history after a later report = %+v", history)
	}
}

func (tc *testClient) takeOverEvent(caseID int64) store.CaseEvent {
	tc.t.Helper()
	var history store.CaseHistory
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/history", caseID), nil, http.StatusOK, &history)
	index := slices.IndexFunc(history.Events, func(event store.CaseEvent) bool { return event.Kind == store.EventTakenOver })
	if index < 0 {
		tc.t.Fatalf("no take-over in the history: %+v", history.Events)
	}
	return history.Events[index]
}

func TestAProblemFoundAtTakeOverBecomesACrewIssue(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	photo := uploadedPhotoID(tc.anonymous(), "/api/share/"+site.token+"/crew-issue-photos")
	tc.takeOver(site.token, site.problem(" "), http.StatusBadRequest)
	mixed := site.problem("轉角撞凹")
	mixed.Fine = true
	tc.takeOver(site.token, mixed, http.StatusBadRequest)
	taken := tc.takeOver(site.token, site.problem("轉角撞凹", photo), http.StatusOK)
	if !taken.Answer.Reported {
		t.Fatalf("answer = %+v", taken.Answer)
	}
	tc.takeOver(site.token, site.problem("轉角撞凹", photo), http.StatusOK)
	tc.takeOver(site.token, site.problem("牆也濕了"), http.StatusConflict)

	var issues []store.CrewIssue
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-issues", site.caseID), nil, http.StatusOK, &issues)
	if len(issues) != 1 || issues[0].TakenOverFrom != "木作" || issues[0].Description != "轉角撞凹" || !slices.Equal(issues[0].PhotoIDs, []int64{photo}) || issues[0].Status != store.CrewIssueOpen {
		t.Fatalf("issues = %+v", issues)
	}
	if visit := tc.scheduled(site.caseID, site.after); visit.TakeOver.IssueID == nil || *visit.TakeOver.IssueID != issues[0].ID || visit.TakeOver.Fine {
		t.Fatalf("schedule = %+v", visit.TakeOver)
	}
	if history := tc.takeOverEvent(site.caseID); history.What != "接手木作，回報有問題" || history.PrivateNote != "轉角撞凹" {
		t.Fatalf("history = %+v", history)
	}

	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/crew-issues/%d/withdraw", site.token, issues[0].ID), nil, http.StatusOK, nil)
	if answer := tc.shareView(site.token).Crew.TakeOver.Answer; !answer.Withdrawn {
		t.Fatalf("answer after withdrawing = %+v", answer)
	}
	if history := tc.takeOverEvent(site.caseID); history.Later != "師傅後來撤回了回報的問題" {
		t.Fatalf("history after withdrawing = %+v", history)
	}
	if again := tc.takeOver(site.token, site.problem("牆也濕了"), http.StatusOK); again.Answer.Withdrawn {
		t.Fatalf("answer after reporting again = %+v", again.Answer)
	}
}

func TestTakeOverIsOnlyAskedWhenThereIsSomethingToTakeOver(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(taipei).Format(time.DateOnly)
	past := store.CrewAssignmentInput{Trade: "木作", CrewName: "老林", StartsOn: shiftDay(today, -7), EndsOn: shiftDay(today, -1)}
	arriving := store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿彩", StartsOn: today, EndsOn: shiftDay(today, 3)}
	changed := func(input store.CrewAssignmentInput, edit func(*store.CrewAssignmentInput)) store.CrewAssignmentInput {
		edit(&input)
		return input
	}
	for name, check := range map[string]struct {
		before, after store.CrewAssignmentInput
		asked         bool
	}{
		"arriving after another trade":     {past, arriving, true},
		"already on site for days":         {changed(past, func(i *store.CrewAssignmentInput) { i.EndsOn = shiftDay(today, -3) }), changed(arriving, func(i *store.CrewAssignmentInput) { i.StartsOn = shiftDay(today, -2) }), true},
		"another crew of the same trade":   {changed(past, func(i *store.CrewAssignmentInput) { i.Trade = "油漆" }), arriving, true},
		"months after the previous trade":  {changed(past, func(i *store.CrewAssignmentInput) { i.StartsOn, i.EndsOn = shiftDay(today, -90), shiftDay(today, -80) }), arriving, true},
		"not there yet":                    {past, changed(arriving, func(i *store.CrewAssignmentInput) { i.StartsOn = shiftDay(today, 2) }), false},
		"the previous crew is still there": {changed(past, func(i *store.CrewAssignmentInput) { i.EndsOn = shiftDay(today, 2) }), arriving, false},
		"the day before":                   {past, changed(arriving, func(i *store.CrewAssignmentInput) { i.StartsOn = shiftDay(today, 1) }), true},
		"first on site":                    {changed(past, func(i *store.CrewAssignmentInput) { i.StartsOn, i.EndsOn = shiftDay(today, 5), shiftDay(today, 6) }), arriving, false},
		"their own earlier visit":          {changed(past, func(i *store.CrewAssignmentInput) { i.CrewName = "阿彩" }), arriving, false},
		"same trade without a crew name":   {changed(past, func(i *store.CrewAssignmentInput) { i.Trade, i.CrewName = "油漆", "" }), arriving, false},
		"a trade without checks":           {past, changed(arriving, func(i *store.CrewAssignmentInput) { i.Trade = "窗簾" }), false},
	} {
		caseID := tc.newCase(name)
		tc.assign(caseID, check.before)
		token := tc.assignmentLink(tc.assign(caseID, check.after))
		if offered := tc.shareView(token).Crew.TakeOver; (offered != nil) != check.asked {
			t.Errorf("%s: offered = %+v, want asked %v", name, offered, check.asked)
		} else if offered == nil {
			tc.takeOver(token, store.TakeOverInput{CrewIssueInput: store.CrewIssueInput{Name: "阿彩"}, Fine: true}, http.StatusConflict)
		}
	}
}

func TestTheDayBeforeACrewCanLookAndReportButNotSayItIsFine(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(taipei).Format(time.DateOnly)
	caseID := tc.newCase("明天進場宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "老林", StartsOn: shiftDay(today, -7), EndsOn: today})
	site := takeOverSite{token: tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿彩", StartsOn: shiftDay(today, 1), EndsOn: shiftDay(today, 3)}))}
	offered := tc.shareView(site.token).Crew.TakeOver
	if offered == nil || offered.AfterTrade != "木作" {
		t.Fatalf("offered the day before = %+v", offered)
	}
	site.seen = offered.Seen
	tc.takeOver(site.token, site.fine(), http.StatusConflict)
	if taken := tc.takeOver(site.token, site.problem("轉角撞凹"), http.StatusOK); !taken.Answer.Reported {
		t.Fatalf("answer = %+v", taken.Answer)
	}
}

func TestTakeOverOnlyListsWhatThePreviousTradeDid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(taipei).Format(time.DateOnly)
	for _, tt := range []struct {
		before, after string
		want          []string
	}{
		{"水電", "木作", []string{"要封起來的管線都做完了，水管試過壓", "出線的位置和圖一樣，線留得夠長"}},
		{"水電工程", "泥作", []string{"水管試過壓不漏，管線都固定好", "出線盒、排水孔的位置和圖一樣"}},
		{"拆除", "泥作", []string{"牆面、地面打乾淨，沒有鬆動的水泥塊"}},
		{"空調", "泥作", []string{"空調做好的地方沒有裂開、撞凹或刮傷"}},
	} {
		caseID := tc.newCase(tt.before + tt.after)
		tc.assign(caseID, store.CrewAssignmentInput{Trade: tt.before, CrewName: "前", StartsOn: shiftDay(today, -7), EndsOn: shiftDay(today, -1)})
		token := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: tt.after, CrewName: "後", StartsOn: today, EndsOn: shiftDay(today, 3)}))
		if offered := tc.shareView(token).Crew.TakeOver; offered == nil || !slices.Equal(offered.Lines, tt.want) {
			t.Errorf("%s after %s = %+v, want %v", tt.after, tt.before, offered, tt.want)
		}
	}
}

func TestTakeOverNeverStandsInTheWayOfWorking(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+site.token+"/confirm", confirmRequest{Name: "阿彩", Seen: []string{tc.shareView(site.token).Fingerprint}}, http.StatusOK, nil)
	var done shareView
	client.do(http.MethodPost, "/api/share/"+site.token+"/done", store.CrewDoneInput{Name: "阿彩"}, http.StatusOK, &done)
	if done.Crew.DoneAt == nil || done.Crew.TakeOver != nil {
		t.Fatalf("after reporting done: %+v", done.Crew.TakeOver)
	}
	tc.takeOver(site.token, site.fine(), http.StatusConflict)
}

func TestTakeOverAsksAgainWhenTheChecksChanged(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	tc.do(http.MethodPut, "/api/take-over-checks", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: "油漆", Lines: []string{"板縫"}}}}, http.StatusOK, nil)
	tc.takeOver(site.token, site.fine(), http.StatusConflict)
	site.seen = tc.shareView(site.token).Crew.TakeOver.Seen
	tc.takeOver(site.token, site.fine(), http.StatusOK)
	tc.do(http.MethodDelete, "/api/take-over-checks", nil, http.StatusOK, nil)
	if kept := tc.shareView(site.token).Crew.TakeOver; !slices.Equal(kept.Lines, []string{"板縫"}) {
		t.Fatalf("the answered checks changed: %+v", kept)
	}
}

func TestTakeOverTellsNobodyMoreThanTheTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	tc.takeOver(site.token, site.problem("天花板板縫翹起來"), http.StatusOK)
	next := tc.anonymous().read("/api/share/" + site.token)
	for _, private := range []string{"老林木工", "0987654321", "87654"} {
		if strings.Contains(next, private) {
			t.Errorf("the next crew sees %s of the previous crew", private)
		}
	}
	peer := tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", site.caseID), http.StatusOK)
	for who, token := range map[string]string{"the previous crew": tc.assignmentLink(site.before), "the client": tc.progressToken(site.caseID)} {
		if body := tc.anonymous().read("/api/share/" + token); strings.Contains(body, "天花板板縫翹起來") || strings.Contains(body, `"takeOver"`) {
			t.Errorf("%s sees the take-over", who)
		}
	}
	if body := tc.anonymous().read("/api/share/" + peer); strings.Contains(body, `"takeOver"`) {
		t.Error("a peer sees the take-over")
	}
}

func TestReplacingTheCrewAsksTheNewOneToTakeOver(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	tc.takeOver(site.token, site.fine(), http.StatusOK)
	visit := tc.scheduled(site.caseID, site.after).CrewAssignmentInput
	visit.CrewName = "阿國"
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", site.after), visit, http.StatusOK, nil)
	if offered := tc.shareView(tc.assignmentLink(site.after)).Crew.TakeOver; offered == nil || offered.Answer != nil {
		t.Fatalf("the new crew is shown %+v", offered)
	}
}

func TestACrewThatWasCalledOffLeavesNothingToTakeOver(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(taipei).Format(time.DateOnly)
	site := tc.siteToTakeOver()
	calledOff := tc.assign(site.caseID, store.CrewAssignmentInput{Trade: "玻璃", CrewName: "小玻", StartsOn: shiftDay(today, -2), EndsOn: today})
	if offered := tc.shareView(site.token).Crew.TakeOver; offered == nil || offered.AfterTrade != "玻璃" {
		t.Fatalf("the last crew on site should be the glazier: %+v", offered)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/leftover-visits/call-off", site.caseID), store.VisitsCalledOffInput{VisitIDs: []int64{calledOff}}, http.StatusOK, nil)
	if offered := tc.shareView(site.token).Crew.TakeOver; offered == nil || offered.AfterTrade != "木作" {
		t.Fatalf("a crew that never came should be skipped: %+v", offered)
	}
}
