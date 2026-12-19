package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDesignerAcknowledgesClientFinishedTodoOnProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 15, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	todos := fmt.Sprintf("/api/cases/%d/todos", caseID)

	var tiles, mine, open store.Todo
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "請挑選浴室磁磚花色", ForClient: true}, http.StatusCreated, &tiles)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "叫泥作報價"}, http.StatusCreated, &mine)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "確認冷氣位置", ForClient: true}, http.StatusCreated, &open)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	ack := func(id int64) string { return fmt.Sprintf("/api/todos/%d/ack", id) }

	tc.do(http.MethodPost, ack(open.ID), store.TodoAckInput{}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/done", mine.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, ack(mine.ID), store.TodoAckInput{}, http.StatusConflict, nil)
	tc.do(http.MethodPost, ack(999999), store.TodoAckInput{}, http.StatusNotFound, nil)

	var view shareView
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/todos/%d/done", link.Token, tiles.ID), store.ClientTodoDoneInput{Name: "王太太", Reply: "選 B 款"}, http.StatusOK, &view)
	if task := view.Progress.DoneTasks[0]; task.Acked || task.AckNote != "" {
		t.Fatalf("done task before ack = %+v", task)
	}
	client.do(http.MethodPost, ack(tiles.ID), store.TodoAckInput{}, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, ack(tiles.ID), store.TodoAckInput{Note: strings.Repeat("好", 101)}, http.StatusBadRequest, nil)

	var acked store.Todo
	tc.do(http.MethodPost, ack(tiles.ID), store.TodoAckInput{Note: "  B 款下週叫貨  "}, http.StatusOK, &acked)
	if acked.DesignerAckAt == nil || acked.DesignerAckNote != "B 款下週叫貨" {
		t.Fatalf("acknowledged todo = %+v", acked)
	}
	firstAckAt := *acked.DesignerAckAt
	*tc.clock = tc.clock.Add(time.Hour)
	tc.do(http.MethodPost, ack(tiles.ID), store.TodoAckInput{Note: strings.Repeat("好", 100)}, http.StatusOK, &acked)
	if !acked.DesignerAckAt.Equal(firstAckAt) || acked.DesignerAckNote != strings.Repeat("好", 100) {
		t.Fatalf("second ack = %+v", acked)
	}
	tc.do(http.MethodPost, ack(tiles.ID), store.TodoAckInput{Note: "B 款下週叫貨"}, http.StatusOK, nil)

	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if task := view.Progress.DoneTasks[0]; !task.Acked || task.AckNote != "B 款下週叫貨" {
		t.Fatalf("done task after ack = %+v", task)
	}

	var reopened store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/reopen", tiles.ID), nil, http.StatusOK, &reopened)
	if reopened.DesignerAckAt != nil || reopened.DesignerAckNote != "" {
		t.Fatalf("reopened todo kept the ack: %+v", reopened)
	}
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/todos/%d/done", link.Token, tiles.ID), store.ClientTodoDoneInput{Name: "王太太"}, http.StatusOK, &view)
	if task := view.Progress.DoneTasks[0]; task.Acked || task.AckNote != "" {
		t.Fatalf("done again after reopen = %+v", task)
	}
}
