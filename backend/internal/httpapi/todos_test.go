package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseTodosAndDueList(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/todos/due", nil, http.StatusUnauthorized, nil)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 17, 0, 0, 0, time.UTC)
	var home, office store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &home)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林辦公室"}, http.StatusCreated, &office)
	homeTodos := fmt.Sprintf("/api/cases/%d/todos", home.ID)

	tc.do(http.MethodPost, homeTodos, store.TodoInput{Title: " "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, homeTodos, store.TodoInput{Title: "叫冷氣行報價", DueOn: "12/11"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/cases/999999/todos", store.TodoInput{Title: "x"}, http.StatusNotFound, nil)

	var tiles, aircon, someday store.Todo
	tc.do(http.MethodPost, homeTodos, store.TodoInput{Title: " 問業主磁磚顏色 ", DueOn: "2026-12-11"}, http.StatusCreated, &tiles)
	tc.do(http.MethodPost, homeTodos, store.TodoInput{Title: "叫冷氣行報價", DueOn: "2026-12-09"}, http.StatusCreated, &aircon)
	tc.do(http.MethodPost, homeTodos, store.TodoInput{Title: "找燈具樣品"}, http.StatusCreated, &someday)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", office.ID), store.TodoInput{Title: "送圖面", DueOn: "2026-12-01"}, http.StatusCreated, nil)
	if tiles.Title != "問業主磁磚顏色" || tiles.CaseName != "王宅" || tiles.DoneAt != nil {
		t.Fatalf("created = %+v", tiles)
	}

	titles := func(todos []store.Todo) []string {
		result := []string{}
		for _, todo := range todos {
			result = append(result, todo.Title)
		}
		return result
	}
	var due []store.Todo
	tc.do(http.MethodGet, "/api/todos/due", nil, http.StatusOK, &due)
	if got := fmt.Sprint(titles(due)); got != "[送圖面 叫冷氣行報價 問業主磁磚顏色]" {
		t.Fatalf("due today in Taipei = %s", got)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/done", aircon.ID), nil, http.StatusOK, &aircon)
	if aircon.DoneAt == nil {
		t.Fatal("done todo should have doneAt")
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", office.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/todos/due", nil, http.StatusOK, &due)
	if got := fmt.Sprint(titles(due)); got != "[問業主磁磚顏色]" {
		t.Fatalf("due after done and archive = %s", got)
	}

	var list []store.Todo
	tc.do(http.MethodGet, homeTodos, nil, http.StatusOK, &list)
	if got := fmt.Sprint(titles(list)); got != "[問業主磁磚顏色 找燈具樣品 叫冷氣行報價]" {
		t.Fatalf("case list = %s", got)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/todos/%d", someday.ID), store.TodoInput{Title: "找燈具樣品", DueOn: "2026-12-20"}, http.StatusOK, &someday)
	if someday.DueOn != "2026-12-20" {
		t.Fatalf("updated = %+v", someday)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/reopen", aircon.ID), nil, http.StatusOK, &aircon)
	if aircon.DoneAt != nil {
		t.Fatal("reopened todo should clear doneAt")
	}
	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", home.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.OverdueTodos != 1 {
		t.Fatalf("overdue todos = %d, want only the one due before today in Taipei", withSummary.Summary.OverdueTodos)
	}
	if withSummary.Summary.TodosDue != 2 {
		t.Fatalf("todos due = %d, want the overdue one and the one due today, as home lists them", withSummary.Summary.TodosDue)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", home.ID), nil, http.StatusOK, &link)
	response, err := http.Get(tc.server.URL + "/api/share/" + link.Token)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(response.Body)
	_ = response.Body.Close()
	if strings.Contains(string(body), "overdueTodos") || strings.Contains(string(body), "todosDue") {
		t.Fatalf("progress link leaks todos: %s", body)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/todos/%d", someday.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/todos/%d", someday.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodPost, "/api/todos/999999/done", nil, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", office.ID), nil, http.StatusNoContent, nil)
}
