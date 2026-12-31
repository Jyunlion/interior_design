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

func TestClientSuppliedItemsFlowThroughTheProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-22", EndsOn: "2026-12-24"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-18", EndsOn: "2026-12-19"}, http.StatusCreated, nil)
	items := fmt.Sprintf("/api/cases/%d/client-items", caseID)

	var lights, fridge, curtain, foreign store.ClientItem
	tc.do(http.MethodPost, items, store.ClientItemInput{Name: "嵌燈", Quantity: 12, SpecNote: "開孔 9.5 cm", NeededBy: "2026-12-16", Trade: "水電"}, http.StatusCreated, &lights)
	tc.do(http.MethodPost, items, store.ClientItemInput{Name: "冰箱", Quantity: 1, NeededBy: "2026-12-12"}, http.StatusCreated, &fridge)
	tc.do(http.MethodPost, items, store.ClientItemInput{Name: "窗簾", Quantity: 3, NeededBy: "2026-12-30"}, http.StatusCreated, &curtain)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", otherID), store.ClientItemInput{Name: "別案馬桶", Quantity: 1, NeededBy: "2026-12-13"}, http.StatusCreated, &foreign)
	tc.do(http.MethodPost, items, store.ClientItemInput{Name: "", Quantity: 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, items, store.ClientItemInput{Name: "燈", Quantity: 0}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, items, store.ClientItemInput{Name: "燈", Quantity: 1, Status: "lost"}, http.StatusBadRequest, nil)
	if lights.Status != store.ClientItemPending || lights.StatusBy != "" {
		t.Fatalf("created = %+v", lights)
	}

	var listed caseClientItems
	tc.do(http.MethodGet, items, nil, http.StatusOK, &listed)
	if len(listed.Items) != 3 || listed.Items[0].ID != fridge.ID || listed.ProgressToken != "" {
		t.Fatalf("listed = %+v", listed)
	}
	if len(listed.Trades) != 1 || listed.Trades[0] != (tradeStart{Trade: "水電", StartsOn: "2026-12-18"}) {
		t.Fatalf("trades = %+v", listed.Trades)
	}

	if summary := tc.listedCases()[caseID]; summary.ClientItemsDue != 2 || summary.ClientTodos != 2 || summary.OverdueClientTodos != 1 {
		t.Fatalf("case card counts = %+v", summary)
	}
	var waiting []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &waiting)
	if len(waiting) != 2 || waiting[0].Kind != todoClientItem || waiting[0].Title != "冰箱" || !waiting[0].Overdue || waiting[1].Title != "嵌燈" || waiting[1].Count != 12 {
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
			ClientItems []map[string]any `json:"clientItems"`
		} `json:"progress"`
	}
	if err := json.Unmarshal([]byte(body), &raw); err != nil {
		t.Fatal(err)
	}
	if len(raw.Progress.ClientItems) != 3 {
		t.Fatalf("client items = %+v", raw.Progress.ClientItems)
	}
	keys := []string{}
	for key := range raw.Progress.ClientItems[1] {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	if fmt.Sprint(keys) != "[dueSoon id name neededBy overdue quantity specNote status trade]" || raw.Progress.ClientItems[1]["dueSoon"] != true {
		t.Fatalf("client item = %+v", raw.Progress.ClientItems[1])
	}
	if strings.Contains(body, "別案馬桶") {
		t.Fatal("progress link shows another case's client item")
	}

	if view := client.shareView(link.Token); !slices.Equal(progressTodoKinds(view), []string{"client_item:冰箱", "client_item:嵌燈", "client_item:窗簾 ×3"}) {
		t.Fatalf("everything the client still has to buy belongs in the todos: %v", progressTodoKinds(view))
	}

	mark := func(id int64, status store.ClientItemStatus, want int) shareView {
		var view shareView
		client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/status", link.Token, id), store.ClientItemStatusInput{Status: status}, want, &view)
		return view
	}
	mark(foreign.ID, store.ClientItemBought, http.StatusNotFound)
	mark(lights.ID, store.ClientItemPending, http.StatusBadRequest)
	view := mark(lights.ID, store.ClientItemBought, http.StatusOK)
	if kinds := progressTodoKinds(view); !slices.Contains(kinds, "client_item:嵌燈") {
		t.Fatalf("bought but not delivered must stay in todos: %v", kinds)
	}
	view = mark(lights.ID, store.ClientItemDelivered, http.StatusOK)
	if kinds := progressTodoKinds(view); slices.Contains(kinds, "client_item:嵌燈") || !slices.Contains(kinds, "client_item:冰箱") {
		t.Fatalf("delivered item must leave todos: %v", kinds)
	}
	mark(lights.ID, store.ClientItemBought, http.StatusConflict)
	if kinds := progressTodoKinds(mark(curtain.ID, store.ClientItemBought, http.StatusOK)); slices.Contains(kinds, "client_item:窗簾 ×3") {
		t.Fatalf("bought long before the deadline is handled: %v", kinds)
	}

	tc.do(http.MethodGet, items, nil, http.StatusOK, &listed)
	delivered := listed.Items[len(listed.Items)-1]
	if delivered.ID != lights.ID || delivered.Status != store.ClientItemDelivered || delivered.StatusBy != store.ClientItemByClient || delivered.StatusAt == nil {
		t.Fatalf("client mark = %+v", delivered)
	}

	var reopened store.ClientItem
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d", lights.ID), store.ClientItemInput{Name: "嵌燈", Quantity: 10, NeededBy: "2026-12-16", Status: store.ClientItemPending}, http.StatusOK, &reopened)
	if reopened.Status != store.ClientItemPending || reopened.StatusBy != "" || reopened.StatusAt != nil || reopened.Quantity != 10 {
		t.Fatalf("designer override = %+v", reopened)
	}
	var renamed store.ClientItem
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d", fridge.ID), store.ClientItemInput{Name: "雙門冰箱", Quantity: 1, NeededBy: "2026-12-12", Status: store.ClientItemDelivered}, http.StatusOK, &renamed)
	if renamed.StatusBy != store.ClientItemByDesigner || renamed.Name != "雙門冰箱" {
		t.Fatalf("designer delivered = %+v", renamed)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/client-items/%d", curtain.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/client-items/%d", curtain.ID), nil, http.StatusNotFound, nil)
	if summary := tc.listedCases()[caseID]; summary.ClientItemsDue != 1 {
		t.Fatalf("case card after changes = %+v", summary)
	}
}

func TestFirstTradeStartsMergesTradeWrittenDifferently(t *testing.T) {
	t.Parallel()
	got := firstTradeStarts([]store.CrewAssignment{
		{CrewAssignmentInput: store.CrewAssignmentInput{Trade: "水電工程", StartsOn: "2026-12-20"}},
		{CrewAssignmentInput: store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-22"}},
		{CrewAssignmentInput: store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-18"}},
	})
	want := []tradeStart{{Trade: "水電工程", StartsOn: "2026-12-18"}, {Trade: "木作", StartsOn: "2026-12-22"}}
	if !slices.Equal(got, want) {
		t.Fatalf("trade starts = %+v, want %+v", got, want)
	}
}

func TestWhatTheClientBuysWaitsInTheTodosOnlyWhenThereIsSomethingToBuy(t *testing.T) {
	t.Parallel()
	pending := func(id int64, name string) store.ClientItem {
		return store.ClientItem{ID: id, Name: name, Quantity: 1, Status: store.ClientItemPending}
	}
	kept, sizeOnly, bought, chosen, choosing := pending(2, "舊冰箱"), pending(3, "洗衣機"), pending(4, "電視"), pending(5, "沙發"), pending(6, "地毯")
	kept.Trade, kept.Size.Plan = "水電", store.ClientItemKeep
	sizeOnly.NeedsSize = true
	bought.Status, bought.NeededBy = store.ClientItemBought, "2027-01-31"
	chosen.SelectionID, choosing.SelectionID = 11, 12
	sources := clientTodoSources{
		ClientItems: []store.ClientItem{pending(1, "窗簾"), kept, sizeOnly, bought, chosen, choosing},
		Selections:  []store.Selection{{ID: 11, Status: store.SelectionConfirmed}, {ID: 12, Status: store.SelectionDraft}},
	}
	todos := clientItemTodos("2026-12-13", sources)
	if len(todos) != 1 || !todos[0].ToBuy || todos[0].Title != "窗簾、沙發" || todos[0].DueOn != "" {
		t.Fatalf("todos = %+v", todos)
	}
	if waiting := waitingForClient(todos); len(waiting) != 0 {
		t.Errorf("the designer is told only near the deadline: %+v", waiting)
	}
	rug, lamp, mirror := pending(7, "地毯"), pending(8, "吊燈"), pending(9, "立鏡")
	rug.NeededBy, lamp.NeededBy, mirror.NeededBy = "2027-01-20", "2027-01-10", "2026-12-14"
	sources.ClientItems = append(sources.ClientItems, rug, lamp, mirror)
	todos = clientItemTodos("2026-12-13", sources)
	if len(todos) != 2 || todos[0].Title != "立鏡" || todos[0].ToBuy || todos[1].Title != "窗簾、沙發、地毯 等 4 樣" || todos[1].DueOn != "2027-01-10" {
		t.Fatalf("todos with deadlines = %+v", todos)
	}
}

func TestEditingAnItemKeepsWhatTheClientReportedMeanwhile(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	var item store.ClientItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "冰箱", Quantity: 1}, http.StatusCreated, &item)
	if item.Status != store.ClientItemPending || item.StatusBy != "" {
		t.Fatalf("created = %+v", item)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/status", link.Token, item.ID), store.ClientItemStatusInput{Status: store.ClientItemBought}, http.StatusOK, nil)
	reportedAt := *tc.clock
	*tc.clock = tc.clock.Add(time.Hour)

	tc.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d", item.ID), store.ClientItemInput{Name: "冰箱", Quantity: 1, SpecNote: "深度 70 cm 內"}, http.StatusOK, &item)

	if item.SpecNote != "深度 70 cm 內" || item.Status != store.ClientItemBought || item.StatusBy != store.ClientItemByClient || item.StatusAt == nil || !item.StatusAt.Equal(reportedAt) {
		t.Fatalf("after saving only the note = %+v", item)
	}
}
