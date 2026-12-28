package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (c furnishingCase) addStyle(input store.NewSelectionInput) store.Selection {
	c.t.Helper()
	var added store.Selection
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", c.caseID), input, http.StatusCreated, &added)
	return added
}

func waits(days int) *int { return &days }

func TestSoftFurnishingDeadlinesFollowThePlacementDay(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	c.placeOn("2027-02-20")
	couch := c.addStyle(store.NewSelectionInput{SelectionInput: sofa("三人座", 38000), LeadDays: waits(30)})
	untraded := c.addStyle(store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: "主臥", Item: "床架", Spec: "橡木"}, LeadDays: waits(14)})
	tile := c.addStyle(store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"}, LeadDays: waits(14)})

	want := store.SelectionDecision{By: "2027-01-18", Source: store.DecideByRule, RuleDay: "2027-01-18", Trade: "軟裝", CrewStartsOn: "2027-02-20", Placement: domain.MoveInFurniture}
	if got := c.decisionOf(couch.ID); got != want {
		t.Fatalf("sofa = %+v, want %+v", got, want)
	}
	if got := c.decisionOf(untraded.ID); got.By != "2027-02-03" || got.Placement != domain.MoveInFurniture {
		t.Fatalf("a bed without a trade = %+v", got)
	}
	if got := c.decisionOf(tile.ID); got.By != "" || got.CrewStartsOn != "" {
		t.Fatalf("a tile never waits for the placement = %+v", got)
	}
	if row := rowOf(t, c.list(), "客廳", "沙發"); row.DecideBy != "2027-01-18" || row.Overdue {
		t.Fatalf("furnishing page = %+v", row)
	}
	found := c.siteMaterials()
	listed := []string{}
	for _, material := range found.Undecided {
		listed = append(listed, fmt.Sprint(material.Item, material.CrewStartsOn, material.DecideBy, material.Placement))
	}
	if want := []string{"沙發2027-02-202027-01-18furniture", "床架2027-02-202027-02-03furniture"}; !slices.Equal(listed, want) {
		t.Fatalf("undecided = %v, want %v", listed, want)
	}
	if shown := c.shownDecision(couch.ID); shown != "2027-01-18<" {
		t.Fatalf("client sees %s", shown)
	}
	if _, body := c.anonymous().shareGet("/api/share/" + c.link); strings.Contains(body, "placement") {
		t.Fatalf("the client sees how the day was found: %s", body)
	}

	c.placeOn("2027-02-10")
	if shown := c.shownDecision(couch.ID); shown != "2027-01-08<2027-01-18" {
		t.Fatalf("after moving the placement day the client sees %s", shown)
	}
	c.setDecideBy(couch.ID, onDay("2026-12-30"), http.StatusNoContent)
	if got := c.decisionOf(couch.ID); got.By != "2026-12-30" || got.Source != store.DecideByDesigner || got.RuleDay != "2027-01-08" {
		t.Fatalf("a day the designer set = %+v", got)
	}
	if row := rowOf(t, c.list(), "客廳", "沙發"); row.DecideBy != "2026-12-30" {
		t.Fatalf("furnishing page = %+v", row)
	}
	*c.clock = time.Date(2026, 12, 31, 2, 0, 0, 0, time.UTC)
	c.login()
	if row := rowOf(t, c.list(), "客廳", "沙發"); !row.Overdue {
		t.Fatalf("a passed decide day = %+v", row)
	}
}

func TestSoftFurnishingIsOrderedInTimeForThePlacement(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	c.placeOn("2027-02-20")
	couch := c.addStyle(store.NewSelectionInput{SelectionInput: sofa("三人座", 0), LeadDays: waits(30)})
	tile := c.addStyle(store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"}, LeadDays: waits(14)})
	c.confirmSelections(c.caseID, couch.ID, tile.ID)

	agree := func(when string, orderBy, needed string, placement domain.MoveInKind, due bool) {
		t.Helper()
		orders := c.selectionOrders().ToOrder
		at := slices.IndexFunc(orders, func(order store.SelectionToOrder) bool { return order.SelectionID == couch.ID })
		if at < 0 || orders[at].OrderBy != orderBy || orders[at].CrewStartsOn != needed || orders[at].Placement != placement {
			t.Fatalf("%s: selections tab = %+v", when, orders)
		}
		if row := rowOf(t, c.list(), "客廳", "沙發"); row.OrderBy != orderBy {
			t.Fatalf("%s: furnishing page = %+v", when, row)
		}
		site := c.siteMaterials().ToOrder
		at = slices.IndexFunc(site, func(order store.OpenSelectionToOrder) bool { return order.SelectionID == couch.ID })
		if at < 0 || site[at].OrderBy != orderBy || site[at].Due != due || site[at].Placement != placement {
			t.Fatalf("%s: materials page = %+v", when, site)
		}
		want := []store.DueSelectionOrder{}
		if due {
			want = append(want, store.DueSelectionOrder{Name: "客廳 沙發", Trade: "軟裝", CrewStartsOn: needed, OrderBy: orderBy, Placement: placement})
		}
		if home, page := c.listedCases()[c.caseID].SelectionsToOrder, c.caseSummary().SelectionsToOrder; !slices.Equal(home, want) || !slices.Equal(page, want) {
			t.Fatalf("%s: home %+v, case page %+v, want %+v", when, home, page, want)
		}
	}
	agree("early", "2027-01-21", "2027-02-20", domain.MoveInFurniture, false)
	if site := c.siteMaterials().ToOrder; len(site) != 1 {
		t.Fatalf("a tile without any crew is not listed: %+v", site)
	}
	c.placeOn("2027-01-22")
	agree("placement moved up", "2026-12-23", "2027-01-22", domain.MoveInFurniture, true)

	crew := c.assign(c.caseID, store.CrewAssignmentInput{Trade: "軟裝工程", StartsOn: "2027-02-10", EndsOn: "2027-02-10"})
	agree("with a crew visit", "2027-01-11", "2027-02-10", "", false)
	c.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", crew), nil, http.StatusNoContent, nil)
	agree("without the crew again", "2026-12-23", "2027-01-22", domain.MoveInFurniture, true)
}

func TestCurtainsWithoutACrewFollowTheirOwnInstallDay(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	c.placeOn("2027-02-20")
	c.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/move-in/items/curtain_install", c.caseID), store.MoveInItemInput{Name: "窗簾安裝", On: "2027-02-15"}, http.StatusOK, nil)
	curtain := c.addStyle(store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: "主臥", Item: "窗簾", Spec: "遮光", Trade: "窗簾"}, LeadDays: waits(14)})
	if got := c.decisionOf(curtain.ID); got.By != "2027-01-29" || got.CrewStartsOn != "2027-02-15" || got.Placement != domain.MoveInCurtainInstall {
		t.Fatalf("curtains = %+v", got)
	}
}

func TestThePlacementDayOfTheDeadlinesIsTheOneOnTheFurnishingPage(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "油漆", "地板")
	c := furnishingCase{selectionCase: selectionCase{testClient: f.tc, caseID: f.caseID}, path: fmt.Sprintf("/api/cases/%d/furnishings", f.caseID)}
	couch := c.addStyle(store.NewSelectionInput{SelectionInput: sofa("三人座", 0), LeadDays: waits(7)})
	same := func(when string) string {
		t.Helper()
		placement, decision := c.list().Placement.On, c.decisionOf(couch.ID)
		if decision.CrewStartsOn != placement {
			t.Fatalf("%s: furnishing page %q, deadline %+v", when, placement, decision)
		}
		return placement
	}
	if day := same("nothing scheduled"); day != "" {
		t.Fatalf("placement = %s", day)
	}
	c.assign(c.caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2027-01-04", EndsOn: "2027-01-08"})
	c.assign(c.caseID, store.CrewAssignmentInput{Trade: "地板", StartsOn: "2027-01-11", EndsOn: "2027-01-13"})
	if day := same("scheduled"); day == "" {
		t.Fatal("a full schedule gives a placement day")
	}
	cleaner := c.assign(c.caseID, store.CrewAssignmentInput{Trade: "清潔", StartsOn: "2027-01-20", EndsOn: "2027-01-20"})
	if day := same("cleaned"); day != "2027-01-21" {
		t.Fatalf("placement = %s", day)
	}
	f.report(cleaner)
	same("cleaned early")
}

func TestRenamingASelectionKeepsItsBudget(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	c.measureRooms(c.caseID, store.MeasurementInput{Name: "主臥室", LengthCm: 400, WidthCm: 300}, store.MeasurementInput{Name: "客廳", LengthCm: 400, WidthCm: 300})
	first := c.addSelection(c.caseID, sofa("三人座", 0))
	second := c.addSelection(c.caseID, sofa("L 型", 0))
	c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "客廳", Name: "沙發", SelectionID: first.ID}, Budget: 60000})
	rename := func(id int64, location, item, spec string) {
		t.Helper()
		c.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", id), store.SelectionInput{Location: location, Item: item, Spec: spec, Trade: "軟裝"}, http.StatusOK, nil)
	}
	rename(first.ID, "主臥", "單人沙發", "三人座")
	view := c.list()
	if one, other := rowOf(t, view, "主臥室", "單人沙發"), rowOf(t, view, "客廳", "沙發"); one.Budget != 60000 || other.Budget != 60000 {
		t.Fatalf("with an option left behind = %+v, %+v", one, other)
	}
	c.send(http.MethodPut, "", store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "主臥", Name: "單人沙發", SelectionID: first.ID}, Budget: 45000})
	rename(second.ID, "主臥", "單人沙發", "L 型")
	view = c.list()
	if row := rowOf(t, view, "主臥室", "單人沙發"); len(view.Rooms) != 1 || len(view.Rooms[0].Items) != 1 || row.Options != 2 || row.Budget != 45000 {
		t.Fatalf("after renaming both = %+v", view.Rooms)
	}
	rename(first.ID, "客廳", "腳凳", "布面")
	rename(second.ID, "客廳", "腳凳", "皮面")
	view = c.list()
	if row := rowOf(t, view, "客廳", "腳凳"); len(view.Rooms) != 1 || len(view.Rooms[0].Items) != 1 || row.Budget != 45000 || row.Options != 2 {
		t.Fatalf("after moving both = %+v", view.Rooms)
	}
}

func TestOptionsForWhatTheClientAlreadyBuysStayTheirs(t *testing.T) {
	t.Parallel()
	c := newFurnishingCase(t)
	view := c.send(http.MethodPost, "", store.FurnishingsAddInput{Space: "主臥", Names: []string{"床架"}, ClientBuys: true})
	item := rowOf(t, view, "主臥", "床架").ItemID
	style := store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: "主臥", Item: "床架", Spec: "橡木", PriceDelta: delta(22000)}, ClientItemID: item}
	added := c.addStyle(style)
	if !added.ClientBuys {
		t.Fatalf("added = %+v", added)
	}
	view = c.list()
	if row := rowOf(t, view, "主臥", "床架"); len(view.Rooms[0].Items) != 1 || !row.ClientBuys || row.SelectionID != added.ID || row.ItemID != item {
		t.Fatalf("rows = %+v", view.Rooms)
	}
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", c.caseID), style, http.StatusConflict, nil)
	style.ClientItemID = 999999
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", c.caseID), style, http.StatusConflict, nil)
}
