package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func doneTaskTitles(view shareView) []string {
	titles := []string{}
	for _, task := range view.Progress.DoneTasks {
		titles = append(titles, task.DoneOn+":"+task.Title)
	}
	return titles
}

func TestClientTodoDoneCarriesPhotosAndStaysVisibleThreeTaipeiDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 14, 17, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")
	todos := fmt.Sprintf("/api/cases/%d/todos", caseID)

	var tiles, aircon, mine store.Todo
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "請挑選浴室磁磚花色", ForClient: true}, http.StatusCreated, &tiles)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "確認冷氣位置", ForClient: true}, http.StatusCreated, &aircon)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "叫泥作報價", ForClient: true}, http.StatusCreated, &mine)

	var link, otherLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", otherID), nil, http.StatusOK, &otherLink)
	client := tc.anonymous()
	upload := func(token string) int64 { return uploadedPhotoID(client, "/api/share/"+token+"/photos") }
	done := func(id int64) string { return fmt.Sprintf("/api/share/%s/todos/%d/done", link.Token, id) }

	first, second := upload(link.Token), upload(link.Token)
	foreign := upload(otherLink.Token)
	designerPhoto := tc.uploadPhoto(caseID)
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", PhotoIDs: []int64{first, second, upload(link.Token), upload(link.Token)}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", PhotoIDs: []int64{first, foreign}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", PhotoIDs: []int64{designerPhoto.ID}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", PhotoIDs: []int64{first, first}}, http.StatusBadRequest, nil)

	var view shareView
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", Reply: "選 B 款", PhotoIDs: []int64{first, second}}, http.StatusOK, &view)
	if got := progressTodoKinds(view); fmt.Sprint(got) != "[task:確認冷氣位置 task:叫泥作報價]" {
		t.Fatalf("open todos = %v", got)
	}
	if len(view.Progress.DoneTasks) != 1 || view.Progress.DoneTasks[0].DoneOn != "2026-12-15" || !slices.Equal(view.Progress.DoneTasks[0].PhotoIDs, []int64{first, second}) {
		t.Fatalf("done tasks = %+v", view.Progress.DoneTasks)
	}
	client.do(http.MethodPost, done(aircon.ID), store.ClientTodoDoneInput{Name: "王太太", PhotoIDs: []int64{first}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/requests", link.Token), map[string]any{"description": "想加插座", "name": "王太太", "photoIds": []int64{second}}, http.StatusBadRequest, nil)

	if status, _ := client.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", link.Token, first)); status != http.StatusOK {
		t.Fatalf("own progress link could not open the todo photo: %d", status)
	}
	if status, _ := client.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", otherLink.Token, first)); status != http.StatusNotFound {
		t.Fatalf("another case's progress link opened the todo photo: %d", status)
	}

	var listed []store.Todo
	tc.do(http.MethodGet, todos, nil, http.StatusOK, &listed)
	completed := listed[len(listed)-1]
	if completed.ID != tiles.ID || !slices.Equal(completed.ClientPhotoIDs, []int64{first, second}) {
		t.Fatalf("designer todo = %+v", completed)
	}
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 1 || activities[0].PhotoCount != 2 {
		t.Fatalf("activity = %+v", activities)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/done", mine.ID), nil, http.StatusOK, nil)
	*tc.clock = time.Date(2026, 12, 17, 15, 59, 0, 0, time.UTC)
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if got := doneTaskTitles(view); fmt.Sprint(got) != "[2026-12-15:請挑選浴室磁磚花色]" {
		t.Fatalf("done tasks on the third Taipei day = %v", got)
	}
	*tc.clock = time.Date(2026, 12, 17, 16, 0, 0, 0, time.UTC)
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if len(view.Progress.DoneTasks) != 0 {
		t.Fatalf("done tasks on the fourth Taipei day = %+v", view.Progress.DoneTasks)
	}

	var reopened store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/reopen", tiles.ID), nil, http.StatusOK, &reopened)
	if len(reopened.ClientPhotoIDs) != 0 {
		t.Fatalf("reopened todo kept photos: %+v", reopened)
	}
	client.do(http.MethodPost, done(tiles.ID), store.ClientTodoDoneInput{Name: "王太太", PhotoIDs: []int64{first}}, http.StatusOK, &view)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/todos/%d", tiles.ID), nil, http.StatusNoContent, nil)
	client.do(http.MethodPost, done(aircon.ID), store.ClientTodoDoneInput{Name: "王太太", PhotoIDs: []int64{first}}, http.StatusOK, &view)
	if len(view.Progress.DoneTasks) != 1 || view.Progress.DoneTasks[0].ID != aircon.ID || !slices.Equal(view.Progress.DoneTasks[0].PhotoIDs, []int64{first}) {
		t.Fatalf("done tasks after delete = %+v", view.Progress.DoneTasks)
	}
}
