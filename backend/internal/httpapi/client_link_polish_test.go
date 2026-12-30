package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) closedLink(token string) (int, errorResponse, string) {
	tc.t.Helper()
	status, body := tc.anonymous().shareGet("/api/share/" + token)
	var closed errorResponse
	if err := json.Unmarshal([]byte(body), &closed); err != nil {
		tc.t.Fatalf("closed link body %q: %v", body, err)
	}
	return status, closed, body
}

func (tc *testClient) saveContactStudio() {
	tc.t.Helper()
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "林設計", "phone": "0225550000", "lineId": "linstudio", "bankName": "台灣銀行", "bankAccount": "BANKCANARY", "accountName": "林", "color": "#27415e", "messageStyle": seededMessageStyle}, http.StatusOK, nil)
}

func TestIntakePhotoLogsStayOutOfClientProgress(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	client := tc.anonymous()
	uploads := "/api/share/" + intake.Token + "/intake-photos"
	var photo, reference map[string]int64
	client.uploadPhotoTo(uploads, http.StatusCreated, &photo)
	client.uploadPhotoTo(uploads, http.StatusCreated, &reference)
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswersWithReference(photo["id"], reference["id"]), http.StatusOK, nil)
	var created store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), store.CaseInput{Name: "王宅"}, http.StatusCreated, &created)

	logsPath := fmt.Sprintf("/api/cases/%d/site-logs", created.ID)
	var logs []store.SiteLog
	tc.do(http.MethodGet, logsPath, nil, http.StatusOK, &logs)
	if len(logs) != 2 || !logs[0].FromIntake || !logs[1].FromIntake {
		t.Fatalf("designer logs = %+v", logs)
	}
	edited := store.SiteLogInput{LogDate: logs[0].LogDate, Summary: "改過的說明", PhotoIDs: logs[0].PhotoIDs}
	tc.do(http.MethodPut, fmt.Sprintf("/api/site-logs/%d", logs[0].ID), edited, http.StatusOK, nil)
	work := tc.uploadPhoto(created.ID)
	tc.do(http.MethodPost, logsPath, store.SiteLogInput{LogDate: "2026-12-10", Summary: "拆除完成", PhotoIDs: []int64{work.ID}}, http.StatusCreated, nil)

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", created.ID), nil, http.StatusOK, &link)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if len(view.Progress.SiteLogs) != 1 || view.Progress.SiteLogs[0].Summary != "拆除完成" {
		t.Fatalf("client progress logs = %+v", view.Progress.SiteLogs)
	}
	client.fetchStatus(fmt.Sprintf("/api/share/%s/photos/%d", link.Token, work.ID), http.StatusOK)
	for _, log := range logs {
		client.fetchStatus(fmt.Sprintf("/api/share/%s/photos/%d", link.Token, log.PhotoIDs[0]), http.StatusNotFound)
		tc.fetchStatus(fmt.Sprintf("/api/photos/%d", log.PhotoIDs[0]), http.StatusOK)
	}
}

func TestWithdrawnQuoteLinkSaysANewerOneWasSentWithoutItsToken(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.saveContactStudio()
	caseID, first := tc.sentQuote("陳宅秘密案名")
	if first.ResentAt != nil {
		t.Fatalf("first send is not an update: %+v", first.ResentAt)
	}
	var draft store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", first.ID), nil, http.StatusOK, &draft)
	status, closed, _ := tc.closedLink(first.ShareToken)
	if status != http.StatusNotFound || !strings.Contains(closed.Message, "更新後會再傳") || closed.Studio == nil || closed.Studio.Name != "林設計" || closed.Studio.LineID != "linstudio" {
		t.Fatalf("withdrawn link = %d %+v", status, closed)
	}

	*tc.clock = tc.clock.Add(24 * time.Hour)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", first.ID), map[string]any{"items": []map[string]any{item("木作", "系統櫃", "式", 1000, 61234)}}, http.StatusOK, &draft)
	if draft.ResentAt != nil {
		t.Fatalf("draft is not resent yet: %v", draft.ResentAt)
	}
	var resent store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", first.ID), nil, http.StatusOK, &resent)
	if resent.Version != first.Version || resent.ResentAt == nil || !resent.ResentAt.Equal(*tc.clock) {
		t.Fatalf("resent = v%d %v", resent.Version, resent.ResentAt)
	}
	_, closed, body := tc.closedLink(first.ShareToken)
	if !strings.Contains(closed.Message, "已更新並重新傳送") || closed.Studio == nil {
		t.Fatalf("replaced link = %+v", closed)
	}
	for _, secret := range []string{resent.ShareToken, "陳宅秘密案名", "61234", "BANKCANARY"} {
		if strings.Contains(body, secret) {
			t.Fatalf("closed link reveals %q: %s", secret, body)
		}
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+resent.ShareToken, nil, http.StatusOK, &view)
	if view.Quote.ResentAt == nil {
		t.Fatal("client link is not marked as updated")
	}
	var listed []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &listed)
	if len(listed) != 1 || listed[0].ResentAt == nil {
		t.Fatalf("listed quotes = %+v", listed)
	}
}

func TestQuoteIsMarkedUpdatedOnlyWhenTheClientSeesAChange(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, first := tc.sentQuote("陳宅")
	line := item("木作", "系統櫃", "式", 1000, 60000)
	path := fmt.Sprintf("/api/quotes/%d", first.ID)
	resend := func(edit map[string]any) store.Quote {
		*tc.clock = tc.clock.Add(24 * time.Hour)
		tc.login()
		tc.do(http.MethodPost, path+"/withdraw", nil, http.StatusOK, nil)
		if edit != nil {
			tc.do(http.MethodPut, path, edit, http.StatusOK, nil)
		}
		var quote store.Quote
		tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
		return quote
	}
	if same := resend(nil); same.ResentAt != nil {
		t.Fatalf("unchanged quote is marked as updated: %v", same.ResentAt)
	}
	if _, closed, _ := tc.closedLink(first.ShareToken); !strings.Contains(closed.Message, "已重新傳送") || strings.Contains(closed.Message, "已更新") {
		t.Fatalf("old link of an unchanged quote = %q", closed.Message)
	}
	changed := resend(map[string]any{"items": []map[string]any{line}})
	if changed.ResentAt == nil || !changed.ResentAt.Equal(*tc.clock) {
		t.Fatalf("changed quote = %v", changed.ResentAt)
	}
	line["unitCost"] = 40000
	if costed := resend(map[string]any{"items": []map[string]any{line}}); costed.ResentAt == nil || !costed.ResentAt.Equal(*changed.ResentAt) {
		t.Fatalf("a cost only the designer sees moved the mark: %v", costed.ResentAt)
	}
	if terms := resend(map[string]any{"items": []map[string]any{line}, "terms": "新條款"}); terms.ResentAt == nil || !terms.ResentAt.Equal(*tc.clock) {
		t.Fatalf("new terms = %v", terms.ResentAt)
	}
}

func TestOnlyKnownClosedLinksShowTheStudio(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.saveContactStudio()
	if _, closed, _ := tc.closedLink("not-a-token"); closed.Studio != nil || closed.Message != unknownLinkMessage {
		t.Fatalf("unknown link = %+v", closed)
	}
	intake := tc.newIntake("王小姐", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", intake.ID), nil, http.StatusOK, nil)
	if _, closed, _ := tc.closedLink(intake.Token); closed.Studio == nil || closed.Studio.Phone != "0225550000" {
		t.Fatalf("disabled intake = %+v", closed)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", tc.newCase("林宅")), nil, http.StatusOK, &link)
	tc.do(http.MethodDelete, "/api/share-links/"+link.Token, nil, http.StatusNoContent, nil)
	if _, closed, _ := tc.closedLink(link.Token); closed.Studio == nil || closed.Message != unknownLinkMessage {
		t.Fatalf("revoked progress = %+v", closed)
	}
}

func TestIntakeAreaRangeIsNeverStoredAsAnExactArea(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	answers := intakeAnswers()
	answers.AreaPing, answers.AreaText = 0, " 20-30 坪 "
	answers.Budget, answers.BudgetText = 0, "300 萬以上"
	answers.Lifestyle.Rooms = []string{"master", "closet"}
	submit := "/api/share/" + intake.Token + "/intake"
	var view clientIntakeView
	tc.anonymous().do(http.MethodPut, submit, answers, http.StatusOK, &view)
	if view.Intake.AreaPing != 0 || view.Intake.AreaText != "20-30 坪" || !slices.Equal(view.Intake.Lifestyle.Rooms, []string{"master", "closet"}) {
		t.Fatalf("intake = %+v", view.Intake)
	}
	answers.AreaText = strings.Repeat("坪", 41)
	tc.anonymous().do(http.MethodPut, submit, answers, http.StatusBadRequest, nil)
	answers.AreaText, answers.Lifestyle.Rooms = "", []string{"garage"}
	tc.anonymous().do(http.MethodPut, submit, answers, http.StatusBadRequest, nil)

	var created store.CaseWithSummary
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{"name": "王宅"}, http.StatusCreated, &created)
	var meeting store.FirstMeeting
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/first-meeting", created.ID), nil, http.StatusOK, &meeting)
	if created.AreaPing != 0 || meeting.Intake == nil || meeting.Intake.AreaText != "20-30 坪" || !slices.Equal(meeting.Intake.Lifestyle.Rooms, []string{"master", "closet"}) {
		t.Fatalf("first meeting intake = %+v, case area %v", meeting.Intake, created.AreaPing)
	}
	var list store.NeedList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/needs", created.ID), nil, http.StatusOK, &list)
	if !slices.Equal(list.Intake.Lifestyle.Rooms, []string{"master", "closet"}) {
		t.Fatalf("needs intake = %+v", list.Intake)
	}
	titles := []string{}
	for _, line := range tc.agenda(created.ID).Lines {
		titles = append(titles, line.Title)
	}
	if joined := strings.Join(titles, "|"); !strings.Contains(joined, "預算（問卷寫「300 萬以上」）") || !strings.Contains(joined, "想要的空間：主臥、更衣室、三房兩廳") {
		t.Fatalf("agenda = %s", joined)
	}
}

func TestIntakeBudgetRangeStaysVisibleBesideTheComparison(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	answers := intakeAnswers()
	answers.BudgetText = " 120-150 萬 "
	submit := "/api/share/" + intake.Token + "/intake"
	var view clientIntakeView
	tc.anonymous().do(http.MethodPut, submit, answers, http.StatusOK, &view)
	if view.Intake.Budget != 1_500_000 || view.Intake.BudgetText != "120-150 萬" {
		t.Fatalf("intake budget = %d %q", view.Intake.Budget, view.Intake.BudgetText)
	}
	answers.BudgetText = strings.Repeat("萬", 41)
	tc.anonymous().do(http.MethodPut, submit, answers, http.StatusBadRequest, nil)

	var created store.CaseWithSummary
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{"name": "王宅", "budget": 1_500_000}, http.StatusCreated, &created)
	tc.draftQuoteVersion(created.ID, item("木作", "櫃體", "式", 1000, 900000))
	path := fmt.Sprintf("/api/cases/%d", created.ID)
	var detail caseBudgetDetail
	tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
	if detail.Budget != 1_500_000 || detail.BudgetQuote == nil || detail.BudgetQuote.BudgetText != "120-150 萬" {
		t.Fatalf("case budget = %d %+v", detail.Budget, detail.BudgetQuote)
	}
	tc.do(http.MethodPut, path, map[string]any{"name": "王宅", "budget": 1_800_000}, http.StatusOK, nil)
	detail = caseBudgetDetail{}
	tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
	if detail.BudgetQuote == nil || detail.BudgetQuote.BudgetText != "" {
		t.Fatalf("designer's own budget still shows the old range: %+v", detail.BudgetQuote)
	}
}
