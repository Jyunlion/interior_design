package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func templateNames(templates []store.TodoTemplate) string {
	names := make([]string, 0, len(templates))
	for _, template := range templates {
		names = append(names, template.Name)
	}
	return strings.Join(names, ",")
}

func todoTitles(todos []store.Todo) string {
	titles := make([]string, 0, len(todos))
	for _, todo := range todos {
		titles = append(titles, todo.Title)
	}
	return strings.Join(titles, ",")
}

func TestDesignerEditsAndResetsTodoTemplates(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/todo-templates", nil, http.StatusUnauthorized, nil)
	tc.login()

	var templates []store.TodoTemplate
	tc.do(http.MethodGet, "/api/todo-templates", nil, http.StatusOK, &templates)
	if templateNames(templates) != "開工前準備,交屋前,開工前施工準備,完工收尾" || !templates[0].ForClient || templates[2].ForClient {
		t.Fatalf("defaults: %+v", templates)
	}
	if strings.Join(templates[1].Items, "|") != "安排搬家日期|確認網路與第四台申裝|準備窗簾量尺" {
		t.Fatalf("handover items: %v", templates[1].Items)
	}

	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{
		{"name": " 驗收前 ", "forClient": true, "items": []string{" 確認驗收時間 ", "", "準備鑰匙", "確認驗收時間"}},
	}}, http.StatusOK, &templates)
	if templateNames(templates) != "驗收前" || strings.Join(templates[0].Items, "|") != "確認驗收時間|準備鑰匙" || !templates[0].ForClient {
		t.Fatalf("saved: %+v", templates)
	}
	tc.do(http.MethodGet, "/api/todo-templates", nil, http.StatusOK, &templates)
	if templateNames(templates) != "驗收前" {
		t.Fatalf("reloaded: %+v", templates)
	}

	var failure errorResponse
	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{{"name": "驗收前", "items": []string{" "}}}}, http.StatusBadRequest, &failure)
	if failure.Message != "每個待辦範本至少寫一項" {
		t.Fatalf("empty items message: %+v", failure)
	}
	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{{"name": "a", "items": []string{"x"}}, {"name": "a", "items": []string{"y"}}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{{"name": strings.Repeat("字", 21), "items": []string{"x"}}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{{"name": "a", "items": []string{"x"}, "extra": true}}}, http.StatusBadRequest, nil)

	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{}}, http.StatusOK, &templates)
	tc.do(http.MethodGet, "/api/todo-templates", nil, http.StatusOK, &templates)
	if len(templates) != 0 {
		t.Fatalf("cleared templates should stay empty: %+v", templates)
	}

	tc.do(http.MethodDelete, "/api/todo-templates", nil, http.StatusOK, &templates)
	tc.do(http.MethodGet, "/api/todo-templates", nil, http.StatusOK, &templates)
	if templateNames(templates) != templateNames(store.DefaultTodoTemplates) {
		t.Fatalf("reset: %s", templateNames(templates))
	}
}

func TestBulkAddTodosSkipsOpenDuplicates(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/cases/1/todos/bulk", store.TodoBulkInput{Titles: []string{"x"}}, http.StatusUnauthorized, nil)
	tc.login()
	home := tc.newCase("王宅")
	office := tc.newCase("林辦公室")
	bulk := fmt.Sprintf("/api/cases/%d/todos/bulk", home)

	var keys, cleared store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", home), store.TodoInput{Title: "交付鑰匙或門禁卡"}, http.StatusCreated, &keys)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", home), store.TodoInput{Title: "清空施工區域物品"}, http.StatusCreated, &cleared)
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/done", cleared.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", office), store.TodoInput{Title: "貴重物品收好"}, http.StatusCreated, nil)

	var result store.TodoBulkResult
	tc.do(http.MethodPost, bulk, store.TodoBulkInput{
		Titles:    []string{"向管委會申請裝修並繳保證金", " 清空施工區域物品 ", "貴重物品收好", "交付鑰匙或門禁卡", "貴重物品收好"},
		DueOn:     "2026-12-28",
		ForClient: true,
	}, http.StatusCreated, &result)
	if result.Skipped != 2 || todoTitles(result.Added) != "向管委會申請裝修並繳保證金,清空施工區域物品,貴重物品收好" {
		t.Fatalf("result: skipped %d, added %s", result.Skipped, todoTitles(result.Added))
	}
	for _, todo := range result.Added {
		if !todo.ForClient || todo.DueOn != "2026-12-28" || todo.CaseID != home || todo.DoneAt != nil {
			t.Fatalf("added todo: %+v", todo)
		}
	}

	tc.do(http.MethodPost, bulk, store.TodoBulkInput{Titles: []string{"貴重物品收好", "交付鑰匙或門禁卡"}}, http.StatusCreated, &result)
	if result.Skipped != 2 || len(result.Added) != 0 {
		t.Fatalf("all present: %+v", result)
	}

	tc.do(http.MethodPost, bulk, store.TodoBulkInput{Titles: []string{"安排搬家日期"}}, http.StatusCreated, &result)
	if result.Skipped != 0 || len(result.Added) != 1 || result.Added[0].ForClient || result.Added[0].DueOn != "" {
		t.Fatalf("for designer: %+v", result)
	}

	var failure errorResponse
	tc.do(http.MethodPost, bulk, store.TodoBulkInput{}, http.StatusBadRequest, &failure)
	if failure.Message != "請至少勾選一項待辦" {
		t.Fatalf("empty message: %+v", failure)
	}
	tc.do(http.MethodPost, bulk, store.TodoBulkInput{Titles: []string{"a", " "}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, bulk, store.TodoBulkInput{Titles: []string{"a"}, DueOn: "12/28"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, bulk, store.TodoBulkInput{Titles: make([]string, 31)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, bulk, map[string]any{"titles": []string{"a"}, "extra": true}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/cases/999999/todos/bulk", store.TodoBulkInput{Titles: []string{"a"}}, http.StatusNotFound, nil)

	var list []store.Todo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/todos", home), nil, http.StatusOK, &list)
	if len(list) != 6 {
		t.Fatalf("case todos: %s", todoTitles(list))
	}
}
