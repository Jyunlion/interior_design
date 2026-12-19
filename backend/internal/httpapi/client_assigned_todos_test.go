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

func progressTodoKinds(view shareView) []string {
	kinds := []string{}
	for _, todo := range view.Progress.Todos {
		kinds = append(kinds, string(todo.Kind)+":"+todo.Title)
	}
	return kinds
}

func TestClientAssignedTodoFlowsThroughTheProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")
	todos := fmt.Sprintf("/api/cases/%d/todos", caseID)

	var tiles, aircon, mine, foreign store.Todo
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "請挑選浴室磁磚花色", DueOn: "2026-12-12", ForClient: true}, http.StatusCreated, &tiles)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "確認冷氣位置", DueOn: "2026-12-20"}, http.StatusCreated, &aircon)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "叫泥作報價"}, http.StatusCreated, &mine)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", otherID), store.TodoInput{Title: "別案業主待辦", ForClient: true}, http.StatusCreated, &foreign)
	if !tiles.ForClient || aircon.ForClient {
		t.Fatalf("created = %+v %+v", tiles, aircon)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/todos/%d", aircon.ID), store.TodoInput{Title: "確認冷氣位置", DueOn: "2026-12-20", ForClient: true}, http.StatusOK, &aircon)
	if !aircon.ForClient {
		t.Fatalf("updated = %+v", aircon)
	}

	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 2 || summary.OverdueClientTodos != 1 {
		t.Fatalf("case card counts = %+v", summary)
	}
	var waiting []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &waiting)
	if len(waiting) != 2 || waiting[0].Kind != todoTask || waiting[0].TargetID != tiles.ID || !waiting[0].Overdue || waiting[0].Since == nil {
		t.Fatalf("waiting = %+v", waiting)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	status, body := client.shareGet("/api/share/" + link.Token)
	if status != http.StatusOK {
		t.Fatalf("progress status = %d", status)
	}
	var raw struct {
		Progress struct {
			Todos []map[string]any `json:"todos"`
		} `json:"progress"`
	}
	if err := json.Unmarshal([]byte(body), &raw); err != nil {
		t.Fatal(err)
	}
	if len(raw.Progress.Todos) != 2 {
		t.Fatalf("progress todos = %+v", raw.Progress.Todos)
	}
	first := raw.Progress.Todos[0]
	keys := []string{}
	for key := range first {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	if fmt.Sprint(keys) != "[dueOn id kind overdue title]" || first["title"] != "請挑選浴室磁磚花色" || first["overdue"] != true {
		t.Fatalf("client task = %+v", first)
	}
	if strings.Contains(body, "叫泥作報價") || strings.Contains(body, "別案業主待辦") {
		t.Fatal("designer-only or other-case todos leaked to the progress link")
	}

	done := func(id int64) string { return fmt.Sprintf("/api/share/%s/todos/%d/done", link.Token, id) }
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: " "}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", Reply: strings.Repeat("長", 201)}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, done(tiles.ID), map[string]any{"name": "王太太", "doneAt": "2026-12-01"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, done(mine.ID), store.ClientTodoDoneInput{Name: "王太太"}, http.StatusNotFound, nil)
	client.do(http.MethodPost, done(foreign.ID), store.ClientTodoDoneInput{Name: "王太太"}, http.StatusNotFound, nil)
	client.do(http.MethodPost, done(999999), store.ClientTodoDoneInput{Name: "王太太"}, http.StatusNotFound, nil)

	var otherLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &otherLink)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/todos/%d/done", otherLink.Token, tiles.ID), store.ClientTodoDoneInput{Name: "王太太"}, http.StatusBadRequest, nil)

	*tc.clock = tc.clock.Add(time.Hour)
	var view shareView
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", Reply: " 選 B 款霧面灰 "}, http.StatusOK, &view)
	if got := progressTodoKinds(view); fmt.Sprint(got) != "[task:確認冷氣位置]" {
		t.Fatalf("progress todos after done = %v", got)
	}
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太"}, http.StatusConflict, nil)

	var listed []store.Todo
	tc.do(http.MethodGet, todos, nil, http.StatusOK, &listed)
	completed := listed[len(listed)-1]
	if completed.ID != tiles.ID || completed.DoneAt == nil || completed.ClientDoneBy != "王太太" || completed.ClientReply != "選 B 款霧面灰" {
		t.Fatalf("completed = %+v", completed)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 1 || summary.OverdueClientTodos != 0 {
		t.Fatalf("case card counts after done = %+v", summary)
	}
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 1 || activities[0].Kind != store.ActivityClientTodoDone || activities[0].By != "王太太" ||
		activities[0].Title != "請挑選浴室磁磚花色" || activities[0].Detail != "選 B 款霧面灰" || activities[0].CaseID != caseID {
		t.Fatalf("activity = %+v", activities)
	}

	var reopened store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/reopen", tiles.ID), nil, http.StatusOK, &reopened)
	if reopened.DoneAt != nil || reopened.ClientDoneBy != "" || reopened.ClientReply != "" || !reopened.ForClient {
		t.Fatalf("reopened = %+v", reopened)
	}
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 0 {
		t.Fatalf("activity after reopen = %+v", activities)
	}
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if got := progressTodoKinds(view); len(got) != 2 {
		t.Fatalf("progress todos after reopen = %v", got)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/done", aircon.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 0 {
		t.Fatalf("designer ticking a client todo is not a client reply: %+v", activities)
	}
}
