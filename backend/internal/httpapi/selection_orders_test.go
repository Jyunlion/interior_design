package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func newOrderingCase(t *testing.T) selectionCase {
	t.Helper()
	sc := newSelectionCase(t)
	*sc.clock = time.Date(2026, 12, 21, 2, 0, 0, 0, time.UTC)
	sc.login()
	return sc
}

func (sc selectionCase) selectionOrders() store.SelectionOrders {
	sc.t.Helper()
	var orders store.SelectionOrders
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-orders", sc.caseID), nil, http.StatusOK, &orders)
	return orders
}

func (sc selectionCase) order(want int, input store.SelectionOrdersInput) []store.MaterialOrder {
	sc.t.Helper()
	var created createdSelectionOrders
	var out any
	if want == http.StatusCreated {
		out = &created
	}
	sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-orders", sc.caseID), input, want, out)
	return created.Orders
}

func (sc selectionCase) materialOrders() []store.MaterialOrder {
	sc.t.Helper()
	var listed caseMaterialOrders
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/material-orders", sc.caseID), nil, http.StatusOK, &listed)
	return listed.Orders
}

func orderOf(id int64) store.SelectionOrdersInput {
	return store.SelectionOrdersInput{Orders: []store.SelectionOrderInput{{SelectionID: id}}}
}

func selectionIDsOf(orders []store.SelectionToOrder) []int64 {
	ids := make([]int64, len(orders))
	for i, order := range orders {
		ids[i] = order.SelectionID
	}
	return ids
}

func TestConfirmedSelectionsAreListedForOrderingWithVendorAndLatestDay(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	sc.newMaterial(store.MaterialInput{Trade: "泥作", Name: "霧面灰磚", Spec: "冠軍 60x60", Vendor: "大同建材", LeadDays: 14})
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2027-01-20", EndsOn: "2027-01-25"})
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作工程", StartsOn: "2027-01-10", EndsOn: "2027-01-12"})
	lamp := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "主燈", Spec: "吸頂燈", Trade: "水電"})
	sill := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "門檻", Spec: "人造石", Trade: "泥作", PriceDelta: delta(800)})
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰磚 冠軍 60×60"})
	waiting := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "白"})
	if listed := sc.selectionOrders(); len(listed.ToOrder) != 0 {
		t.Fatalf("nothing is confirmed yet: %+v", listed)
	}
	sc.confirmSelections(sc.caseID, lamp.ID, sill.ID, tile.ID)

	listed := sc.selectionOrders().ToOrder
	if got := selectionIDsOf(listed); !slices.Equal(got, []int64{tile.ID, sill.ID, lamp.ID}) || slices.Contains(got, waiting.ID) {
		t.Fatalf("order = %v", got)
	}
	want := store.SelectionToOrder{SelectionID: tile.ID, Location: "客浴", Item: "地磚", Spec: "霧面灰磚 冠軍 60×60", Trade: "泥作", Vendor: "大同建材", LeadDays: 14, CrewStartsOn: "2027-01-11", OrderBy: "2026-12-28"}
	if listed[0] != want {
		t.Fatalf("tile = %+v, want %+v", listed[0], want)
	}
	if !listed[1].PriceUnsigned || listed[1].OrderBy != "" || listed[1].CrewStartsOn != "2027-01-11" || listed[2].PriceUnsigned || listed[2].CrewStartsOn != "" {
		t.Fatalf("others = %+v", listed[1:])
	}

	var material store.Material
	leadDays := func(id int64) string { return fmt.Sprintf("/api/selections/%d/lead-days", id) }
	sc.do(http.MethodPut, leadDays(sill.ID), store.SelectionLeadDaysInput{LeadDays: 0}, http.StatusBadRequest, nil)
	sc.do(http.MethodPut, leadDays(sill.ID), store.SelectionLeadDaysInput{LeadDays: 366}, http.StatusBadRequest, nil)
	sc.do(http.MethodPut, leadDays(sill.ID), store.SelectionLeadDaysInput{LeadDays: 20, Vendor: "石材行"}, http.StatusOK, &material)
	if material.LeadDays != 20 || material.Vendor != "石材行" || material.Name != "門檻" || material.Spec != "人造石" {
		t.Fatalf("saved material = %+v", material)
	}
	sc.do(http.MethodPut, leadDays(tile.ID), store.SelectionLeadDaysInput{LeadDays: 10, Vendor: "別家"}, http.StatusOK, &material)
	if material.LeadDays != 10 || material.Vendor != "大同建材" || len(sc.listMaterials()) != 2 {
		t.Fatalf("updated material = %+v", material)
	}
	if listed = sc.selectionOrders().ToOrder; listed[0].SelectionID != sill.ID || listed[0].OrderBy != "2026-12-22" || listed[1].OrderBy != "2027-01-01" {
		t.Fatalf("after filling lead days = %+v", listed)
	}
}

func TestOrderingSelectionsTwiceCreatesThemOnce(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
	paint := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "乳膠漆", Spec: "白", Trade: "油漆"})
	sc.order(http.StatusConflict, orderOf(tile.ID))
	sc.confirmSelections(sc.caseID)
	sc.order(http.StatusBadRequest, store.SelectionOrdersInput{})
	sc.order(http.StatusNotFound, orderOf(999999))
	input := store.SelectionOrdersInput{Orders: []store.SelectionOrderInput{{SelectionID: tile.ID, Vendor: " 大同建材 ", Note: "客浴、40 箱"}}, CrewSupplied: []int64{paint.ID}}

	sc.useProductionPool()
	var taps sync.WaitGroup
	for range 4 {
		taps.Go(func() { sc.order(http.StatusCreated, input) })
	}
	taps.Wait()
	orders := sc.materialOrders()
	if len(orders) != 1 {
		t.Fatalf("orders = %+v", orders)
	}
	created := orders[0]
	if created.Item != "地磚 霧面灰" || created.Vendor != "大同建材" || created.Note != "客浴、40 箱" || created.Trade != "泥作" || created.OrderedOn != "2026-12-21" || created.ExpectedOn != "" ||
		created.SelectionID == nil || *created.SelectionID != tile.ID || created.SelectionState != "" {
		t.Fatalf("order = %+v", created)
	}
	listed := sc.selectionOrders()
	if len(listed.ToOrder) != 0 || !slices.Equal(selectionIDsOf(listed.CrewSupplied), []int64{paint.ID}) {
		t.Fatalf("left to order = %+v", listed)
	}

	supplied := fmt.Sprintf("/api/cases/%d/selection-crew-supplied", sc.caseID)
	sc.do(http.MethodPut, supplied, store.SelectionCrewSuppliedInput{SelectionIDs: []int64{paint.ID}}, http.StatusNoContent, nil)
	if listed = sc.selectionOrders(); len(listed.CrewSupplied) != 0 || !slices.Equal(selectionIDsOf(listed.ToOrder), []int64{paint.ID}) {
		t.Fatalf("after undoing 師傅自備 = %+v", listed)
	}
	sc.do(http.MethodDelete, fmt.Sprintf("/api/material-orders/%d", created.ID), nil, http.StatusNoContent, nil)
	if listed = sc.selectionOrders(); len(listed.ToOrder) != 2 {
		t.Fatalf("a deleted order must be asked for again: %+v", listed)
	}
}

func TestOrdersShowWhenTheClientChangesTheirMind(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	pick := func(spec string) store.Selection {
		*sc.clock = sc.clock.Add(time.Minute)
		return sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: spec, Trade: "泥作"})
	}
	grey := pick("霧面灰")
	sc.confirmSelections(sc.caseID)
	sc.order(http.StatusCreated, orderOf(grey.ID))

	white := pick("亮面白")
	if order := sc.materialOrders()[0]; order.SelectionState != store.OrderSelectionReopened || len(sc.selectionOrders().ToOrder) != 0 {
		t.Fatalf("reopened order = %+v", order)
	}
	sc.order(http.StatusCreated, orderOf(grey.ID))
	if orders := sc.materialOrders(); len(orders) != 1 {
		t.Fatalf("orders = %+v", orders)
	}
	sc.answer(http.StatusOK, confirmRequest{Replies: []store.SelectionReply{{SelectionID: white.ID, None: true}}})
	if order := sc.materialOrders()[0]; order.SelectionState != store.OrderSelectionReopened {
		t.Fatalf("order after 都不喜歡 = %+v", order)
	}
	black := pick("黑")
	*sc.clock = sc.clock.Add(time.Minute)
	sc.confirmSelections(sc.caseID)
	order := sc.materialOrders()[0]
	if order.SelectionState != store.OrderSelectionChanged || order.SelectionNow != "黑" {
		t.Fatalf("changed order = %+v", order)
	}
	var overview openMaterialOrders
	sc.do(http.MethodGet, "/api/material-orders", nil, http.StatusOK, &overview)
	if len(overview.Orders) != 1 || overview.Orders[0].SelectionState != store.OrderSelectionChanged {
		t.Fatalf("overview = %+v", overview)
	}
	listed := sc.selectionOrders().ToOrder
	if len(listed) != 1 || listed[0].SelectionID != black.ID || listed[0].PreviouslyItem != "地磚 霧面灰" {
		t.Fatalf("the new choice must be ordered: %+v", listed)
	}

	path := fmt.Sprintf("/api/material-orders/%d", order.ID)
	other := sc.newCase("李宅")
	foreign := sc.addSelection(other, store.SelectionInput{Item: "地磚", Spec: "別案"})
	sc.do(http.MethodPut, path, store.MaterialOrderInput{Item: "地磚 黑", SelectionID: &foreign.ID}, http.StatusBadRequest, nil)
	sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", sc.caseID), store.MaterialOrderInput{Item: "地磚", SelectionID: &foreign.ID}, http.StatusBadRequest, nil)
	sc.do(http.MethodPut, path, store.MaterialOrderInput{Item: "地磚 黑", SelectionID: &black.ID}, http.StatusOK, nil)
	if order = sc.materialOrders()[0]; order.SelectionState != "" || len(sc.selectionOrders().ToOrder) != 0 {
		t.Fatalf("order moved to the new choice = %+v", order)
	}
}

func TestCrewSuppliedStaysWhenTheClientPicksAnotherOption(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	first := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "乳膠漆", Spec: "白", Trade: "油漆"})
	sc.confirmSelections(sc.caseID)
	sc.order(http.StatusCreated, store.SelectionOrdersInput{CrewSupplied: []int64{first.ID}})
	*sc.clock = sc.clock.Add(time.Minute)
	second := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "乳膠漆", Spec: "米", Trade: "油漆"})
	sc.confirmSelections(sc.caseID)
	if listed := sc.selectionOrders(); len(listed.ToOrder) != 0 || !slices.Equal(selectionIDsOf(listed.CrewSupplied), []int64{second.ID}) {
		t.Fatalf("crew supplied = %+v", listed)
	}
	sc.order(http.StatusCreated, orderOf(second.ID))
	sc.do(http.MethodDelete, fmt.Sprintf("/api/material-orders/%d", sc.materialOrders()[0].ID), nil, http.StatusNoContent, nil)
	if listed := sc.selectionOrders(); len(listed.CrewSupplied) != 0 || len(listed.ToOrder) != 1 {
		t.Fatalf("ordering it yourself clears 師傅自備: %+v", listed)
	}
}

func TestSummaryWarnsAboutSelectionsThatMustBeOrderedSoon(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	sc.newMaterial(store.MaterialInput{Name: "地磚", Spec: "霧面灰", LeadDays: 14})
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
	lamp := sc.addSelection(sc.caseID, store.SelectionInput{Item: "主燈", Spec: "吸頂燈", Trade: "水電"})
	sc.confirmSelections(sc.caseID)
	due := func() string {
		listed := sc.listedCases()[sc.caseID].SelectionsToOrder
		if detail := sc.caseSummary().SelectionsToOrder; fmt.Sprint(detail) != fmt.Sprint(listed) {
			t.Fatalf("list and detail disagree: %v and %v", listed, detail)
		}
		return fmt.Sprint(listed)
	}
	if got := due(); got != "[]" {
		t.Fatalf("no crew is scheduled: %s", got)
	}
	tiling := sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2027-01-08", EndsOn: "2027-01-10"})
	wiring := sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-29", EndsOn: "2026-12-30"})
	if got := due(); got != "[]" {
		t.Fatalf("four days before the latest day: %s", got)
	}
	*sc.clock = sc.clock.AddDate(0, 0, 1)
	both := "[{客浴 地磚 泥作 2027-01-08 2026-12-25} {主燈 水電 2026-12-29 }]"
	if got := due(); got != both {
		t.Fatalf("due = %s", got)
	}
	*sc.clock = sc.clock.AddDate(0, 0, 5)
	if got := due(); got != both {
		t.Fatalf("late selections stay listed: %s", got)
	}
	sc.order(http.StatusCreated, store.SelectionOrdersInput{Orders: orderOf(tile.ID).Orders, CrewSupplied: []int64{lamp.ID}})
	if got := due(); got != "[]" {
		t.Fatalf("ordered or crew supplied: %s", got)
	}
	sc.do(http.MethodDelete, fmt.Sprintf("/api/material-orders/%d", sc.materialOrders()[0].ID), nil, http.StatusNoContent, nil)
	sc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", wiring), nil, http.StatusNoContent, nil)
	sc.do(http.MethodPost, "/api/share/"+sc.assignmentLink(tiling)+"/done", map[string]any{"name": "阿泥"}, http.StatusOK, nil)
	if got := due(); got != "[]" {
		t.Fatalf("the crew already finished: %s", got)
	}
}
