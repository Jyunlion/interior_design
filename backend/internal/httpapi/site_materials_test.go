package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) siteMaterials() store.SiteMaterials {
	tc.t.Helper()
	var found store.SiteMaterials
	tc.do(http.MethodGet, "/api/site-materials", nil, http.StatusOK, &found)
	return found
}

func (tc *testClient) setAsked(want int, asks ...store.MaterialOrderAsk) []store.MaterialOrder {
	tc.t.Helper()
	var saved askedMaterialOrders
	var out any
	if want == http.StatusOK {
		out = &saved
	}
	tc.do(http.MethodPut, "/api/material-orders/asked", store.MaterialOrdersAskedInput{Orders: asks}, want, out)
	return saved.Orders
}

func TestSiteMaterialsSayWhenAnUndecidedMaterialHasToBeOrdered(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2027-02-20", EndsOn: "2027-02-25"})
	lamp := sc.addSelection(sc.caseID, store.SelectionInput{Location: "玄關", Item: "主燈", Spec: "吸頂燈", Trade: "木作"})
	if found := sc.siteMaterials().Undecided[0]; found.OrderBy != "" {
		t.Fatalf("order day %q without knowing how long it takes", found.OrderBy)
	}
	days := 14
	sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/decide-by", lamp.ID), store.SelectionDecideByInput{LeadDays: &days}, http.StatusNoContent, nil)
	if found := sc.siteMaterials().Undecided[0]; found.OrderBy <= found.DecideBy || found.OrderBy >= found.CrewStartsOn {
		t.Fatalf("order day %q is not between deciding %q and the crew %q", found.OrderBy, found.DecideBy, found.CrewStartsOn)
	}
}

func TestSiteMaterialsListWhatIsNotOnSiteYet(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-22", EndsOn: "2026-12-23"})
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2027-02-20", EndsOn: "2027-02-25"})
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "磁磚", Spec: "霧面灰", Trade: "拆除"})
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "橡木", Trade: "木作"})
	disliked := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "白", Trade: "拆除"})
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{tile.ID, floor.ID}, Replies: []store.SelectionReply{{SelectionID: disliked.ID, None: true, Comment: "太白"}}})
	asked := sc.addSelection(sc.caseID, store.SelectionInput{Location: "玄關", Item: "主燈", Spec: "吸頂燈", Trade: "木作"})
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "玄關", Item: "主燈", Spec: "吊燈", Trade: "木作"})
	sc.materialOrder(sc.caseID, store.MaterialOrderInput{Item: "木皮", OrderedOn: "2026-12-01", ExpectedOn: "2026-12-17"})
	crewLink := sc.crewLink(sc.caseID, "水電")
	sc.anonymous().do(http.MethodPost, "/api/share/"+crewLink+"/crew-requests", map[string]any{"name": "阿明", "item": "矽利康", "quantity": "2 條", "neededOn": "2026-12-22"}, http.StatusCreated, nil)
	items := fmt.Sprintf("/api/cases/%d/client-items", sc.caseID)
	sc.do(http.MethodPost, items, store.ClientItemInput{Name: "嵌燈", Quantity: 12, NeededBy: "2026-12-23", Trade: "木作"}, http.StatusCreated, nil)
	sc.do(http.MethodPost, items, store.ClientItemInput{Name: "冰箱", Quantity: 1, Status: store.ClientItemDelivered}, http.StatusCreated, nil)
	sc.do(http.MethodPost, items, store.ClientItemInput{Name: "舊洗衣機", Quantity: 1, NeedsSize: true}, http.StatusCreated, nil)
	sc.newCase("還在談的案子")

	found := sc.siteMaterials()
	toOrder := []string{}
	for _, order := range found.ToOrder {
		toOrder = append(toOrder, fmt.Sprintf("%d %s %s %t", order.SelectionID, order.Item, order.CrewStartsOn, order.Due))
	}
	if want := []string{fmt.Sprintf("%d 磁磚 2026-12-22 true", tile.ID), fmt.Sprintf("%d 地板 2027-02-20 false", floor.ID)}; !slices.Equal(toOrder, want) {
		t.Fatalf("to order = %v, want %v", toOrder, want)
	}
	undecided := []string{}
	for _, material := range found.Undecided {
		undecided = append(undecided, fmt.Sprintf("%d %s %s redo %t due %t", material.SelectionID, material.Item, material.CrewStartsOn, material.Redo, material.Due))
	}
	if want := []string{fmt.Sprintf("%d 壁磚 2026-12-22 redo true due true", disliked.ID), fmt.Sprintf("%d 主燈 2027-02-20 redo false due false", asked.ID)}; !slices.Equal(undecided, want) {
		t.Fatalf("undecided = %v, want %v", undecided, want)
	}
	if len(found.Orders) != 1 || len(found.Requests) != 1 || found.Requests[0].Item != "矽利康" || found.Requests[0].Trade != "水電" {
		t.Fatalf("orders %+v, requests %+v", found.Orders, found.Requests)
	}
	if len(found.ClientItems) != 1 || found.ClientItems[0].Name != "嵌燈" || found.ClientItems[0].CrewStartsOn != "2027-02-20" {
		t.Fatalf("client items = %+v", found.ClientItems)
	}

	summary, due := sc.caseSummary(), 0
	for _, order := range found.ToOrder {
		if order.Due {
			due++
		}
	}
	if len(summary.SelectionsToOrder) != due || summary.MaterialOrdersOverdue+summary.MaterialOrdersLate != 1 || summary.OpenCrewRequests != len(found.Requests) || summary.ClientItemsDue != len(found.ClientItems) {
		t.Fatalf("home counts %+v, page counts %d to order, %d requests, %d client items", summary, due, len(found.Requests), len(found.ClientItems))
	}

	sc.anonymous().do(http.MethodGet, "/api/site-materials", nil, http.StatusUnauthorized, nil)
	sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", sc.caseID), nil, http.StatusOK, nil)
	if left := sc.siteMaterials(); len(left.Orders)+len(left.ToOrder)+len(left.Undecided)+len(left.Requests)+len(left.ClientItems) != 0 {
		t.Fatalf("an archived case is still listed: %+v", left)
	}
}

func TestSiteMaterialsLinkTheClientOnlyAfterTheSelectionsWereSent(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-28", EndsOn: "2026-12-29"})
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "磁磚", Spec: "霧面灰", Trade: "泥作"})
	if found := sc.siteMaterials(); len(found.Undecided) != 1 || len(found.SelectionLinks) != 0 {
		t.Fatalf("before sending = %+v", found)
	}
	sc.markShareSent(sc.link)
	sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-reminded", sc.caseID), nil, http.StatusOK, nil)
	links := sc.siteMaterials().SelectionLinks
	if len(links) != 1 || links[0].Token != sc.link || links[0].Count != 1 || links[0].LastRemindedAt == nil {
		t.Fatalf("links = %+v", links)
	}
}

func TestSiteMaterialsQueryCountDoesNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	addCase := func(name string) {
		caseID := tc.newCase(name)
		tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-24"})
		tc.materialOrder(caseID, store.MaterialOrderInput{Item: name + "地磚", Trade: "泥作", ExpectedOn: "2026-12-25"})
		tc.addSelection(caseID, store.SelectionInput{Item: name + "壁磚", Spec: "白", Trade: "泥作"})
		tc.confirmSelections(caseID)
		tc.addSelection(caseID, store.SelectionInput{Item: name + "燈", Spec: "白", Trade: "泥作"})
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "嵌燈", Quantity: 1, Trade: "泥作"}, http.StatusCreated, nil)
	}
	queries := func() int64 {
		before := counter.count.Load()
		tc.siteMaterials()
		return counter.count.Load() - before
	}
	addCase("甲")
	single := queries()
	for _, name := range []string{"乙", "丙", "丁"} {
		addCase(name)
	}
	if many := queries(); many != single {
		t.Fatalf("GET /api/site-materials ran %d queries with 1 case and %d with 4", single, many)
	}
}

func TestAskingVendorsIsKeptUntilTheArrivalDayChanges(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	first := sc.materialOrder(sc.caseID, store.MaterialOrderInput{Item: "地磚", Vendor: "大同建材", ExpectedOn: "2026-12-25"})
	second := sc.materialOrder(sc.caseID, store.MaterialOrderInput{Item: "壁磚", Vendor: "大同建材"})
	saved := sc.setAsked(http.StatusOK, store.MaterialOrderAsk{ID: first.ID, AskedOn: "2026-12-21"}, store.MaterialOrderAsk{ID: second.ID, AskedOn: "2026-12-21"})
	if len(saved) != 2 || saved[0].AskedOn != "2026-12-21" || saved[1].AskedOn != "2026-12-21" {
		t.Fatalf("asked = %+v", saved)
	}
	askedDays := func() string {
		days := map[int64]string{}
		for _, order := range sc.materialOrders() {
			days[order.ID] = order.AskedOn
		}
		return fmt.Sprintf("%q %q", days[first.ID], days[second.ID])
	}
	move := func(day string) {
		sc.do(http.MethodPut, fmt.Sprintf("/api/material-orders/%d", first.ID), store.MaterialOrderInput{Item: "地磚", Vendor: "大同建材", OrderedOn: first.OrderedOn, ExpectedOn: day}, http.StatusOK, nil)
	}
	move("2026-12-28")
	if got := askedDays(); got != `"" "2026-12-21"` {
		t.Fatalf("after a new arrival day = %s", got)
	}
	move("2026-12-25")
	if got := askedDays(); got != `"2026-12-21" "2026-12-21"` {
		t.Fatalf("after undoing the arrival day = %s", got)
	}
	sc.setAsked(http.StatusOK, store.MaterialOrderAsk{ID: first.ID})
	if got := askedDays(); got != `"" "2026-12-21"` {
		t.Fatalf("after undoing one = %s", got)
	}

	sc.setAsked(http.StatusBadRequest)
	sc.setAsked(http.StatusBadRequest, store.MaterialOrderAsk{ID: first.ID, AskedOn: "2026-12-22"})
	sc.setAsked(http.StatusBadRequest, store.MaterialOrderAsk{ID: first.ID, AskedOn: "昨天"})
	sc.setAsked(http.StatusBadRequest, store.MaterialOrderAsk{ID: first.ID}, store.MaterialOrderAsk{ID: first.ID})
	sc.setAsked(http.StatusNotFound, store.MaterialOrderAsk{ID: first.ID, AskedOn: "2026-12-21"}, store.MaterialOrderAsk{ID: 987654, AskedOn: "2026-12-21"})
	if got := askedDays(); got != `"" "2026-12-21"` {
		t.Fatalf("a refused request changed %s", got)
	}
	sc.anonymous().do(http.MethodPut, "/api/material-orders/asked", store.MaterialOrdersAskedInput{}, http.StatusUnauthorized, nil)
}
