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

func (site takeOverSite) issues(tc *testClient) []store.CrewIssue {
	tc.t.Helper()
	var issues []store.CrewIssue
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-issues", site.caseID), nil, http.StatusOK, &issues)
	return issues
}

func (site takeOverSite) reportProblem(tc *testClient, description string) store.CrewIssue {
	tc.t.Helper()
	photo := uploadedPhotoID(tc.anonymous(), "/api/share/"+site.token+"/crew-issue-photos")
	tc.takeOver(site.token, site.problem(description, photo), http.StatusOK)
	return site.issues(tc)[0]
}

func (site takeOverSite) askForFix(tc *testClient, visitID int64) store.CrewIssue {
	tc.t.Helper()
	issue := site.issues(tc)[0]
	tc.actOnFix(issue.ID, "", store.CrewFixInput{AssignmentID: visitID}, http.StatusOK)
	return tc.actOnFix(issue.ID, "/sent", nil, http.StatusOK)
}

func (tc *testClient) actOnFix(issueID int64, action string, input any, wantStatus int) store.CrewIssue {
	tc.t.Helper()
	var issue store.CrewIssue
	path := fmt.Sprintf("/api/crew-issues/%d/fix%s", issueID, action)
	if wantStatus != http.StatusOK {
		tc.do(http.MethodPost, path, input, wantStatus, nil)
		return issue
	}
	tc.do(http.MethodPost, path, input, wantStatus, &issue)
	return issue
}

func (tc *testClient) crewIssueSeen(token string) shareCrewIssue {
	tc.t.Helper()
	return tc.anonymous().shareView(token).Crew.Issues[0]
}

func (site takeOverSite) carpenterDone(tc *testClient, confirmed bool) string {
	tc.t.Helper()
	token := tc.assignmentLink(site.before)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/done", store.CrewDoneInput{Name: "老林"}, http.StatusOK, nil)
	if confirmed {
		tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", site.before), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	}
	return token
}

func (tc *testClient) reportFixed(token string) {
	tc.t.Helper()
	*tc.clock = tc.clock.Add(time.Hour)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/rework-done", store.CrewReworkDoneInput{Name: "老林", Note: "補平了"}, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Hour)
}

func TestThePreviousCrewIsAskedToComeBackAndFix(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	carpenter := site.carpenterDone(tc, true)
	issue := site.reportProblem(tc, "轉角撞凹")
	if len(issue.Fixers) != 1 || issue.Fixers[0].AssignmentID != site.before || issue.Fixers[0].CrewName != "老林木工" || issue.Fix != nil {
		t.Fatalf("fixers = %+v, fix = %+v", issue.Fixers, issue.Fix)
	}

	asked := tc.actOnFix(issue.ID, "", store.CrewFixInput{AssignmentID: site.before}, http.StatusOK)
	if asked.Status != store.CrewIssueHandled || asked.Fix.State != store.CrewFixUnsent || asked.Fix.Trade != "木作" || asked.Fix.NeededOn == "" {
		t.Fatalf("asked = %+v", asked.Fix)
	}
	if seen := tc.crewIssueSeen(site.token); seen.Progress != crewIssueArranging {
		t.Errorf("the painter is told %q before the carpenter heard anything", seen.Progress)
	}
	if waits := tc.caseSummary(site.caseID).CrewFixes; len(waits) != 1 || waits[0].State != store.CrewFixUnsent {
		t.Fatalf("home waits = %+v", waits)
	}
	if again := tc.actOnFix(issue.ID, "", store.CrewFixInput{AssignmentID: site.before}, http.StatusOK); !again.Fix.AskedAt.Equal(asked.Fix.AskedAt) {
		t.Error("a second tap asked again")
	}
	tc.actOnFix(issue.ID, "/sent", nil, http.StatusOK)

	summary := tc.caseSummary(site.caseID)
	if len(summary.CrewFixes) != 1 || summary.OpenCrewIssues != 0 || summary.CrewDoneToConfirm != 0 || summary.WaitingSince["crewFixes"] == "" {
		t.Fatalf("summary = %+v", summary)
	}
	if wait := summary.CrewFixes[0]; wait.State != store.CrewFixWaiting || wait.Trade != "木作" || wait.CrewName != "老林木工" || wait.ForTrade != "油漆" || wait.SentOn == "" || wait.NeededOn != wait.SentOn {
		t.Fatalf("wait = %+v", wait)
	}
	if seen := tc.crewIssueSeen(site.token); seen.Progress != crewIssueFixing || seen.FixTrade != "木作" {
		t.Fatalf("the painter sees %+v", seen)
	}
	rework := tc.anonymous().shareView(carpenter).Crew.Rework
	if rework == nil || !strings.Contains(rework.Note, "油漆進場時看到：轉角撞凹") || !slices.Equal(rework.PhotoIDs, issue.PhotoIDs) {
		t.Fatalf("the carpenter sees %+v", rework)
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", carpenter, issue.PhotoIDs[0]), nil, http.StatusOK, nil)

	if answer := tc.shareView(site.token).Crew.TakeOver.Answer; answer.Outcome != "" {
		t.Errorf("answer while waiting for the fix = %+v", answer)
	}

	tc.reportFixed(carpenter)
	summary = tc.caseSummary(site.caseID)
	if summary.CrewFixes[0].State != store.CrewFixReported || summary.CrewDoneToConfirm != 0 {
		t.Fatalf("after the carpenter reported: %+v, to confirm %d", summary.CrewFixes, summary.CrewDoneToConfirm)
	}
	if seen := tc.crewIssueSeen(site.token); seen.Progress != crewIssueFixReported {
		t.Errorf("the painter sees %q", seen.Progress)
	}
	if answer := tc.shareView(site.token).Crew.TakeOver.Answer; answer.Outcome != store.TakeOverFixReported || answer.FixTrade != "木作" {
		t.Errorf("answer once reported fixed = %+v", answer)
	}

	settled := tc.actOnFix(issue.ID, "/done", nil, http.StatusOK)
	if settled.Fix.State != store.CrewFixDone {
		t.Fatalf("settled = %+v", settled.Fix)
	}
	if summary = tc.caseSummary(site.caseID); len(summary.CrewFixes) != 0 || summary.CrewDoneToConfirm != 0 {
		t.Fatalf("after settling: %+v, to confirm %d", summary.CrewFixes, summary.CrewDoneToConfirm)
	}
	if seen := tc.crewIssueSeen(site.token); seen.Progress != crewIssueFixed || seen.FixTrade != "木作" {
		t.Errorf("the painter sees %+v", seen)
	}
	if answer := tc.shareView(site.token).Crew.TakeOver.Answer; answer.Outcome != store.TakeOverFixed || answer.FixTrade != "木作" {
		t.Errorf("answer once fixed = %+v", answer)
	}
	if taken := tc.scheduled(site.caseID, site.after).TakeOver; taken.Outcome != store.TakeOverFixed || taken.FixTrade != "木作" {
		t.Errorf("on the schedule = %+v", taken)
	}
	if visit := tc.scheduled(site.caseID, site.before); visit.DoneConfirmedAt == nil {
		t.Error("the carpenter's work was confirmed before and should be again")
	}
	if history := tc.takeOverEvent(site.caseID); !strings.HasPrefix(history.Later, "木作師傅回來改好了") {
		t.Errorf("history = %q", history.Later)
	}
	tc.actOnFix(issue.ID, "/cancel", nil, http.StatusConflict)
}

func TestConfirmingThePreviousCrewSettlesTheFix(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	carpenter := site.carpenterDone(tc, false)
	issue := site.reportProblem(tc, "轉角撞凹")
	site.askForFix(tc, site.before)
	tc.reportFixed(carpenter)
	confirm := fmt.Sprintf("/api/schedule/%d/done-confirmed", site.before)
	tc.do(http.MethodPut, confirm, store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	if fix := site.issues(tc)[0].Fix; fix.State != store.CrewFixDone {
		t.Fatalf("fix = %+v", fix)
	}
	tc.do(http.MethodPut, confirm, store.CrewDoneConfirmInput{Confirmed: false}, http.StatusOK, nil)
	if fix := site.issues(tc)[0].Fix; fix.State != store.CrewFixReported {
		t.Fatalf("fix after undoing = %+v", fix)
	}
	again := tc.actOnFix(issue.ID, "", store.CrewFixInput{AssignmentID: site.before}, http.StatusOK)
	if again.Fix.State != store.CrewFixUnsent || !strings.HasPrefix(again.Fix.Note, "還沒改好") {
		t.Fatalf("asked again = %+v", again.Fix)
	}
	if rework := tc.anonymous().shareView(carpenter).Crew.Rework; rework.DoneAt != nil || !strings.Contains(rework.Note, "還沒改好") {
		t.Fatalf("the carpenter sees %+v", rework)
	}
}

func TestACrewThatNeverReportedDoneCanBeAskedToo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	site.reportProblem(tc, "轉角撞凹")
	site.askForFix(tc, site.before)
	carpenter := tc.assignmentLink(site.before)
	if crew := tc.anonymous().shareView(carpenter).Crew; crew.DoneAt != nil || crew.Rework == nil {
		t.Fatalf("the carpenter sees %+v", crew.CrewDoneReview)
	}
	tc.reportFixed(carpenter)
	if crew := tc.anonymous().shareView(carpenter).Crew; crew.DoneAt == nil || crew.DoneBy != "老林" {
		t.Fatalf("reporting the fix should report the work done too: %+v", crew)
	}
	if fix := site.issues(tc)[0].Fix; fix.State != store.CrewFixReported {
		t.Fatalf("fix = %+v", fix)
	}
}

func TestTheDesignerCallsTheFixOff(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	carpenter := site.carpenterDone(tc, true)
	issue := site.reportProblem(tc, "轉角撞凹")
	site.askForFix(tc, site.before)
	cancelled := tc.actOnFix(issue.ID, "/cancel", nil, http.StatusOK)
	if cancelled.Status != store.CrewIssueOpen || cancelled.Fix != nil || cancelled.HandledAt != nil {
		t.Fatalf("cancelled = %+v", cancelled)
	}
	crew := tc.anonymous().shareView(carpenter).Crew
	if crew.Rework != nil || crew.DoneConfirmedAt == nil {
		t.Fatalf("the carpenter still sees %+v", crew.CrewDoneReview)
	}
	if seen := tc.crewIssueSeen(site.token); seen.Progress != crewIssueWaiting {
		t.Errorf("the painter sees %q", seen.Progress)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-issues/%d/dismiss", issue.ID), nil, http.StatusOK, nil)
	tc.actOnFix(issue.ID, "/done", nil, http.StatusConflict)
}

func TestAFixIsAddedToAnOpenRework(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	carpenter := site.carpenterDone(tc, false)
	own := tc.uploadPhoto(site.caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", site.before), store.CrewReworkInput{Note: "門縫要補", PhotoIDs: []int64{own}}, http.StatusOK, nil)
	issue := site.reportProblem(tc, "轉角撞凹")
	site.askForFix(tc, site.before)
	rework := tc.anonymous().shareView(carpenter).Crew.Rework
	if !strings.HasPrefix(rework.Note, "門縫要補\n\n") || !strings.Contains(rework.Note, "轉角撞凹") || len(rework.PhotoIDs) != 2 {
		t.Fatalf("rework = %+v", rework)
	}
	tc.actOnFix(issue.ID, "/done", nil, http.StatusOK)
	rework = tc.anonymous().shareView(carpenter).Crew.Rework
	if rework == nil || rework.Note != "門縫要補" || !slices.Equal(rework.PhotoIDs, []int64{own}) || rework.DoneAt != nil {
		t.Fatalf("the designer's own request should stay: %+v", rework)
	}
}

func TestWhoCanBeAskedToFix(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(taipei).Format(time.DateOnly)
	site := tc.siteToTakeOver()
	earlier := func(trade, crewName string, from, to int) int64 {
		return tc.assign(site.caseID, store.CrewAssignmentInput{Trade: trade, CrewName: crewName, StartsOn: shiftDay(today, from), EndsOn: shiftDay(today, to)})
	}
	earlier("木作", "老林木工", -30, -28)
	other := earlier("木作工程", "阿木", -20, -18)
	earlier("木作", "阿彩", -15, -14)
	mason := earlier("泥作", "阿泥", -40, -38)
	later := earlier("木作", "小木", 20, 21)
	issue := site.reportProblem(tc, "轉角撞凹")
	asked := []int64{}
	for _, fixer := range issue.Fixers {
		asked = append(asked, fixer.AssignmentID)
	}
	if !slices.Equal(asked, []int64{site.before, other}) {
		t.Fatalf("fixers = %+v", issue.Fixers)
	}
	for _, wrong := range []int64{mason, later, site.after, 999999} {
		tc.actOnFix(issue.ID, "", store.CrewFixInput{AssignmentID: wrong}, http.StatusBadRequest)
	}
	site.askForFix(tc, site.before)
	if moved := tc.actOnFix(issue.ID, "", store.CrewFixInput{AssignmentID: other}, http.StatusOK); moved.Fix.CrewName != "阿木" || moved.Fix.State != store.CrewFixUnsent {
		t.Fatalf("asked another carpenter: %+v", moved.Fix)
	}
	if visit := tc.scheduled(site.caseID, site.before); visit.Rework != nil {
		t.Errorf("the first carpenter is still asked: %+v", visit.Rework)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", other), nil, http.StatusNoContent, nil)
	if reopened := site.issues(tc)[0]; reopened.Status != store.CrewIssueOpen || reopened.Fix != nil {
		t.Fatalf("nobody is left to fix it, so it waits for the designer again: %+v", reopened)
	}
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/crew-issues/%d/fix", issue.ID), store.CrewFixInput{AssignmentID: site.before}, http.StatusUnauthorized, nil)
}

func TestAnOrdinaryReportHasNobodyToSendItBackTo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+site.token+"/crew-issues", store.CrewIssueInput{Name: "阿彩", Description: "沒電"}, http.StatusCreated, &view)
	if issue := site.issues(tc)[0]; len(issue.Fixers) != 0 {
		t.Fatalf("fixers = %+v", issue.Fixers)
	}
	tc.actOnFix(view.Crew.Issues[0].ID, "", store.CrewFixInput{AssignmentID: site.before}, http.StatusBadRequest)
}

func TestTheDayWrapUpAndTheSiteVisitShowWhoWeWaitFor(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	carpenter := site.carpenterDone(tc, true)
	issue := site.reportProblem(tc, "轉角撞凹")
	site.askForFix(tc, site.before)
	wrapUp := func() []store.WrapUpCrewFix {
		var wrapUp store.DayWrapUp
		tc.do(http.MethodGet, "/api/day-wrap-up", nil, http.StatusOK, &wrapUp)
		return wrapUp.CrewFixes
	}
	fixes := wrapUp()
	if len(fixes) != 1 || fixes[0].CaseName != "接手宅" || fixes[0].Description != "轉角撞凹" || !fixes[0].HasPhotos || fixes[0].State != store.CrewFixWaiting {
		t.Fatalf("wrap-up = %+v", fixes)
	}
	visit := func() store.SiteVisitQuestion {
		var visit store.SiteVisit
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-visit", site.caseID), nil, http.StatusOK, &visit)
		return visit.Issues[0]
	}
	if question := visit(); question.FixTrade != "木作" || question.FixState != store.CrewFixWaiting {
		t.Fatalf("site visit = %+v", question)
	}
	*tc.clock = tc.clock.AddDate(0, 0, 1)
	tc.actOnFix(issue.ID, "/sent", nil, http.StatusOK)
	if again := wrapUp(); again[0].SentOn <= fixes[0].SentOn {
		t.Errorf("asked again on LINE, still sent on %s", again[0].SentOn)
	}
	tc.reportFixed(carpenter)
	*tc.clock = tc.clock.AddDate(0, 0, 3)
	if question := visit(); question.FixState != store.CrewFixReported {
		t.Fatalf("site visit = %+v", question)
	}
	tc.actOnFix(issue.ID, "/done", nil, http.StatusOK)
	if fixes = wrapUp(); len(fixes) != 0 {
		t.Fatalf("wrap-up after settling = %+v", fixes)
	}
}

func TestAskingForAFixTellsNobodyMoreThanTheyNeed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	site.reportProblem(tc, "天花板板縫翹起來")
	site.askForFix(tc, site.before)
	painter := tc.anonymous().read("/api/share/" + site.token)
	carpenter := tc.anonymous().read("/api/share/" + tc.assignmentLink(site.before))
	client := tc.anonymous().read("/api/share/" + tc.progressToken(site.caseID))
	peer := tc.anonymous().read("/api/share/" + tc.peerLink(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", site.caseID), http.StatusOK))
	for who, check := range map[string]struct {
		body   string
		hidden []string
	}{
		"the painter":   {painter, []string{"老林木工", "0987654321", "87654"}},
		"the carpenter": {carpenter, []string{"阿彩"}},
		"the client":    {client, []string{"天花板板縫翹起來", `"crewFixes"`}},
		"a peer":        {peer, []string{`"fixers"`, `"fix":`, `"crewFixes"`, `"crewReadiness"`}},
	} {
		for _, private := range check.hidden {
			if strings.Contains(check.body, private) {
				t.Errorf("%s sees %s", who, private)
			}
		}
	}
}
