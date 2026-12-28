package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type furnishingCase struct {
	selectionCase
	path string
}

func newFurnishingCase(t *testing.T) furnishingCase {
	t.Helper()
	sc := newOrderingCase(t)
	return furnishingCase{selectionCase: sc, path: fmt.Sprintf("/api/cases/%d/furnishings", sc.caseID)}
}

func (c furnishingCase) list() caseFurnishings {
	c.t.Helper()
	var view caseFurnishings
	c.do(http.MethodGet, c.path, nil, http.StatusOK, &view)
	return view
}

func (c furnishingCase) send(method, place string, input any) caseFurnishings {
	c.t.Helper()
	var view caseFurnishings
	c.do(method, c.path+place, input, http.StatusOK, &view)
	return view
}

func (c furnishingCase) placeOn(day string) {
	c.t.Helper()
	c.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/move-in/items/furniture", c.caseID), store.MoveInItemInput{Name: "家具進場", On: day}, http.StatusOK, nil)
}

func (c furnishingCase) clientItems() []store.ClientItem {
	c.t.Helper()
	var listed caseClientItems
	c.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-items", c.caseID), nil, http.StatusOK, &listed)
	return listed.Items
}

func rowOf(t *testing.T, view caseFurnishings, room, name string) store.Furnishing {
	t.Helper()
	for _, listed := range view.Rooms {
		for _, item := range listed.Items {
			if listed.Name == room && item.Name == name {
				return item
			}
		}
	}
	t.Fatalf("no %s in %s: %+v", name, room, view.Rooms)
	return store.Furnishing{}
}

func sofa(spec string, price int64) store.SelectionInput {
	return store.SelectionInput{Location: "客廳", Item: "沙發", Spec: spec, Trade: "軟裝", PriceDelta: delta(price)}
}

func TestFurnishingsReuseSelectionsClientItemsLightsAndOrders(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	c.placeOn("2027-02-20")
	c.measureRooms(c.caseID, store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400}, store.MeasurementInput{Name: "餐廳", LengthCm: 300, WidthCm: 300}, store.MeasurementInput{Name: "主臥", LengthCm: 400, WidthCm: 300})
	items := fmt.Sprintf("/api/cases/%d/client-items", c.caseID)
	c.addSelection(c.caseID, sofa("三人座 200 cm", 38000))
	c.addSelection(c.caseID, sofa("L 型 260 cm", 52000))
	c.addSelection(c.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
	c.addSelection(c.caseID, store.SelectionInput{Location: "客廳", Item: "展示架", Spec: "黑鐵"})
	c.do(http.MethodPost, items, store.ClientItemInput{Name: "主臥 床墊", Quantity: 1, SpecNote: "雙人加大", NeededBy: "2027-02-25", Status: store.ClientItemBought}, http.StatusCreated, nil)
	c.do(http.MethodPost, items, store.ClientItemInput{Name: "冰箱", Quantity: 1}, http.StatusCreated, nil)
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", c.caseID), store.MaterialOrderInput{Item: "餐廳 餐桌", Vendor: "木匠", Trade: "家具", ExpectedOn: "2027-02-10"}, http.StatusCreated, nil)
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/lights", c.caseID), store.LightsInput{Lights: []store.LightSpec{{Space: "餐廳", Kind: "吊燈", Quantity: 2}, {Space: "客廳", Kind: "崁燈", Quantity: 8}}}, http.StatusOK, nil)

	view := c.list()
	if view.Placement.On != "2027-02-20" || !view.Placement.Fixed || view.CaseName == "" {
		t.Fatalf("placement = %+v", view.Placement)
	}
	if len(view.Rooms) != 3 || view.Rooms[0].Name != "客廳" || view.Rooms[1].Name != "餐廳" || view.Rooms[2].Name != "主臥" {
		t.Fatalf("rooms = %+v", view.Rooms)
	}
	chosen := rowOf(t, view, "客廳", "沙發")
	if chosen.State != store.FurnishingUnasked || chosen.Options != 2 || chosen.Price == nil || *chosen.Price != (store.FurnishingPrice{Min: 38000, Max: 52000}) || !chosen.Blocks || chosen.ClientBuys {
		t.Fatalf("sofa = %+v", chosen)
	}
	mattress := rowOf(t, view, "主臥", "床墊")
	if mattress.State != store.FurnishingBought || !mattress.ClientBuys || !mattress.Late || !mattress.Blocks || mattress.Spec != "雙人加大" {
		t.Fatalf("mattress = %+v", mattress)
	}
	table := rowOf(t, view, "餐廳", "餐桌")
	if table.State != store.FurnishingOrdered || table.Blocks || table.ExpectedOn != "2027-02-10" {
		t.Fatalf("table = %+v", table)
	}
	if len(view.Lamps) != 1 || view.Lamps[0] != (store.FurnishingLamp{Space: "餐廳", Name: "吊燈", Quantity: 2}) {
		t.Fatalf("lamps = %+v", view.Lamps)
	}
	if len(view.Others) != 1 || view.Others[0].Item != "展示架" || len(view.Others[0].SelectionIDs) != 1 {
		t.Fatalf("others = %+v", view.Others)
	}

	view = c.send(http.MethodPost, "", store.FurnishingsAddInput{Space: "餐廳", Names: []string{"吊燈"}})
	if lamp := rowOf(t, view, "餐廳", "吊燈"); lamp.State != store.FurnishingIdea || lamp.Light == nil || lamp.Light.Quantity != 2 || len(view.Lamps) != 0 {
		t.Fatalf("lamp = %+v, left %+v", lamp, view.Lamps)
	}
	var overview store.DesignOverview
	c.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", c.caseID), nil, http.StatusOK, &overview)
	if overview.Furnishings != (store.FurnishingCount{Total: 4, NeedsStyle: 2}) {
		t.Fatalf("overview = %+v", overview.Furnishings)
	}
}

func TestAWishedFurnishingGivesWayToItsOptionsAndComesBackWithoutThem(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	view := c.send(http.MethodPost, "", store.FurnishingsAddInput{Space: "客廳", Names: []string{"沙發", " 沙發 ", "手作陶盤"}})
	if len(view.Rooms) != 1 || len(view.Rooms[0].Items) != 2 {
		t.Fatalf("rooms = %+v", view.Rooms)
	}
	view = c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "客廳", Name: "沙發"}, Budget: 60000})
	if row := rowOf(t, view, "客廳", "沙發"); row.State != store.FurnishingIdea || row.Budget != 60000 || row.Price != nil {
		t.Fatalf("wish = %+v", row)
	}
	option := c.addSelection(c.caseID, sofa("三人座", 52000))
	pot := c.addSelection(c.caseID, store.SelectionInput{Location: "客廳", Item: "手作陶盤", Spec: "白釉"})
	view = c.list()
	if row := rowOf(t, view, "客廳", "沙發"); row.State != store.FurnishingUnasked || row.Budget != 60000 || row.SelectionID != option.ID {
		t.Fatalf("with an option = %+v", row)
	}
	if row := rowOf(t, view, "客廳", "手作陶盤"); row.SelectionID != pot.ID || len(view.Rooms[0].Items) != 2 {
		t.Fatalf("a name only the plan knows = %+v", view.Rooms)
	}
	c.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", option.ID), nil, http.StatusNoContent, nil)
	if row := rowOf(t, c.list(), "客廳", "沙發"); row.State != store.FurnishingIdea || row.Budget != 60000 {
		t.Fatalf("after deleting the option = %+v", row)
	}
	view = c.send(http.MethodPost, "/drop", store.FurnishingRef{Space: "客廳", Name: "沙發"})
	if len(view.Rooms[0].Items) != 1 {
		t.Fatalf("after dropping = %+v", view.Rooms)
	}
	for _, bad := range []any{store.FurnishingsAddInput{Space: "客廳"}, store.FurnishingsAddInput{Names: []string{""}}} {
		c.do(http.MethodPost, c.path, bad, http.StatusBadRequest, nil)
	}
	c.do(http.MethodPut, c.path, store.FurnishingInput{FurnishingRef: store.FurnishingRef{Name: "沙發"}, Budget: -1}, http.StatusBadRequest, nil)
	c.do(http.MethodGet, "/api/cases/999999/furnishings", nil, http.StatusNotFound, nil)
	c.anonymous().do(http.MethodGet, c.path, nil, http.StatusUnauthorized, nil)
}

func TestWhatTheClientBuysIsNeverOrderedOrBilledByTheStudio(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	c.placeOn("2027-02-20")
	option := c.addSelection(c.caseID, sofa("三人座", 52000))
	c.addSelection(c.caseID, sofa("L 型", 68000))
	ref := store.FurnishingRef{Space: "客廳", Name: "沙發", SelectionID: option.ID}
	view := c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: ref, ClientBuys: true, Budget: 60000})
	row := rowOf(t, view, "客廳", "沙發")
	if !row.ClientBuys || row.ItemID == 0 || row.Budget != 60000 || row.State != store.FurnishingUnasked {
		t.Fatalf("row = %+v", row)
	}
	c.do(http.MethodPut, c.path, store.FurnishingInput{FurnishingRef: ref, ClientBuys: true}, http.StatusConflict, nil)

	status, body := c.anonymous().shareGet("/api/share/" + c.link)
	if status != http.StatusOK || !strings.Contains(body, `"clientBuys":true`) || strings.Contains(body, "60000") {
		t.Fatalf("client sees %d %s", status, body)
	}
	*c.clock = c.clock.Add(time.Minute)
	c.answer(http.StatusOK, confirmRequest{Choices: []int64{option.ID}})
	if orders := c.selectionOrders(); len(orders.ToOrder) != 0 {
		t.Fatalf("to order = %+v", orders.ToOrder)
	}
	c.order(http.StatusConflict, store.SelectionOrdersInput{Orders: []store.SelectionOrderInput{{SelectionID: option.ID}}})
	c.toChangeOrder(http.StatusConflict, option.ID)
	if summary := c.caseSummary(); summary.SelectionsToPrice != 0 || len(summary.SelectionsToOrder) != 0 {
		t.Fatalf("summary = %+v", summary)
	}

	if items := c.clientItems(); len(items) != 1 || items[0].Name != "客廳 沙發" || items[0].NeededBy != "2027-02-20" || items[0].ChosenSpec != "三人座" {
		t.Fatalf("client items = %+v", items)
	}
	progress := c.progressLink(c.caseID)
	status, body = c.anonymous().shareGet("/api/share/" + progress)
	if status != http.StatusOK || !strings.Contains(body, "客廳 沙發") || !strings.Contains(body, `"specNote":"三人座"`) || strings.Contains(body, "60000") {
		t.Fatalf("progress = %d %s", status, body)
	}
	row = rowOf(t, c.list(), "客廳", "沙發")
	if row.State != store.FurnishingToBuy || row.NeededBy != "2027-02-20" || row.Late || !row.Blocks {
		t.Fatalf("after the choice = %+v", row)
	}

	c.placeOn("2027-02-10")
	if row = rowOf(t, c.list(), "客廳", "沙發"); !row.Late {
		t.Fatalf("an earlier placement day = %+v", row)
	}
	if row = rowOf(t, c.send(http.MethodPost, "/due", nil), "客廳", "沙發"); row.Late || row.NeededBy != "2027-02-10" {
		t.Fatalf("after telling the client = %+v", row)
	}

	ref.ItemID = row.ItemID
	view = c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: ref, Budget: 60000})
	if row = rowOf(t, view, "客廳", "沙發"); row.ClientBuys || row.State != store.FurnishingToOrder || row.Budget != 60000 {
		t.Fatalf("back to the studio = %+v", row)
	}
	if orders := c.selectionOrders(); len(orders.ToOrder) != 1 || len(c.clientItems()) != 0 {
		t.Fatalf("to order = %+v", orders.ToOrder)
	}
	if summary := c.caseSummary(); summary.SelectionsToPrice != 1 {
		t.Fatalf("the difference is owed again: %d", summary.SelectionsToPrice)
	}
	c.toChangeOrder(http.StatusOK, option.ID)
	c.do(http.MethodPut, c.path, store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "客廳", Name: "沙發", SelectionID: option.ID}, ClientBuys: true}, http.StatusConflict, nil)
}

func TestTheClientsPurchaseFollowsTheOptionsLeftAndStaysOnceBought(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	first := c.addSelection(c.caseID, sofa("三人座", 52000))
	c.addSelection(c.caseID, sofa("L 型", 68000))
	ref := store.FurnishingRef{Space: "客廳", Name: "沙發", SelectionID: first.ID}
	c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: ref, ClientBuys: true})
	c.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", first.ID), nil, http.StatusNoContent, nil)
	row := rowOf(t, c.list(), "客廳", "沙發")
	if !row.ClientBuys || row.Spec != "L 型" {
		t.Fatalf("after deleting one option = %+v", row)
	}
	item := c.clientItems()[0]
	c.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d", item.ID), store.ClientItemInput{Name: item.Name, Quantity: 1, Status: store.ClientItemBought}, http.StatusOK, nil)
	c.do(http.MethodPut, c.path, store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "客廳", Name: "沙發", SelectionID: row.SelectionID, ItemID: item.ID}}, http.StatusConflict, nil)
	c.do(http.MethodPost, c.path+"/drop", store.FurnishingRef{Space: "客廳", Name: "沙發", ItemID: item.ID}, http.StatusConflict, nil)
}

func TestAnOlderFormKeepsTheBudgetOfAClientItem(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	view := c.send(http.MethodPost, "", store.FurnishingsAddInput{Space: "主臥", Names: []string{"窗簾"}, ClientBuys: true})
	row := rowOf(t, view, "主臥", "窗簾")
	c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "主臥", Name: "窗簾", ItemID: row.ItemID}, ClientBuys: true, Budget: 18000})
	raw := json.RawMessage(`{"name":"主臥 窗簾","quantity":2,"specNote":"","neededBy":"","trade":"","status":"pending","needsSize":false}`)
	c.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d", row.ItemID), raw, http.StatusOK, nil)
	if row = rowOf(t, c.list(), "主臥", "窗簾"); row.Budget != 18000 || row.Quantity != 2 {
		t.Fatalf("row = %+v", row)
	}
}

func TestOptionsOverTheBudgetAreNamedUntilTheClientTurnsThemDown(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	c.addSelection(c.caseID, sofa("三人座", 38000))
	dear := c.addSelection(c.caseID, sofa("L 型", 52000))
	chair := c.addSelection(c.caseID, store.SelectionInput{Location: "客廳", Item: "單椅", Spec: "藤編", Trade: "軟裝", PriceDelta: delta(9000)})
	row := rowOf(t, c.list(), "客廳", "沙發")
	if row.Over != nil {
		t.Fatalf("over without a budget = %+v", row.Over)
	}
	budgeted := func(row store.Furnishing, budget int64) store.Furnishing {
		ref := store.FurnishingRef{Space: row.Space, Name: row.Name, SelectionID: row.SelectionID}
		return rowOf(t, c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: ref, Budget: budget}), "客廳", row.Name)
	}
	if row = budgeted(row, 40000); len(row.Over) != 1 || row.Over[0] != (store.FurnishingOver{Spec: "L 型", By: 12000}) {
		t.Fatalf("over = %+v", row.Over)
	}
	if row = budgeted(rowOf(t, c.list(), "客廳", "單椅"), 9000); row.Over != nil {
		t.Fatalf("exactly the budget = %+v", row.Over)
	}
	if row = budgeted(row, 5000); len(row.Over) != 1 {
		t.Fatalf("chair = %+v", row.Over)
	}
	*c.clock = c.clock.Add(time.Minute)
	c.answer(http.StatusOK, confirmRequest{Choices: []int64{dear.ID}, Replies: []store.SelectionReply{{SelectionID: chair.ID, None: true, Comment: "太硬了"}}})
	view := c.list()
	if row = rowOf(t, view, "客廳", "沙發"); row.State != store.FurnishingToOrder || len(row.Over) != 1 {
		t.Fatalf("chosen = %+v", row)
	}
	if row = rowOf(t, view, "客廳", "單椅"); row.State != store.FurnishingAgain || row.Over != nil {
		t.Fatalf("turned down = %+v", row)
	}
	for _, link := range []string{c.link, c.progressLink(c.caseID)} {
		if status, body := c.anonymous().shareGet("/api/share/" + link); status != http.StatusOK || strings.Contains(body, "overBudget") || strings.Contains(body, "40000") {
			t.Fatalf("client sees %d %s", status, body)
		}
	}
}
