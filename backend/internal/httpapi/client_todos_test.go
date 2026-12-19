package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type designerTodoResponse struct {
	Kind        clientTodoKind `json:"kind"`
	Title       string         `json:"title"`
	Amount      int64          `json:"amount"`
	DueOn       string         `json:"dueOn"`
	Overdue     bool           `json:"overdue"`
	Count       int            `json:"count"`
	Token       string         `json:"token"`
	TargetID    int64          `json:"targetId"`
	Since       *time.Time     `json:"since"`
	WaitingDays int            `json:"waitingDays"`
	OpenedAt    *time.Time     `json:"openedAt"`

	LastRemindedAt *time.Time `json:"lastRemindedAt"`
	RemindCount    int        `json:"remindCount"`
	FixedCount     int        `json:"fixedCount"`
	ExtraDays      int        `json:"extraDays"`
}

func (tc *testClient) designerTodos(caseID int64) []designerTodoResponse {
	tc.t.Helper()
	var todos []designerTodoResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if todos == nil {
		tc.t.Fatal("client todos must be an array")
	}
	return todos
}

func TestDesignerClientTodos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "追蹤業主"}, http.StatusCreated, &c)
	if todos := tc.designerTodos(c.ID); len(todos) != 0 {
		t.Fatalf("new case: %+v", todos)
	}

	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "全室配線", "式", 1000, 500000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "追加插座", "replyDays": 3, "items": []map[string]any{item("水電", "插座", "個", 2000, 1500)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "草稿不列", "items": []map[string]any{item("木作", "層板", "式", 1000, 8000)},
	}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	var selectionsLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", c.ID), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", c.ID), nil, http.StatusOK, &selectionsLink)

	todos := tc.designerTodos(c.ID)
	if len(todos) != 3 {
		t.Fatalf("todos: %+v", todos)
	}
	quoteTodo, orderTodo, selectionTodo := todos[0], todos[1], todos[2]
	if quoteTodo.Kind != todoQuote || quoteTodo.TargetID != quote.ID || quoteTodo.Token != quote.ShareToken || quoteTodo.Amount != 500000 ||
		quoteTodo.Since == nil || quoteTodo.WaitingDays != 0 || quoteTodo.OpenedAt != nil {
		t.Fatalf("quote todo: %+v", quoteTodo)
	}
	if orderTodo.Kind != todoChangeOrder || orderTodo.TargetID != order.ID || orderTodo.Title != "#1 追加插座" || orderTodo.Overdue {
		t.Fatalf("change order todo: %+v", orderTodo)
	}
	if selectionTodo.Kind != todoSelections || selectionTodo.TargetID != c.ID || selectionTodo.Count != 1 || selectionTodo.Since == nil || selectionTodo.WaitingDays != 0 {
		t.Fatalf("selection todo: %+v", selectionTodo)
	}

	client.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(5 * 24 * time.Hour)
	todos = tc.designerTodos(c.ID)
	quoteTodo, orderTodo = todos[0], todos[1]
	if quoteTodo.OpenedAt == nil || quoteTodo.WaitingDays != 5 {
		t.Fatalf("opened quote todo: %+v", quoteTodo)
	}
	if !orderTodo.Overdue || orderTodo.WaitingDays != 5 || orderTodo.OpenedAt != nil {
		t.Fatalf("overdue change order todo: %+v", orderTodo)
	}
}
