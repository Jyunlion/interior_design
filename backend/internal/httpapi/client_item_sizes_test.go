package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) askedSizes(caseID int64, names ...string) []store.ClientItem {
	tc.t.Helper()
	var items []store.ClientItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items/ask-sizes", caseID), store.ClientItemsAskInput{Names: names}, http.StatusOK, &items)
	asked := []store.ClientItem{}
	for _, name := range names {
		for _, item := range items {
			if item.Name == name {
				asked = append(asked, item)
			}
		}
	}
	return asked
}

func (tc *testClient) markSizesUsed(caseID int64, used bool, want int, items ...store.SeenClientItemSize) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items/sizes-used", caseID), store.ClientItemSizesUsedInput{Items: items, Used: used}, want, nil)
}

func (tc *testClient) clientItem(caseID, id int64) store.ClientItem {
	tc.t.Helper()
	var listed caseClientItems
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-items", caseID), nil, http.StatusOK, &listed)
	index := slices.IndexFunc(listed.Items, func(item store.ClientItem) bool { return item.ID == id })
	if index < 0 {
		tc.t.Fatalf("client item %d is not listed", id)
	}
	return listed.Items[index]
}

func fridgeSpec() store.ClientItemSpec {
	return store.ClientItemSpec{Plan: store.ClientItemKeep, BrandModel: "國際牌 NR-D611", WidthMm: 685, DepthMm: 700, HeightMm: 1800, Voltage: store.ClientItemVoltage110}
}

func (tc *testClient) sizesTodo(caseID int64) *designerClientTodo {
	tc.t.Helper()
	var waiting []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &waiting)
	for i := range waiting {
		if waiting[i].Kind == todoItemSizes {
			return &waiting[i]
		}
	}
	return nil
}

func TestClientFillsItemSizesOneAtATime(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	var dated store.ClientItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "冰箱", Quantity: 1, NeededBy: "2027-01-20"}, http.StatusCreated, &dated)
	asked := tc.askedSizes(caseID, "冰箱", "床", "床")
	fridge, bed := asked[0], asked[1]
	if fridge.ID != dated.ID || fridge.NeededBy == "" || len(fridge.Size.Gaps) != 4 {
		t.Fatalf("asking about an item already listed must extend it: %+v", fridge)
	}
	if again := tc.askedSizes(caseID, "床"); len(again) != 1 || again[0].ID != bed.ID {
		t.Fatalf("asking twice = %+v", again)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items/ask-sizes", caseID), store.ClientItemsAskInput{Names: []string{" "}}, http.StatusBadRequest, nil)

	token := tc.progressToken(caseID)
	client := tc.anonymous()
	size := func(id int64, input store.ClientItemSizeReplyInput, want int) shareView {
		var view shareView
		client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/size", token, id), input, want, &view)
		return view
	}
	view := client.shareView(token)
	if todos := progressTodoKinds(view); !slices.Contains(todos, "item_sizes:家電家具尺寸") || view.Progress.ClientItems[0].SizeOnly || !view.Progress.ClientItems[1].SizeOnly {
		t.Fatalf("client page = %v %+v", todos, view.Progress.ClientItems)
	}
	_, body := client.shareGet("/api/share/" + token)
	for _, designerOnly := range []string{"sizesToReview", "sizeAskedAt", `"changed"`, `"by"`, "needsSize", "remindCount"} {
		if strings.Contains(body, designerOnly) {
			t.Errorf("client page exposes %s", designerOnly)
		}
	}
	if todo := tc.sizesTodo(caseID); todo == nil || todo.Count != 2 || !todo.Unsent || todo.Token != token {
		t.Fatalf("before the designer sends the question = %+v", todo)
	}

	spec := fridgeSpec()
	spec.HeightMm = 0
	view = size(fridge.ID, store.ClientItemSizeReplyInput{ClientItemSpec: spec}, http.StatusOK)
	if gaps := view.Progress.ClientItems[0].Size.Gaps; len(gaps) != 1 || gaps[0] != "height" {
		t.Fatalf("partly filled gaps = %v", gaps)
	}
	size(fridge.ID, store.ClientItemSizeReplyInput{ClientItemSpec: fridgeSpec()}, http.StatusConflict)
	view = size(fridge.ID, store.ClientItemSizeReplyInput{ClientItemSpec: fridgeSpec(), Seen: 1}, http.StatusOK)
	left := func(view shareView) int {
		for _, todo := range view.Progress.Todos {
			if todo.Kind == todoItemSizes {
				return todo.Count
			}
		}
		return 0
	}
	if left(view) != 1 || tc.sizesTodo(caseID).Count != 1 {
		t.Fatal("both pages must count the same missing item")
	}
	view = size(bed.ID, store.ClientItemSizeReplyInput{ClientItemSpec: store.ClientItemSpec{Plan: store.ClientItemUndecided, WidthMm: 1520, DepthMm: 1880, HeightMm: 1000}}, http.StatusOK)
	if gaps := tc.clientItem(caseID, bed.ID).Size.Gaps; len(gaps) != 1 || gaps[0] != "plan" {
		t.Fatalf("an undecided item is still missing: %v", gaps)
	}
	if left(view) != 0 || tc.sizesTodo(caseID) != nil {
		t.Fatal("undecided is an answer, so the client has nothing left to do")
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items/sizes-asked", caseID), nil, http.StatusConflict, nil)

	for name, input := range map[string]store.ClientItemSpec{
		"mm typed as cm": {HeightMm: 18000}, "negative": {WidthMm: -10}, "too small": {WidthMm: 5}, "plan": {Plan: "lost"}, "voltage": {Voltage: "380"}, "brand": {BrandModel: strings.Repeat("牌", 61)},
	} {
		t.Log(name)
		size(fridge.ID, store.ClientItemSizeReplyInput{ClientItemSpec: input, Seen: 2}, http.StatusBadRequest)
	}
	foreign := tc.askedSizes(tc.newCase("李宅"), "冰箱")[0]
	size(foreign.ID, store.ClientItemSizeReplyInput{ClientItemSpec: fridgeSpec()}, http.StatusNotFound)
}

func TestChangingASizeAlreadyUsedIsFlaggedToTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	asked := tc.askedSizes(caseID, "冰箱", "電視")
	fridge, tv := asked[0], asked[1]
	path := fmt.Sprintf("/api/client-items/%d/size", fridge.ID)
	tc.markSizesUsed(caseID, true, http.StatusConflict, store.SeenClientItemSize{ID: tv.ID})
	tc.do(http.MethodPut, path, store.ClientItemSizeInput{ClientItemSpec: fridgeSpec()}, http.StatusOK, nil)
	tc.markSizesUsed(caseID, true, http.StatusConflict, store.SeenClientItemSize{ID: fridge.ID})
	tc.markSizesUsed(caseID, true, http.StatusOK, store.SeenClientItemSize{ID: fridge.ID, Seen: 1})

	token := tc.progressToken(caseID)
	client := tc.anonymous()
	reply := func(spec store.ClientItemSpec, seen int) shareView {
		var view shareView
		client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/size", token, fridge.ID), store.ClientItemSizeReplyInput{ClientItemSpec: spec, Seen: seen}, http.StatusOK, &view)
		return view
	}
	wider := fridgeSpec()
	wider.WidthMm = 910
	if view := reply(wider, 1); !view.Progress.ClientItems[0].Size.Used || view.Progress.ClientItems[0].Size.WidthMm != 910 {
		t.Fatalf("client sees = %+v", view.Progress.ClientItems[0].Size)
	}
	item := tc.clientItem(caseID, fridge.ID)
	if !item.Size.Changed || item.Size.Used.WidthMm != 685 || item.Size.WidthMm != 910 || tc.listedCases()[caseID].SizesToReview != 1 {
		t.Fatalf("designer must see the change: %+v", item.Size)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityItemSizesFilled || activity[0].Title != "冰箱的尺寸" || activity[0].Detail != "已用在圖上的有改：冰箱" {
		t.Fatalf("activity = %+v", activity)
	}
	reply(fridgeSpec(), 2)
	if tc.clientItem(caseID, fridge.ID).Size.Changed || tc.listedCases()[caseID].SizesToReview != 0 {
		t.Fatal("changing back to the used size clears the flag")
	}
	reply(wider, 3)
	tc.markSizesUsed(caseID, true, http.StatusOK, store.SeenClientItemSize{ID: fridge.ID, Seen: 4})
	if item := tc.clientItem(caseID, fridge.ID); item.Size.Changed || item.Size.Used.WidthMm != 910 {
		t.Fatalf("accepting the new size = %+v", item.Size)
	}
	tc.markSizesUsed(caseID, false, http.StatusOK, store.SeenClientItemSize{ID: fridge.ID, Seen: 4})
	if tc.clientItem(caseID, fridge.ID).Size.Used != nil {
		t.Fatal("the size is still marked as used")
	}
}

func TestSizeRemindersFollowTheSentQuestion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	sent := fmt.Sprintf("/api/cases/%d/client-items/sizes-asked", caseID)
	tc.do(http.MethodPost, sent, nil, http.StatusConflict, nil)
	fridge := tc.askedSizes(caseID, "冰箱")[0]
	tc.progressToken(caseID)
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 1 || summary.ClientTodos != 0 {
		t.Fatalf("before sending = %+v", summary)
	}
	tc.do(http.MethodPost, sent, nil, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 0 || summary.ClientTodos != 1 || summary.ClientRemindsDue != 0 {
		t.Fatalf("just sent = %+v", summary)
	}
	*tc.clock = tc.clock.AddDate(0, 0, 3)
	if summary := tc.listedCases()[caseID]; summary.ClientRemindsDue != 1 {
		t.Fatalf("three days later = %+v", summary)
	}
	tc.do(http.MethodPost, sent, nil, http.StatusOK, nil)
	if todo := tc.sizesTodo(caseID); todo.RemindCount != 1 || todo.WaitingDays != 3 || tc.listedCases()[caseID].ClientRemindsDue != 0 {
		t.Fatalf("reminded = %+v", todo)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	tc.askedSizes(caseID, "洗碗機")
	if todo := tc.sizesTodo(caseID); !todo.Unsent || todo.Count != 2 {
		t.Fatalf("a new question is not sent yet: %+v", todo)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d", fridge.ID), store.ClientItemInput{Name: "冰箱", Quantity: 1}, http.StatusOK, nil)
	if todo := tc.sizesTodo(caseID); todo.Count != 1 {
		t.Fatalf("an item no longer asked about still counts: %+v", todo)
	}
	tc.acceptCase(caseID)
	if tc.sizesTodo(caseID) != nil || len(tc.anonymous().shareView(tc.progressToken(caseID)).Progress.ClientItems) != 1 {
		t.Fatal("an accepted case still asks for sizes")
	}
}

func TestLabelPhotoBelongsToOneClientItem(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	asked := tc.askedSizes(caseID, "冰箱", "洗衣機")
	token := tc.progressToken(caseID)
	client := tc.anonymous()
	first, second := uploadedPhotoID(client, "/api/share/"+token+"/photos"), uploadedPhotoID(client, "/api/share/"+token+"/photos")
	save := func(id int64, seen, want int, photos ...int64) {
		client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/size", token, id), store.ClientItemSizeReplyInput{PhotoIDs: photos, Seen: seen}, want, nil)
	}
	save(asked[0].ID, 0, http.StatusBadRequest, first, second)
	save(asked[0].ID, 0, http.StatusOK, first)
	save(asked[1].ID, 0, http.StatusBadRequest, first)
	save(asked[0].ID, 1, http.StatusOK, first)
	save(asked[0].ID, 2, http.StatusOK, second)
	if photos := tc.clientItem(caseID, asked[0].ID).Size.PhotoIDs; !slices.Equal(photos, []int64{second}) {
		t.Fatalf("label photo = %v", photos)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/client-items/%d", asked[0].ID), nil, http.StatusNoContent, nil)
	save(asked[1].ID, 0, http.StatusOK, second)
}
