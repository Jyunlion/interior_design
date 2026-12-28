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

func (tc *testClient) markShareSent(token string) {
	tc.t.Helper()
	tc.do(http.MethodPost, "/api/share-links/"+token+"/sent", nil, http.StatusNoContent, nil)
}

func (tc *testClient) sentShareLink(pathFormat string, caseID int64) shareLinkResponse {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf(pathFormat, caseID), nil, http.StatusOK, &link)
	tc.markShareSent(link.Token)
	return link
}

func (tc *testClient) priceAndSendChangeOrder(id int64) store.ChangeOrder {
	tc.t.Helper()
	var order store.ChangeOrder
	tc.do(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", id), map[string]any{"title": "換管", "items": []map[string]any{item("水電", "換管", "式", 1000, 12000)}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", id), nil, http.StatusOK, &order)
	return order
}

func TestStoppedCrewDraftStaysOnTheHomeListUntilSent(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	stopped := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆內漏水", Waiting: true})
	going := env.report(store.CrewIssueInput{Name: "阿明", Description: "插座高度差 3 公分"})
	stoppedDraft := *env.act(stopped.ID, "change-order", nil, http.StatusOK).ChangeOrderID
	goingDraft := *env.act(going.ID, "change-order", nil, http.StatusOK).ChangeOrderID

	summary := env.summary()
	if summary.OpenCrewIssues != 0 || !slices.Equal(summary.CrewChangeDrafts, []int64{stoppedDraft}) || !slices.Equal(summary.ChangeDrafts, []int64{goingDraft}) {
		t.Fatalf("drafts: open %d stopped %v others %v", summary.OpenCrewIssues, summary.CrewChangeDrafts, summary.ChangeDrafts)
	}
	if seen := env.seenByCrew(stopped.ID); seen.Progress != crewIssuePreparing {
		t.Fatalf("the crew is told the client is deciding while nothing was sent: %+v", seen)
	}

	order := env.priceAndSendChangeOrder(stoppedDraft)
	if left := env.summary(); len(left.CrewChangeDrafts) != 0 || env.seenByCrew(stopped.ID).Progress != crewIssueClientPending {
		t.Fatalf("after sending: %v", left.CrewChangeDrafts)
	}
	env.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/withdraw", order.ID), nil, http.StatusOK, nil)
	if back := env.summary(); !slices.Equal(back.CrewChangeDrafts, []int64{stoppedDraft}) || env.seenByCrew(stopped.ID).Progress != crewIssuePreparing {
		t.Fatalf("a withdrawn change order is a draft again: %v", back.CrewChangeDrafts)
	}

	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	if finished := env.summary(); len(finished.CrewChangeDrafts) != 0 || !slices.Equal(finished.ChangeDrafts, []int64{stoppedDraft, goingDraft}) {
		t.Fatalf("a crew that finished is no longer standing still: %v and %v", finished.CrewChangeDrafts, finished.ChangeDrafts)
	}
}

func TestParkedDraftLeavesTheHomeListAndAsksForAReplyInstead(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆內漏水", Waiting: true})
	draft := *env.act(issue.ID, "change-order", nil, http.StatusOK).ChangeOrderID
	park := fmt.Sprintf("/api/change-orders/%d/park", draft)
	env.crew.do(http.MethodPost, park, nil, http.StatusUnauthorized, nil)

	var order store.ChangeOrder
	env.do(http.MethodPost, park, nil, http.StatusOK, &order)
	summary := env.summary()
	if !order.Parked || len(summary.CrewChangeDrafts) != 0 || summary.WaitingCrewIssues != 1 || env.seenByCrew(issue.ID).Progress != crewIssueWaiting {
		t.Fatalf("a parked draft must hand the stopped crew back to the designer: %+v, waiting %d", order, summary.WaitingCrewIssues)
	}
	env.act(issue.ID, "reply", store.CrewIssueReplyInput{Reply: "先用束帶固定，繼續做"}, http.StatusOK)
	if summary := env.summary(); summary.WaitingCrewIssues != 0 || len(summary.CrewChangeDrafts) != 0 || env.seenByCrew(issue.ID).Progress != crewIssueReplied {
		t.Fatalf("after replying: %+v", summary)
	}

	sent := env.priceAndSendChangeOrder(draft)
	if sent.Parked || env.seenByCrew(issue.ID).Progress != crewIssueClientPending {
		t.Fatalf("sending picks the parked draft up again: %+v", sent)
	}
	env.do(http.MethodPost, park, nil, http.StatusConflict, nil)
}

func TestDraftsFromClientRequestsAndSelectionsStayOnTheHomeList(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	client := tc.anonymous()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "自己開的草稿", "items": []map[string]any{}}, http.StatusCreated, nil)
	client.do(http.MethodPost, "/api/share/"+tc.progressToken(caseID)+"/requests", store.ClientRequestInput{Name: "林小姐", Description: "想多一個插座"}, http.StatusCreated, nil)
	var requests []store.ClientRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", caseID), nil, http.StatusOK, &requests)
	var converted store.ClientRequest
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", requests[0].ID), nil, http.StatusOK, &converted)

	tile := tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰", PriceDelta: agreedPay(5000)})
	paint := tc.addSelection(caseID, store.SelectionInput{Item: "漆", Spec: "白", PriceDelta: agreedPay(-800)})
	tc.addSelection(caseID, store.SelectionInput{Item: "燈", Spec: "嵌燈", PriceDelta: agreedPay(0)})
	if summary := tc.listedCases()[caseID]; summary.SelectionsToPrice != 0 {
		t.Fatalf("nothing is confirmed yet: %d", summary.SelectionsToPrice)
	}
	tc.confirmSelections(caseID)
	if summary := tc.listedCases()[caseID]; summary.SelectionsToPrice != 2 || !slices.Equal(summary.ChangeDrafts, []int64{*converted.ChangeOrderID}) {
		t.Fatalf("to price %d, drafts %v", summary.SelectionsToPrice, summary.ChangeDrafts)
	}

	settle := fmt.Sprintf("/api/cases/%d/selection-price-settled", caseID)
	var selections []store.Selection
	tc.do(http.MethodPut, settle, store.SelectionPriceSettledInput{SelectionIDs: []int64{paint.ID}, Settled: true}, http.StatusOK, &selections)
	if summary := tc.listedCases()[caseID]; summary.SelectionsToPrice != 1 || !slices.ContainsFunc(selections, func(s store.Selection) bool { return s.ID == paint.ID && s.PriceSettled }) {
		t.Fatalf("settled without a change order: %d %+v", summary.SelectionsToPrice, selections)
	}
	if _, body := client.fetch("/api/share/" + tc.progressToken(caseID)); strings.Contains(string(body), "priceSettled") || strings.Contains(string(body), "changeDrafts") || strings.Contains(string(body), "selectionsToPrice") {
		t.Fatalf("the client sees designer follow-ups: %s", body)
	}
	tc.do(http.MethodPut, settle, store.SelectionPriceSettledInput{SelectionIDs: []int64{paint.ID}}, http.StatusOK, nil)
	tc.do(http.MethodPut, settle, store.SelectionPriceSettledInput{SelectionIDs: []int64{999999}, Settled: true}, http.StatusConflict, nil)

	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-change-order", caseID), store.SelectionChangeOrderInput{SelectionIDs: []int64{tile.ID, paint.ID}}, http.StatusOK, &order)
	tc.do(http.MethodPut, settle, store.SelectionPriceSettledInput{SelectionIDs: []int64{tile.ID}, Settled: true}, http.StatusConflict, nil)
	if summary := tc.listedCases()[caseID]; summary.SelectionsToPrice != 0 || !slices.Equal(summary.ChangeDrafts, []int64{*converted.ChangeOrderID, order.ID}) {
		t.Fatalf("after drafting: to price %d, drafts %v", summary.SelectionsToPrice, summary.ChangeDrafts)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.ChangeDrafts, []int64{*converted.ChangeOrderID}) {
		t.Fatalf("after sending: drafts %v", summary.ChangeDrafts)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if archived := tc.archivedSummary(caseID); len(archived.ChangeDrafts) != 0 {
		t.Fatalf("an archived case asks for nothing: %v", archived.ChangeDrafts)
	}
}

func TestDislikedSelectionsAskForNewOptionsAndANewSend(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.sendsDrawingsOnLine(caseID)
	tile := tc.addSelection(caseID, store.SelectionInput{Location: "浴室", Item: "壁磚", Spec: "灰", Trade: "泥作"})
	link := tc.sentShareLink("/api/cases/%d/selections-link", caseID)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]any{"name": "林小姐", "seen": tc.seenSelections(link.Token), "replies": []store.SelectionReply{{SelectionID: tile.ID, None: true, Comment: "太暗"}}}, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; summary.SelectionsToRedo != 1 || summary.UnsentShares != 0 {
		t.Fatalf("disliked: redo %d unsent %d", summary.SelectionsToRedo, summary.UnsentShares)
	}
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-24", EndsOn: "2026-12-28"})
	if summary := tc.listedCases()[caseID]; summary.SelectionsToRedo != 0 || summary.CrewReadiness[0].Gaps[0].Kind != store.GapSelectionOptions {
		t.Fatalf("the entry check already lists it: redo %d, %+v", summary.SelectionsToRedo, summary.CrewReadiness)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	tc.addSelection(caseID, store.SelectionInput{Location: "浴室", Item: "壁磚", Spec: "米白", Trade: "泥作"})
	gap := func() store.ReadinessGap { return tc.listedCases()[caseID].CrewReadiness[0].Gaps[0] }
	if got := gap(); got.Kind != store.GapSelections || got.Sent {
		t.Fatalf("new options have not been sent yet: %+v", got)
	}
	tc.markShareSent(link.Token)
	if got := gap(); !got.Sent {
		t.Fatalf("sent again: %+v", got)
	}
}

func TestLinksCountAsSentOnlyWhenSharedOrOpened(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	plan := tc.uploadDocument(caseID, map[string]string{"title": "磁磚計畫圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
	tc.addSelection(caseID, store.SelectionInput{Item: "壁磚", Spec: "灰", Trade: "泥作"})
	drawingToken := tc.requestDrawingApproval(plan.ID, http.StatusOK)
	var selections, acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &selections)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodPost, "/api/share-links/"+drawingToken+"/sent", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/share-links/unknown/sent", nil, http.StatusNotFound, nil)

	tc.laterDays(4)
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 3 || summary.ClientTodos != 0 || summary.ClientRemindsDue != 0 {
		t.Fatalf("links that never left the app: unsent %d waiting %d reminders %d", summary.UnsentShares, summary.ClientTodos, summary.ClientRemindsDue)
	}
	for _, todo := range tc.designerTodos(caseID) {
		if !todo.Unsent || todo.Since != nil {
			t.Fatalf("designer todo should say it was not sent: %+v", todo)
		}
	}
	tc.do(http.MethodGet, "/api/share/"+drawingToken, nil, http.StatusOK, nil)
	if document := tc.caseDocument(caseID, plan.ID); document.Approval.SentAt != nil {
		t.Fatal("the designer's own preview is not a send")
	}

	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-28", EndsOn: "2026-12-29"})
	summary := tc.listedCases()[caseID]
	if summary.UnsentShares != 0 || summary.UnsentSharesBlocking != 2 || len(summary.CrewReadiness) != 1 {
		t.Fatalf("the entry check lists the drawing and selections, and nobody accepts before the crew comes: %d (blocking %d) %+v", summary.UnsentShares, summary.UnsentSharesBlocking, summary.CrewReadiness)
	}
	for _, gap := range summary.CrewReadiness[0].Gaps {
		if gap.Sent {
			t.Fatalf("nothing was sent: %+v", gap)
		}
	}

	tc.markShareSent(selections.Token)
	client.do(http.MethodGet, "/api/share/"+drawingToken, nil, http.StatusOK, nil)
	tc.markShareSent(acceptance.Token)
	summary = tc.listedCases()[caseID]
	if summary.UnsentShares != 0 || summary.ClientTodos != 2 || summary.ClientRemindsDue != 0 {
		t.Fatalf("sent today: unsent %d waiting %d reminders %d", summary.UnsentShares, summary.ClientTodos, summary.ClientRemindsDue)
	}
	if gaps := summary.CrewReadiness[0].Gaps; !gaps[0].Sent || !gaps[1].Sent {
		t.Fatalf("shared or opened links count as sent: %+v", gaps)
	}
	tc.laterDays(3)
	if summary := tc.listedCases()[caseID]; summary.ClientRemindsDue != 2 {
		t.Fatalf("three days after sending: %d", summary.ClientRemindsDue)
	}
}

func TestCrewIsToldTheClientDecision(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	decided := func(description string, decide string, body map[string]string) (int64, int64) {
		t.Helper()
		issue := env.report(store.CrewIssueInput{Name: "阿明", Description: description, Waiting: true})
		converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
		env.act(issue.ID, "line-sent", nil, http.StatusOK)
		env.act(issue.ID, "dismiss-result", nil, http.StatusConflict)
		order := env.priceAndSendChangeOrder(*converted.ChangeOrderID)
		if waiting := env.summary().CrewResultsToTell; len(waiting) != 0 {
			t.Fatalf("the client has not decided: %v", waiting)
		}
		*env.clock = env.clock.Add(time.Minute)
		env.crew.do(http.MethodPost, "/api/share/"+order.ShareToken+"/"+decide, body, http.StatusOK, nil)
		if waiting := env.summary().CrewResultsToTell; !slices.Equal(waiting, []int64{order.ID}) {
			t.Fatalf("the crew still has to be told: %v", waiting)
		}
		return issue.ID, order.ID
	}
	signature, _ := signaturePNG(t)
	approved, _ := decided("牆內漏水", "confirm", map[string]string{"name": "林小姐", "signature": signature})
	*env.clock = env.clock.Add(time.Minute)
	if told := env.act(approved, "line-sent", nil, http.StatusOK); told.ResultUntold || len(env.summary().CrewResultsToTell) != 0 {
		t.Fatalf("told on LINE: %+v", told)
	}
	rejected, _ := decided("樓板裂縫", "reject", map[string]string{"name": "林小姐", "reason": "太貴"})
	if dismissed := env.act(rejected, "dismiss-result", nil, http.StatusOK); dismissed.ResultUntold || len(env.summary().CrewResultsToTell) != 0 {
		t.Fatalf("dismissed: %+v", dismissed)
	}
}

func TestSummarySaysSinceWhenTheOldestAnswerIsMissing(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	if since := env.summary().WaitingSince; len(since) != 0 {
		t.Fatalf("nothing waits yet: %v", since)
	}
	reported := env.clock.UTC().Format(time.RFC3339)
	stopped := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆內漏水", Waiting: true})
	env.passDays(3)
	env.report(store.CrewIssueInput{Name: "阿明", Description: "樑太低", Waiting: true})
	goingSince := env.clock.UTC().Format(time.RFC3339)
	env.report(store.CrewIssueInput{Name: "阿明", Description: "插座高度差 3 公分"})
	since := env.summary().WaitingSince
	if len(since) != 2 || since["crewIssuesWaiting"] != reported || since["crewIssues"] != goingSince {
		t.Fatalf("waiting since %v, want the oldest report %s and %s", since, reported, goingSince)
	}

	env.act(stopped.ID, "change-order", nil, http.StatusOK)
	if since := env.summary().WaitingSince; since["crewChangeDrafts"] != reported || since["crewIssuesWaiting"] != goingSince {
		t.Fatalf("the crew has stood still since it reported, not since the draft: %v", since)
	}

	link := env.sentShareLink("/api/cases/%d/progress-link", env.caseID)
	if status, body := env.anonymous().shareGet("/api/share/" + link.Token); status != http.StatusOK || strings.Contains(body, "waitingSince") {
		t.Fatalf("the client's page must not say how long the crew waits: %d", status)
	}
}
