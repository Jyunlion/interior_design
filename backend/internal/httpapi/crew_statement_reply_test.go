package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func statementReply(status store.CrewStatementReplyStatus, note, name string) store.CrewStatementReplyInput {
	return store.CrewStatementReplyInput{Status: status, Note: note, Name: name}
}

func TestCrewStatementOpensAreCountedOncePerVisitAndResetOnNewLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &ming)
	contactPath := fmt.Sprintf("/api/crew-contacts/%d", ming.ID)
	var link shareLinkResponse
	tc.do(http.MethodPost, contactPath+"/statement-link", nil, http.StatusOK, &link)

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.StatementOpens.OpenCount != 0 || detail.StatementOpens.FirstOpenedAt != nil {
		t.Fatalf("designer preview counted as open: %+v", detail.StatementOpens)
	}

	crew := tc.anonymous()
	firstVisit := *tc.clock
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Minute)
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	opens := detail.StatementOpens
	if opens.OpenCount != 1 || opens.FirstOpenedAt == nil || !opens.FirstOpenedAt.Equal(firstVisit.Truncate(time.Second)) || !opens.LastOpenedAt.Equal(*opens.FirstOpenedAt) {
		t.Fatalf("opens after one visit = %+v", opens)
	}

	*tc.clock = firstVisit.Add(store.LinkVisitWindow)
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	opens = detail.StatementOpens
	if opens.OpenCount != 2 || !opens.LastOpenedAt.Equal(tc.clock.Truncate(time.Second)) || !opens.FirstOpenedAt.Equal(firstVisit.Truncate(time.Second)) {
		t.Fatalf("opens after second visit = %+v", opens)
	}

	tc.do(http.MethodPost, contactPath+"/statement-link", nil, http.StatusOK, &link)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.StatementOpens.OpenCount != 0 || detail.StatementOpens.LastOpenedAt != nil {
		t.Fatalf("opens not reset for new link: %+v", detail.StatementOpens)
	}
}

func TestCrewStatementReplyKeepsTotalsSnapshotAndHistory(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Phone: "0911-000-111"}, http.StatusCreated, &ming)
	contactPath := fmt.Sprintf("/api/crew-contacts/%d", ming.ID)
	caseID := tc.newCase("林宅")
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-10", Payee: "阿明", Trade: "水電", Amount: 30000, Paid: true, PaidOn: "2026-11-12"})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-25", Payee: "阿明", Trade: "水電", Amount: 12000})
	var link shareLinkResponse
	tc.do(http.MethodPost, contactPath+"/statement-link", nil, http.StatusOK, &link)
	replyPath := "/api/share/" + link.Token + "/statement-reply"

	crew := tc.anonymous()
	var view crewStatementView
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.LatestReply != nil {
		t.Fatalf("no reply yet: %+v", view.LatestReply)
	}
	crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementQuestion, "  ", "阿明"), http.StatusBadRequest, nil)
	crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementQuestion, strings.Repeat("錢", 301), "阿明"), http.StatusBadRequest, nil)
	crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementOK, "", " "), http.StatusBadRequest, nil)
	crew.do(http.MethodPost, replyPath, statementReply("maybe", "", "阿明"), http.StatusBadRequest, nil)
	crew.do(http.MethodPost, replyPath, map[string]any{"status": "ok", "name": "阿明", "amount": 1}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, "/api/share/nope/statement-reply", statementReply(store.CrewStatementOK, "", "阿明"), http.StatusNotFound, nil)

	crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementOK, "", "阿明"), http.StatusCreated, &view)
	if view.LatestReply == nil || view.LatestReply.Status != store.CrewStatementOK || view.LatestReply.PaidTotal != 30000 || view.LatestReply.UnpaidTotal != 12000 || view.LatestReply.By != "阿明" {
		t.Fatalf("first reply = %+v", view.LatestReply)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "阿明", Trade: "水電", Amount: 5000})
	crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementQuestion, " 11/30 那筆應該是 5500 ", "明哥"), http.StatusCreated, &view)
	question := view.LatestReply
	if question == nil || question.Status != store.CrewStatementQuestion || question.Note != "11/30 那筆應該是 5500" || question.UnpaidTotal != 17000 || question.By != "明哥" {
		t.Fatalf("question reply = %+v", question)
	}
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.LatestReply == nil || view.LatestReply.Note != question.Note {
		t.Fatalf("statement does not show latest reply: %+v", view.LatestReply)
	}

	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 999})
	var detail store.CrewContactDetail
	tc.do(http.MethodPost, contactPath+"/statement-link", nil, http.StatusOK, &link)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	latest := detail.LatestStatementReply
	if latest == nil || latest.Status != store.CrewStatementQuestion || latest.UnpaidTotal != 17000 || !latest.RepliedAt.Equal(tc.clock.Truncate(time.Second)) {
		t.Fatalf("contact latest reply after new link = %+v", latest)
	}
	crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementOK, "", "阿明"), http.StatusNotFound, nil)

	var activities []activityEntry
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	var replies []activityEntry
	for _, activity := range activities {
		if activity.Kind == store.ActivityCrewStatementReply {
			replies = append(replies, activity)
		}
	}
	if len(replies) != 2 || replies[0].Title != "對帳有疑問：11/30 那筆應該是 5500" || replies[0].By != "明哥" || replies[0].CrewContactID != ming.ID ||
		replies[1].Title != "對帳無誤" || replies[1].CaseID != 0 || replies[1].CrewContactID != ming.ID {
		t.Fatalf("activity replies = %+v", replies)
	}

	*tc.clock = tc.clock.Add(15 * 24 * time.Hour)
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	for _, activity := range activities {
		if activity.Kind == store.ActivityCrewStatementReply {
			t.Fatalf("old reply still listed: %+v", activity)
		}
	}

	tc.do(http.MethodDelete, contactPath, nil, http.StatusNoContent, nil)
}

func TestCrewStatementReplyIsRateLimitedPerLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &ming)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", ming.ID), nil, http.StatusOK, &link)
	crew := tc.anonymous()
	replyPath := "/api/share/" + link.Token + "/statement-reply"
	for range shareWritesPerLink.burst {
		crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementOK, "", "阿明"), http.StatusCreated, nil)
	}
	crew.do(http.MethodPost, replyPath, statementReply(store.CrewStatementOK, "", "阿明"), http.StatusTooManyRequests, nil)

	for i := range 25 {
		*tc.clock = tc.clock.Add(time.Second)
		if _, err := tc.store.ReplyCrewStatement(context.Background(), link.Token, statementReply(store.CrewStatementQuestion, fmt.Sprint("第 ", i, " 次"), "阿明")); err != nil {
			t.Fatal(err)
		}
	}
	var kept []map[string]any
	if err := json.Unmarshal(backupTablesOf(t, tc.rawExport())["crew_statement_replies"], &kept); err != nil {
		t.Fatal(err)
	}
	if len(kept) != 50 || kept[len(kept)-1]["note"] != "第 24 次" {
		t.Fatalf("kept %d replies, last %v", len(kept), kept[len(kept)-1])
	}
}
