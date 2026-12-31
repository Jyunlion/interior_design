package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) issueSettlement(caseID int64) store.SettlementRecord {
	tc.t.Helper()
	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	return record
}

func TestTheClientQuestionsTheSettlementAfterAcceptanceAndIsNotRemindedMeanwhile(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, _ := tc.pendingSettlementCase()
	tc.acceptCase(caseID)
	record := tc.issueSettlement(caseID)
	progress := tc.progressToken(caseID)
	tc.laterDays(5)
	before := tc.caseDetailSummary(caseID)
	if before.ClientTodos != 1 || before.ClientRemindsDue != 1 || before.OpenSettlementQuestions != 0 {
		t.Fatalf("before asking: %+v", before)
	}
	client := tc.anonymous()
	if view := client.shareView(record.ShareToken); view.Questions == nil || !view.Questions.CanAsk || len(view.Questions.Items) != 0 {
		t.Fatalf("questions on a fresh settlement = %+v", view.Questions)
	}

	view := client.ask(record.ShareToken, "拆除費不是講好五萬？", http.StatusCreated)
	if view.Settlement.ConfirmedAt != nil || len(view.Questions.Items) != 1 || view.Questions.Items[0].SourceToken != "" {
		t.Fatalf("a question must not sign the settlement: %+v %+v", view.Settlement, view.Questions)
	}
	asked := tc.clientRequests(caseID)[0]
	if asked.SourceKind != store.ShareSettlement || asked.SourceID != record.ID || asked.SourceToken != record.ShareToken {
		t.Fatalf("designer sees %+v", asked)
	}
	if titles := tc.activityTitles(); !slices.Contains(titles, "結算單的問題") {
		t.Fatalf("home activity %v misses the question", titles)
	}
	summary := tc.caseDetailSummary(caseID)
	if summary.OpenSettlementQuestions != 1 || summary.OpenClientRequests != 1 || summary.ClientTodos != 0 || summary.ClientRemindsDue != 0 {
		t.Fatalf("while the question waits: %d questions of %d, %d todos, %d reminders", summary.OpenSettlementQuestions, summary.OpenClientRequests, summary.ClientTodos, summary.ClientRemindsDue)
	}
	if todos := settlementTodos(tc.designerTodos(caseID)); len(todos) != 0 {
		t.Fatalf("the designer still waits for a signature: %+v", todos)
	}
	todos := tc.progressTodos(progress)
	at := slices.IndexFunc(todos, func(todo clientTodo) bool { return todo.Kind == todoSettlement })
	if at < 0 || !todos[at].Asked || todos[at].Token != record.ShareToken {
		t.Fatalf("the progress page must list the settlement as waiting for the designer: %+v", todos)
	}

	tc.replyToRequest(asked.ID, "拆除含清運，明細我傳給您")
	if answered := client.shareView(record.ShareToken); !answered.Questions.CanAsk || answered.Questions.Items[0].Reply != "拆除含清運，明細我傳給您" {
		t.Fatalf("after the reply = %+v", answered.Questions)
	}
	if after := tc.caseDetailSummary(caseID); after.ClientTodos != 1 || after.OpenSettlementQuestions != 0 {
		t.Fatalf("after the reply: %d todos, %d questions", after.ClientTodos, after.OpenSettlementQuestions)
	}
	signature, _ := signaturePNG(t)
	client.do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", confirmRequest{Name: "周小姐", Signature: signature}, http.StatusOK, nil)
	client.ask(record.ShareToken, "簽完再問", http.StatusConflict)
	if signed := client.shareView(record.ShareToken); signed.Questions.CanAsk || len(signed.Questions.Items) != 1 {
		t.Fatalf("after signing = %+v", signed.Questions)
	}
}

func TestSettlementQuestionsFollowTheNextVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.pendingSettlementCase()
	client := tc.anonymous()
	client.ask(first.ShareToken, "少算了折扣", http.StatusCreated)
	tc.approvedChangeOrder(caseID, "折讓", 1000, 5000)
	if view := client.shareView(first.ShareToken); view.Questions.CanAsk || len(view.Questions.Items) != 1 {
		t.Fatalf("a settlement about to be replaced = %+v", view.Questions)
	}
	client.ask(first.ShareToken, "舊的還能問嗎", http.StatusConflict)

	refreshed := tc.issueSettlement(caseID)
	if view := client.shareView(refreshed.ShareToken); refreshed.ID != first.ID || !view.Questions.CanAsk {
		t.Fatalf("an unsigned settlement is updated in place: %+v", view.Questions)
	}
	if todos := settlementTodos(tc.designerTodos(caseID)); len(todos) != 0 {
		t.Fatalf("updating without a reply must not ask for a signature: %+v", todos)
	}

	client.do(http.MethodPost, "/api/share/"+refreshed.ShareToken+"/confirm", confirmRequest{Name: "周小姐", Seen: []string{tc.shownPage(refreshed.ShareToken)}}, http.StatusOK, nil)
	tc.approvedChangeOrder(caseID, "追加插座", 1000, 3000)
	second := tc.issueSettlement(caseID)
	if second.ID == first.ID {
		t.Fatal("a change after signing must make a new version")
	}
	if view := client.shareView(second.ShareToken); !view.Questions.CanAsk || len(view.Questions.Items) != 1 || view.Questions.Items[0].Description != "少算了折扣" {
		t.Fatalf("the new version loses the question: %+v", view.Questions)
	}
	if asked := tc.clientRequests(caseID)[0]; asked.SourceToken != second.ShareToken {
		t.Fatalf("the reply must open the newest settlement, got %q", asked.SourceToken)
	}
	if todos := settlementTodos(tc.designerTodos(caseID)); len(todos) != 1 {
		t.Fatalf("the new version waits for its own signature: %+v", todos)
	}
	other, _ := tc.pendingSettlementCase()
	if requests := tc.clientRequests(other); len(requests) != 0 {
		t.Fatalf("another case sees %+v", requests)
	}
}
