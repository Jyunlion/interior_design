package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) progressTodos(token string) []clientTodo {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Progress == nil || view.Progress.Todos == nil {
		tc.t.Fatalf("progress todos missing: %+v", view.Progress)
	}
	return view.Progress.Todos
}

func todoSummary(todos []clientTodo) string {
	parts := make([]string, len(todos))
	for i, todo := range todos {
		parts[i] = fmt.Sprintf("%s|%s|%d|%s|%t|%d|%t", todo.Kind, todo.Title, todo.Amount, todo.DueOn, todo.Overdue, todo.Count, todo.Token != "")
	}
	return strings.Join(parts, "\n")
}

func TestProgressListsClientTodos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "待辦測試"}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	if todos := tc.progressTodos(progress.Token); len(todos) != 0 {
		t.Fatalf("new case todos: %+v", todos)
	}

	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "全室配線", "式", 1000, 500000)}}, http.StatusOK, &quote)
	if todos := tc.progressTodos(progress.Token); len(todos) != 0 {
		t.Fatalf("draft quote listed: %+v", todos)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	todos := tc.progressTodos(progress.Token)
	if todoSummary(todos) != "quote|報價單 第 1 版|500000|2026-12-31|false|0|true" || todos[0].Token != quote.ShareToken {
		t.Fatalf("sent quote todos: %+v", todos)
	}
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "追加插座", "replyDays": 3, "items": []map[string]any{item("水電", "插座", "個", 2000, 1500)},
	}, http.StatusCreated, &order)
	var draftOrder store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "還在估價", "items": []map[string]any{item("木作", "層板", "式", 1000, 8000)},
	}, http.StatusCreated, &draftOrder)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)

	milestones := tc.setMilestones(c.ID, 300000, 200000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", c.ID), map[string]any{"name": "設計費", "amount": 60000}, http.StatusCreated, &fee)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fee.ID), nil, http.StatusOK, nil)

	var tile, paint store.Selection
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", c.ID), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"}, http.StatusCreated, &tile)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", c.ID), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "亮面白"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", c.ID), store.SelectionInput{Location: "主臥", Item: "牆面漆", Spec: "雲霧白"}, http.StatusCreated, &paint)

	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", c.ID), map[string]any{"heldOn": "2026-12-01", "title": "廚房討論", "body": "改 L 型"}, http.StatusCreated, &note)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, &note)

	var punch store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", c.ID), store.PunchItemInput{Location: "主臥", Description: "裂縫"}, http.StatusCreated, &punch)
	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &acceptance)

	want := strings.Join([]string{
		"change_order|#1 追加插座|3000|2026-12-04|false|0|true",
		"payment|第 1 期|300000|2026-12-08|false|0|true",
		"design_fee|設計費|60000|2026-12-08|false|0|true",
		"meeting|2026-12-01 廚房討論|0||false|0|true",
	}, "\n")
	if got := todoSummary(tc.progressTodos(progress.Token)); got != want {
		t.Fatalf("todos without selection link or fixed punch items:\n%s\nwant:\n%s", got, want)
	}

	var selectionsLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", c.ID), nil, http.StatusOK, &selectionsLink)
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", punch.ID), nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(8 * 24 * time.Hour)
	todos = tc.progressTodos(progress.Token)
	want = strings.Join([]string{
		"change_order|#1 追加插座|3000|2026-12-04|true|0|true",
		"payment|第 1 期|300000|2026-12-08|true|0|true",
		"design_fee|設計費|60000|2026-12-08|true|0|true",
		"selections|選材確認|0||false|2|true",
		"meeting|2026-12-01 廚房討論|0||false|0|true",
		"acceptance|完工驗收簽名|0||false|0|true",
	}, "\n")
	if got := todoSummary(todos); got != want {
		t.Fatalf("todos:\n%s\nwant:\n%s", got, want)
	}
	tokens := map[clientTodoKind]string{}
	for _, todo := range todos {
		tokens[todo.Kind] = todo.Token
	}
	if tokens[todoChangeOrder] != order.ShareToken || tokens[todoSelections] != selectionsLink.Token ||
		tokens[todoMeeting] != note.ShareToken || tokens[todoAcceptance] != acceptance.Token {
		t.Fatalf("todo tokens: %+v", tokens)
	}

	client.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-09"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", fee.ID), store.PaymentInput{PaidAmount: 60000, PaidOn: "2026-12-09"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+selectionsLink.Token+"/confirm", map[string]any{"name": "業主", "choices": []int64{tile.ID, paint.ID}, "seen": tc.seenSelections(selectionsLink.Token)}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+note.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	signature, _ := signaturePNG(t)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", confirmRequest{Name: "業主", Signature: signature, Seen: []string{tc.shownPage(acceptance.Token)}}, http.StatusOK, nil)
	if todos := tc.progressTodos(progress.Token); len(todos) != 1 || todos[0].Kind != todoFeedback || todos[0].Overdue {
		t.Fatalf("after acceptance only the feedback request remains: %+v", todos)
	}
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/feedback", store.ClientFeedbackInput{Rating: 5}, http.StatusOK, nil)
	if todos := tc.progressTodos(progress.Token); len(todos) != 0 {
		t.Fatalf("todos after everything is done: %+v", todos)
	}
}

func TestDesignerSeesClientTodos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "週報待辦"}, http.StatusCreated, &c)
	path := fmt.Sprintf("/api/cases/%d/client-todos", c.ID)
	tc.anonymous().do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/999999/client-todos", nil, http.StatusNotFound, nil)
	var todos []clientTodo
	tc.do(http.MethodGet, path, nil, http.StatusOK, &todos)
	if todos == nil || len(todos) != 0 {
		t.Fatalf("new case todos: %+v", todos)
	}

	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "追加插座", "replyDays": 3, "items": []map[string]any{item("水電", "插座", "個", 2000, 1500)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "還在估價", "items": []map[string]any{item("木作", "層板", "式", 1000, 8000)},
	}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.confirmedQuoteVersion(c.ID, item("木作", "系統櫃", "式", 1000, 500000))
	milestones := tc.setMilestones(c.ID, 300000, 200000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	tc.do(http.MethodGet, path, nil, http.StatusOK, &todos)
	want := "change_order|#1 追加插座|3000|2026-12-04|false|0|true\npayment|第 1 期|300000|2026-12-08|false|0|true"
	if got := todoSummary(todos); got != want {
		t.Fatalf("designer todos:\n%s\nwant:\n%s", got, want)
	}
	if got := todoSummary(tc.progressTodos(progress.Token)); got != want {
		t.Fatalf("progress todos differ from designer todos:\n%s", got)
	}
}
