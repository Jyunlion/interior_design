package httpapi

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewIssueEnv struct {
	*testClient
	crew   *testClient
	caseID int64
	token  string
}

func newCrewIssueEnv(t *testing.T) crewIssueEnv {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	return crewIssueEnv{testClient: tc, crew: tc.anonymous(), caseID: caseID, token: tc.assignmentLink(assignment)}
}

func (env crewIssueEnv) report(input store.CrewIssueInput) shareCrewIssue {
	env.t.Helper()
	var view shareView
	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/crew-issues", input, http.StatusCreated, &view)
	newest := view.Crew.Issues[0]
	for _, issue := range view.Crew.Issues {
		if issue.ID > newest.ID {
			newest = issue
		}
	}
	return newest
}

func (env crewIssueEnv) act(id int64, action string, body any, wantStatus int) store.CrewIssue {
	env.t.Helper()
	var issue store.CrewIssue
	path := fmt.Sprintf("/api/crew-issues/%d/%s", id, action)
	if wantStatus != http.StatusOK {
		env.do(http.MethodPost, path, body, wantStatus, nil)
		return issue
	}
	env.do(http.MethodPost, path, body, wantStatus, &issue)
	return issue
}

func (env crewIssueEnv) issue(id int64) store.CrewIssue {
	env.t.Helper()
	var issues []store.CrewIssue
	env.do(http.MethodGet, "/api/cases/1/crew-issues", nil, http.StatusOK, &issues)
	for _, issue := range issues {
		if issue.ID == id {
			return issue
		}
	}
	env.t.Fatalf("crew issue %d is not listed", id)
	return store.CrewIssue{}
}

func (env crewIssueEnv) summary() store.CaseSummary {
	env.t.Helper()
	var c store.CaseWithSummary
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", env.caseID), nil, http.StatusOK, &c)
	return c.Summary
}

func (env crewIssueEnv) seenByCrew(id int64) *shareCrewIssue {
	env.t.Helper()
	var view shareView
	env.crew.do(http.MethodGet, "/api/share/"+env.token, nil, http.StatusOK, &view)
	for _, issue := range view.Crew.Issues {
		if issue.ID == id {
			return &issue
		}
	}
	return nil
}

func (env crewIssueEnv) activity() []store.Activity {
	env.t.Helper()
	var all, issues []store.Activity
	env.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &all)
	for _, entry := range all {
		if entry.Kind == store.ActivityCrewIssue {
			issues = append(issues, entry)
		}
	}
	return issues
}

func TestCrewIssueReportValidatesInputAndPhotoOwnership(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	other := env.crewLink(env.caseID, "木作")
	path := "/api/share/" + env.token + "/crew-issues"
	own := uploadedPhotoID(env.crew, "/api/share/"+env.token+"/crew-issue-photos")
	foreign := uploadedPhotoID(env.crew, "/api/share/"+other+"/crew-issue-photos")
	material := uploadedPhotoID(env.crew, "/api/share/"+env.token+"/crew-request-photos")
	designer := env.uploadPhoto(env.caseID).ID
	for name, body := range map[string]map[string]any{
		"no description":     {"name": "阿明", "description": " "},
		"no name":            {"name": " ", "description": "牆內漏水"},
		"long description":   {"name": "阿明", "description": strings.Repeat("漏", 501)},
		"unknown field":      {"name": "阿明", "description": "牆內漏水", "cost": 100},
		"another crew photo": {"name": "阿明", "description": "牆內漏水", "photoIds": []int64{own, foreign}},
		"material photo":     {"name": "阿明", "description": "牆內漏水", "photoIds": []int64{material}},
		"designer photo":     {"name": "阿明", "description": "牆內漏水", "photoIds": []int64{designer}},
		"too many photos":    {"name": "阿明", "description": "牆內漏水", "photoIds": []int64{1, 2, 3, 4, 5, 6}},
	} {
		t.Log(name)
		env.crew.do(http.MethodPost, path, body, http.StatusBadRequest, nil)
	}
	if open := env.summary().OpenCrewIssues; open != 0 {
		t.Fatalf("rejected reports were saved: %d", open)
	}

	reported := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆內漏水", PhotoIDs: []int64{own}})
	if !slices.Equal(reported.PhotoIDs, []int64{own}) || reported.Progress != crewIssueWaiting || reported.Waiting {
		t.Fatalf("reported: %+v", reported)
	}
	env.crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "description": "重複用照片", "photoIds": []int64{own}}, http.StatusBadRequest, nil)
	env.crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", env.token, own), nil, http.StatusOK, nil)
	env.crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", other, own), nil, http.StatusNotFound, nil)

	var otherView shareView
	env.crew.do(http.MethodGet, "/api/share/"+other, nil, http.StatusOK, &otherView)
	if len(otherView.Crew.Issues) != 0 {
		t.Fatalf("another crew sees the report: %+v", otherView.Crew.Issues)
	}
	env.crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/crew-issues/%d/withdraw", other, reported.ID), nil, http.StatusNotFound, nil)
	env.crew.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-issues", env.caseID), nil, http.StatusUnauthorized, nil)
	for _, action := range []string{"reply", "todo", "change-order", "dismiss", "line-sent", "dismiss-result"} {
		env.crew.do(http.MethodPost, fmt.Sprintf("/api/crew-issues/%d/%s", reported.ID, action), map[string]string{"reply": "好"}, http.StatusUnauthorized, nil)
		env.act(999999, action, map[string]string{"reply": "好"}, http.StatusNotFound)
	}
}

func TestCrewIssuePhotoUploadsAreLimited(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	for range 10 {
		uploadedPhotoID(env.crew, "/api/share/"+env.token+"/crew-issue-photos")
	}
	env.crew.uploadPhotoTo("/api/share/"+env.token+"/crew-issue-photos", http.StatusConflict, nil)
}

func TestWaitingCrewIssueStaysUnhandledUntilReplied(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	waiting := env.report(store.CrewIssueInput{Name: "小陳", Description: "水管位置跟圖不同", Waiting: true})
	*env.clock = env.clock.Add(time.Minute)
	env.report(store.CrewIssueInput{Name: "阿明", Description: "插座高度差 3 公分"})
	if summary := env.summary(); summary.OpenCrewIssues != 2 || summary.WaitingCrewIssues != 1 {
		t.Fatalf("summary: open %d waiting %d", summary.OpenCrewIssues, summary.WaitingCrewIssues)
	}
	var listed []store.CrewIssue
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-issues", env.caseID), nil, http.StatusOK, &listed)
	if len(listed) != 2 || listed[0].ID != waiting.ID || listed[0].Trade != "水電" || listed[0].CrewName != "阿明" || listed[0].Reporter != "小陳" {
		t.Fatalf("the waiting report should come first: %+v", listed)
	}
	if entries := env.activity(); len(entries) != 2 || entries[1].Title != "水電現場問題" || entries[1].By != "小陳" || entries[1].Detail != "停下來等你回覆：水管位置跟圖不同" {
		t.Fatalf("activity: %+v", entries)
	}

	env.act(waiting.ID, "reply", map[string]string{"reply": " "}, http.StatusBadRequest)
	env.act(waiting.ID, "reply", map[string]string{"reply": strings.Repeat("長", 301)}, http.StatusBadRequest)
	replied := env.act(waiting.ID, "reply", map[string]string{"reply": "往左移 10 公分"}, http.StatusOK)
	if replied.Status != store.CrewIssueHandled || replied.Reply != "往左移 10 公分" || replied.HandledAt == nil || replied.LineSentAt != nil {
		t.Fatalf("replied: %+v", replied)
	}
	if sent := env.act(waiting.ID, "line-sent", nil, http.StatusOK); sent.LineSentAt == nil {
		t.Fatalf("LINE send not recorded: %+v", sent)
	}
	if again := env.act(waiting.ID, "reply", map[string]string{"reply": "往左移 10 公分"}, http.StatusOK); again.LineSentAt == nil {
		t.Fatalf("the same reply sent twice should not reset the LINE mark: %+v", again)
	}
	if changed := env.act(waiting.ID, "reply", map[string]string{"reply": "改成往右移"}, http.StatusOK); changed.LineSentAt != nil {
		t.Fatalf("a changed reply has not been sent yet: %+v", changed)
	}
	if summary := env.summary(); summary.OpenCrewIssues != 1 || summary.WaitingCrewIssues != 0 {
		t.Fatalf("after reply: open %d waiting %d", summary.OpenCrewIssues, summary.WaitingCrewIssues)
	}
	if len(env.activity()) != 1 {
		t.Fatalf("a replied report should leave the recent replies: %+v", env.activity())
	}
	if seen := env.seenByCrew(waiting.ID); seen == nil || seen.Progress != crewIssueReplied || seen.Reply != "改成往右移" {
		t.Fatalf("crew sees: %+v", seen)
	}
}

func TestCrewIssueWithdrawAndDismiss(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	mistaken := env.report(store.CrewIssueInput{Name: "阿明", Description: "看錯圖"})
	withdraw := func(id int64, wantStatus int) {
		env.t.Helper()
		env.crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/crew-issues/%d/withdraw", env.token, id), nil, wantStatus, nil)
	}
	withdraw(mistaken.ID, http.StatusOK)
	withdraw(mistaken.ID, http.StatusConflict)
	if env.seenByCrew(mistaken.ID) != nil || env.summary().OpenCrewIssues != 0 {
		t.Fatal("a withdrawn report should disappear for the crew and stop counting")
	}
	for _, action := range []string{"reply", "todo", "change-order", "dismiss"} {
		env.act(mistaken.ID, action, map[string]string{"reply": "好"}, http.StatusConflict)
	}

	small := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆面有小裂縫"})
	env.act(small.ID, "dismiss", nil, http.StatusOK)
	if again := env.act(small.ID, "dismiss", nil, http.StatusOK); again.Status != store.CrewIssueDismissed {
		t.Fatalf("dismissed: %+v", again)
	}
	withdraw(small.ID, http.StatusConflict)
	if seen := env.seenByCrew(small.ID); seen == nil || seen.Progress != crewIssueDismissed || env.summary().OpenCrewIssues != 0 {
		t.Fatalf("dismissed as seen by crew: %+v", seen)
	}
	if reconsidered := env.act(small.ID, "reply", map[string]string{"reply": "先補土"}, http.StatusOK); reconsidered.Status != store.CrewIssueHandled {
		t.Fatalf("a dismissed report can still be answered: %+v", reconsidered)
	}
	env.act(small.ID, "dismiss", nil, http.StatusConflict)
}

func TestCrewIssueConversionsCreateOneRecordOnDoubleTap(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "浴室牆內\n有漏水"})
	env.useProductionPool()
	for _, action := range []string{"todo", "change-order"} {
		var taps sync.WaitGroup
		for range 4 {
			taps.Go(func() {
				response, err := env.client.Post(fmt.Sprintf("%s/api/crew-issues/%d/%s", env.server.URL, issue.ID, action), "application/json", nil)
				if err != nil {
					t.Error(err)
					return
				}
				defer func() { _ = response.Body.Close() }()
				if response.StatusCode != http.StatusOK {
					t.Errorf("%s: status %d", action, response.StatusCode)
				}
			})
		}
		taps.Wait()
	}
	var todos []store.Todo
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/todos", env.caseID), nil, http.StatusOK, &todos)
	today := env.clock.In(domain.Taipei).Format(time.DateOnly)
	if len(todos) != 1 || todos[0].Title != "現場問題（水電 阿明）：浴室牆內 有漏水" || todos[0].DueOn != today || todos[0].ForClient {
		t.Fatalf("todos: %+v", todos)
	}
	var orders []store.ChangeOrder
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-orders", env.caseID), nil, http.StatusOK, &orders)
	if len(orders) != 1 {
		t.Fatalf("change orders: %+v", orders)
	}
	linked := env.act(issue.ID, "todo", nil, http.StatusOK)
	if linked.TodoID == nil || *linked.TodoID != todos[0].ID || linked.ChangeOrderID == nil || *linked.ChangeOrderID != orders[0].ID || linked.ChangeOrderNumber != 1 {
		t.Fatalf("links: %+v", linked)
	}
	env.do(http.MethodDelete, fmt.Sprintf("/api/todos/%d", todos[0].ID), nil, http.StatusNoContent, nil)
	var listed []store.CrewIssue
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-issues", env.caseID), nil, http.StatusOK, &listed)
	if listed[0].TodoID != nil || listed[0].Status != store.CrewIssueHandled {
		t.Fatalf("after deleting the todo: %+v", listed[0])
	}
}

func TestLongCrewIssueStillConverts(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: strings.Repeat("漏", 500)})
	env.act(issue.ID, "todo", nil, http.StatusOK)
	env.act(issue.ID, "change-order", nil, http.StatusOK)
}

func TestCrewIssueReachesTheClientOnlyThroughTheSentChangeOrder(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	var progress shareLinkResponse
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", env.caseID), nil, http.StatusOK, &progress)
	photo := uploadedPhotoID(env.crew, "/api/share/"+env.token+"/crew-issue-photos")
	issue := env.report(store.CrewIssueInput{Name: "阿明師傅", Description: "浴室牆內漏水要換管", Waiting: true, PhotoIDs: []int64{photo}})
	photoPath := fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, photo)
	clientSees := func() string {
		env.t.Helper()
		_, body := env.crew.fetch("/api/share/" + progress.Token)
		return string(body)
	}
	hidden := func(stage string) {
		env.t.Helper()
		if body := clientSees(); strings.Contains(body, "漏水") || strings.Contains(body, "CrewIssues") {
			t.Fatalf("%s: client sees the report: %s", stage, body)
		}
		env.crew.do(http.MethodGet, photoPath, nil, http.StatusNotFound, nil)
	}
	hidden("reported")
	env.crew.do(http.MethodPost, "/api/share/"+progress.Token+"/crew-issues", map[string]any{"name": "王太太", "description": "試試"}, http.StatusBadRequest, nil)

	converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
	var order store.ChangeOrder
	env.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID), nil, http.StatusOK, &order)
	if order.Status != store.ChangeOrderDraft || order.Title != "浴室牆內漏水要換管" || !strings.Contains(order.Reason, "水電") || !strings.HasSuffix(order.Reason, "\n浴室牆內漏水要換管") ||
		strings.Contains(order.Reason, "阿明") || !slices.Equal(order.PhotoIDs, []int64{photo}) {
		t.Fatalf("draft: %+v", order)
	}
	if !slices.Equal(converted.PhotoIDs, []int64{photo}) {
		t.Fatalf("the report lost its photos: %+v", converted)
	}
	hidden("draft")
	if seen := env.seenByCrew(issue.ID); seen.Progress != crewIssuePreparing {
		t.Fatalf("draft as seen by crew: %+v", seen)
	}

	env.do(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", order.ID), map[string]any{"title": "浴室換管", "reason": "牆內舊管漏水", "photoIds": []int64{photo},
		"items": []map[string]any{item("水電", "更換冷熱水管", "式", 1000, 12000)}}, http.StatusOK, nil)
	env.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	if !strings.Contains(clientSees(), "牆內舊管漏水") {
		t.Fatal("client should see the sent change order")
	}
	if seen := env.seenByCrew(issue.ID); seen.Progress != crewIssueClientPending {
		t.Fatalf("sent as seen by crew: %+v", seen)
	}
	env.crew.do(http.MethodGet, photoPath, nil, http.StatusOK, nil)
	env.crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", order.ShareToken, photo), nil, http.StatusOK, nil)

	signature, _ := signaturePNG(t)
	env.crew.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "林小姐", "signature": signature}, http.StatusOK, nil)
	if seen := env.seenByCrew(issue.ID); seen.Progress != crewIssueClientApproved {
		t.Fatalf("approved as seen by crew: %+v", seen)
	}
	if _, body := env.crew.fetch("/api/share/" + env.token); strings.Contains(string(body), "12000") || strings.Contains(string(body), "lineSentAt") || strings.Contains(string(body), "changeOrderId") {
		t.Fatalf("crew link shows designer-only data: %s", body)
	}
}

func TestApprovedExtraWorkSaysWhetherTheCrewPayIsAgreed(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "要多拉一條專迴"})
	setPay := func(body map[string]any) {
		env.t.Helper()
		env.do(http.MethodPut, "/api/schedule/1/agreed-pay", body, http.StatusOK, nil)
	}
	agree := func(amount int64) {
		env.t.Helper()
		*env.clock = env.clock.Add(time.Minute)
		env.crew.do(http.MethodPost, "/api/share/"+env.token+"/pay-ack", store.CrewPayAckInput{Name: "阿明", Amount: amount}, http.StatusOK, nil)
	}
	expect := func(stage string, want store.CrewIssuePay) {
		env.t.Helper()
		if got := env.seenByCrew(issue.ID).ExtraPay; got != want {
			t.Fatalf("%s: extra pay = %q, want %q", stage, got, want)
		}
	}
	expectOffer := func(stage string, want *store.CrewIssuePayOffer) {
		env.t.Helper()
		if got := env.issue(issue.ID).PayOffer; !reflect.DeepEqual(got, want) {
			t.Fatalf("%s: pay offer = %+v, want %+v", stage, got, want)
		}
	}
	setPay(map[string]any{"agreedPay": 20000})
	agree(20000)
	converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
	extra := item("水電", "專用迴路", "式", 1500, 98765)
	extra["unitCost"] = 4001
	other := item("油漆", "補漆", "式", 1000, 5000)
	other["unitCost"] = 3000
	path := fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID)
	env.do(http.MethodPut, path, map[string]any{"title": "專迴", "reason": "負載不足", "photoIds": []int64{}, "items": []map[string]any{extra, other}}, http.StatusOK, nil)
	var order store.ChangeOrder
	env.do(http.MethodPost, path+"/send", nil, http.StatusOK, &order)
	expectOffer("waiting for the client", nil)
	expect("waiting for the client", "")
	*env.clock = env.clock.Add(time.Minute)
	signature, _ := signaturePNG(t)
	env.crew.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "林小姐", "signature": signature}, http.StatusOK, nil)
	expect("pay agreed before the extra work was approved", store.CrewIssuePayOpen)
	expectOffer("the extra work costs 6,002 for this trade", &store.CrewIssuePayOffer{AgreedPay: 20000, Added: 6002})
	*env.clock = env.clock.Add(time.Minute)
	setPay(map[string]any{"agreedPay": 20000})
	expectOffer("saving the same pay settles nothing", &store.CrewIssuePayOffer{AgreedPay: 20000, Added: 6002})
	setPay(map[string]any{"agreedPay": 26000})
	expectOffer("pay already changed", nil)
	expect("new pay waits for the crew's own confirmation", "")
	agree(26000)
	expect("new pay accepted", store.CrewIssuePayAgreed)
	setPay(map[string]any{"agreedPay": nil})
	expect("pay cleared", store.CrewIssuePayOpen)
	setPay(map[string]any{"dayRate": 2800})
	expect("paid by the day", store.CrewIssuePayByDay)
	if _, body := env.crew.fetch("/api/share/" + env.token); strings.Contains(string(body), "98765") || strings.Contains(string(body), "payOffer") || strings.Contains(string(body), "ecidedAt") {
		t.Fatalf("crew link shows the client price: %s", body)
	}
}

func TestCrewIssuePhotosStayOutOfTheClientAlbum(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	photo := uploadedPhotoID(env.crew, "/api/share/"+env.token+"/crew-issue-photos")
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "漏水", PhotoIDs: []int64{photo}})
	env.act(issue.ID, "change-order", nil, http.StatusOK)
	after := env.uploadPhoto(env.caseID)
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", env.caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "完成", PhotoIDs: []int64{after.ID}}, http.StatusCreated, nil)
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", env.caseID), store.BeforeAfterPairInput{Space: "浴室", BeforePhotoID: photo, AfterPhotoID: after.ID}, http.StatusBadRequest, nil)
}

func TestCrewIssuesAreExportedAndDeletedWithTheCase(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	photo := uploadedPhotoID(env.crew, "/api/share/"+env.token+"/crew-issue-photos")
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "樓板有裂縫", PhotoIDs: []int64{photo}})
	env.act(issue.ID, "change-order", nil, http.StatusOK)
	env.act(issue.ID, "todo", nil, http.StatusOK)
	if exported := env.rawGet(fmt.Sprintf("/api/cases/%d/export", env.caseID)); !strings.Contains(exported, "crewIssues") || !strings.Contains(exported, "樓板有裂縫") {
		t.Fatal("case export lacks the report")
	}
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", env.caseID), nil, http.StatusOK, nil)
	if len(env.activity()) != 0 {
		t.Fatal("archived cases should leave the recent replies")
	}
	env.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", env.caseID), nil, http.StatusNoContent, nil)
}

func TestSearchFindsCrewIssues(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "浴室牆內漏水"})
	env.act(issue.ID, "reply", map[string]string{"reply": "先關總開關"}, http.StatusOK)
	for _, query := range []string{"浴室牆內漏水", "總開關"} {
		results := env.search(query)
		if got := searchSummary(results); got != "crew_issue:林宅:水電 阿明" {
			t.Fatalf("search %q = %s", query, got)
		}
		if hit := results.Groups[0].Hits[0]; hit.ID != issue.ID || hit.CaseID != env.caseID || hit.Status != string(store.CrewIssueHandled) {
			t.Fatalf("hit = %+v", hit)
		}
	}
}

func TestTheCrewPriceStaysOutOfTheChangeOrderDraft(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	for described, want := range map[string]string{"排水管爛掉，追加 6000 元，可以做嗎？": "排水管爛掉", "追加 6000 元": "水電現場問題"} {
		issue := env.report(store.CrewIssueInput{Name: "阿明", Description: described})
		converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
		var order store.ChangeOrder
		env.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID), nil, http.StatusOK, &order)
		if order.Title != want || strings.Contains(order.Reason, "6000") || strings.Contains(order.Reason, "可以做嗎") {
			t.Errorf("draft = %q / %q, want title %q without the amount", order.Title, order.Reason, want)
		}
	}
}

func TestTheAmountACrewNamedIsOfferedAsTheCostOnlyToTheDesigner(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	draftOf := func(description string) (string, designerChangeOrder) {
		env.t.Helper()
		converted := env.act(env.report(store.CrewIssueInput{Name: "阿明", Description: description}).ID, "change-order", nil, http.StatusOK)
		path := fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID)
		var order designerChangeOrder
		env.do(http.MethodGet, path, nil, http.StatusOK, &order)
		return path, order
	}
	if _, order := draftOf("牆內漏水"); order.CrewAsked != nil {
		t.Fatalf("a cost was made up: %+v", order.CrewAsked)
	}
	path, order := draftOf("水管爛掉，要兩工，一工3517")
	if want := (store.CrewCost{Trade: "水電", Amount: 3517, Unit: "工", QuantityMilli: 2000}); order.CrewAsked == nil || *order.CrewAsked != want {
		t.Fatalf("asked = %+v, want %+v", order.CrewAsked, want)
	}
	if len(order.Items) != 0 || order.Total != 0 {
		t.Fatalf("the draft was priced by itself: %+v", order.Items)
	}

	line := item("水電", "換水管", "工", 2000, 5000)
	line["unitCost"] = 3517
	env.do(http.MethodPut, path, map[string]any{"title": order.Title, "reason": order.Reason, "items": []map[string]any{line}}, http.StatusOK, nil)
	var saved designerChangeOrder
	env.do(http.MethodGet, path, nil, http.StatusOK, &saved)
	if saved.CrewAsked != nil || saved.Items[0].UnitCost != 3517 {
		t.Fatalf("saved = %+v", saved)
	}
	var sent store.ChangeOrder
	env.do(http.MethodPost, path+"/send", nil, http.StatusOK, &sent)
	var seen json.RawMessage
	env.crew.do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusOK, &seen)
	if body := string(seen); strings.Contains(body, "3517") || strings.Contains(body, "crewAsked") || !strings.Contains(body, "換水管") {
		t.Errorf("the client is sent the crew's cost: %s", body)
	}
}

func TestTheChangeOrderACrewStoppedForSaysSoToTheClient(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	var progress shareLinkResponse
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", env.caseID), nil, http.StatusOK, &progress)
	send := func(description string, waiting bool) {
		env.t.Helper()
		issue := env.report(store.CrewIssueInput{Name: "小陳", Description: description, Waiting: waiting})
		converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
		path := fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID)
		env.do(http.MethodPut, path, map[string]any{"title": description, "items": []map[string]any{item("水電", "更換水管", "式", 1000, 12000)}}, http.StatusOK, nil)
		env.do(http.MethodPost, path+"/send", nil, http.StatusOK, nil)
	}
	stops := func() map[string]bool {
		env.t.Helper()
		found := map[string]bool{}
		for _, todo := range env.progressTodos(progress.Token) {
			found[todo.Title] = todo.StopsWork
		}
		return found
	}
	send("牆內漏水", true)
	send("插座想加高", false)
	want := map[string]bool{"#1 牆內漏水": true, "#2 插座想加高": false}
	if got := stops(); !maps.Equal(got, want) {
		t.Fatalf("todos = %v", got)
	}
	var listed []designerClientTodo
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", env.caseID), nil, http.StatusOK, &listed)
	if len(listed) != 2 || listed[0].StopsWork == listed[1].StopsWork {
		t.Fatalf("designer sees %+v", listed)
	}
	if _, body := env.crew.fetch("/api/share/" + progress.Token); strings.Contains(string(body), "阿明") || strings.Contains(string(body), "小陳") {
		t.Fatalf("the client sees who stopped: %s", body)
	}

	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/done", map[string]string{"name": "阿明"}, http.StatusOK, nil)
	want["#1 牆內漏水"] = false
	if got := stops(); !maps.Equal(got, want) {
		t.Fatalf("after the crew finished = %v", got)
	}
}
