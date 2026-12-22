package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type todosLeftResponse struct {
	Todos []struct {
		Kind  string `json:"kind"`
		Token string `json:"token"`
	} `json:"todos"`
	Appointments []struct {
		Title string `json:"title"`
	} `json:"appointments"`
	Progress *struct{} `json:"progress"`
	Case     *struct{} `json:"case"`
}

func TestTodosLeftAreReadWithoutCountingAsAVisit(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	caseID, token := probe.progressLink("林宅")
	client := probe.tc.anonymous()
	probe.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Location: "客廳", Item: "地板", Spec: "淺橡木", PhotoIDs: []int64{}}, http.StatusCreated, nil)
	var selections shareLinkResponse
	probe.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &selections)
	opens := func() []store.LinkOpen {
		var result []store.LinkOpen
		probe.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", caseID), nil, http.StatusOK, &result)
		return result
	}

	for range 2 {
		var left todosLeftResponse
		client.do(http.MethodGet, "/api/share/"+token+"/todos", nil, http.StatusOK, &left)
		if len(left.Todos) != 1 || left.Todos[0].Kind != "selections" || left.Todos[0].Token != selections.Token {
			t.Fatalf("todos left: %+v", left)
		}
		if left.Progress != nil || left.Case != nil {
			t.Fatalf("todos left carry more than the list: %+v", left)
		}
	}
	if recorded := opens(); len(recorded) != 0 {
		t.Fatalf("reading what is left counted as opening the progress link: %+v", recorded)
	}
	if open := probe.get(client, token); open.queries != 1 {
		t.Fatalf("returning to the progress page should reuse the view and record one open, ran %d queries", open.queries)
	}
	if recorded := opens(); len(recorded) != 1 {
		t.Fatalf("the real visit was not recorded: %+v", recorded)
	}

	client.do(http.MethodGet, "/api/share/"+selections.Token+"/todos", nil, http.StatusNotFound, nil)
	probe.get(client, selections.Token)
	client.do(http.MethodGet, "/api/share/"+selections.Token+"/todos", nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, "/api/share/unknown/todos", nil, http.StatusNotFound, nil)
}
