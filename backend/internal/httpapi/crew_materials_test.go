package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewLinkListsMaterialOrdersOfItsTradeWithoutVendor(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 19, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	tile := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	wood := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-28", EndsOn: "2026-12-30"})
	orders := fmt.Sprintf("/api/cases/%d/material-orders", caseID)
	var arrived store.MaterialOrder
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "霧面灰地磚", Vendor: "大同建材", Note: "60x60 40 箱", Trade: "泥作", ExpectedOn: "2026-12-25"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "磁磚黏著劑", Vendor: "大同建材", Trade: "泥作", ExpectedOn: "2026-12-22"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "填縫劑", Vendor: "大同建材", Trade: "泥作"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "防水漆", Vendor: "大同建材", Trade: "泥作", ExpectedOn: "2026-12-20"}, http.StatusCreated, &arrived)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", arrived.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "木皮", Vendor: "林木行", Trade: "木作", ExpectedOn: "2026-12-27"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "龍頭", Vendor: "大同建材", ExpectedOn: "2026-12-27"}, http.StatusCreated, nil)

	client := tc.anonymous()
	var view shareView
	tileLink := tc.assignmentLink(tile)
	client.do(http.MethodGet, "/api/share/"+tileLink, nil, http.StatusOK, &view)
	got := view.Crew.Materials
	want := []shareCrewMaterial{
		{Item: "磁磚黏著劑", ExpectedOn: "2026-12-22"},
		{Item: "霧面灰地磚", Note: "60x60 40 箱", ExpectedOn: "2026-12-25", LateForCrew: true},
		{Item: "填縫劑"},
		{Item: "防水漆", ExpectedOn: "2026-12-20", ArrivedOn: "2026-12-19"},
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("tile crew materials = %+v, want %+v", got, want)
	}
	if status, body := client.shareGet("/api/share/" + tileLink); status != http.StatusOK || strings.Contains(body, "大同建材") || strings.Contains(body, `"vendor"`) {
		t.Fatalf("crew link leaks the vendor: %d %s", status, body)
	}

	client.do(http.MethodGet, "/api/share/"+tc.assignmentLink(wood), nil, http.StatusOK, &view)
	if fmt.Sprint(view.Crew.Materials) != fmt.Sprint([]shareCrewMaterial{{Item: "木皮", ExpectedOn: "2026-12-27"}}) {
		t.Fatalf("wood crew materials = %+v", view.Crew.Materials)
	}

	client.do(http.MethodPost, "/api/share/"+tileLink+"/done", map[string]any{"name": "阿土"}, http.StatusOK, &view)
	for _, material := range view.Crew.Materials {
		if material.LateForCrew {
			t.Fatalf("finished crew still sees a late warning: %+v", view.Crew.Materials)
		}
	}
}

func TestCrewLinkWithoutMaterialOrdersReturnsAnEmptyList(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), store.MaterialOrderInput{Item: "龍頭"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), store.MaterialOrderInput{Item: "地磚", Trade: "泥作"}, http.StatusCreated, nil)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+tc.assignmentLink(assignment), nil, http.StatusOK, &view)
	if view.Crew.Materials == nil || len(view.Crew.Materials) != 0 {
		t.Fatalf("materials = %#v", view.Crew.Materials)
	}
}

func TestCrewLinkReadsMaterialOrdersInOneQuery(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	link := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	orders := fmt.Sprintf("/api/cases/%d/material-orders", caseID)
	client := tc.anonymous()
	countView := func() []string {
		mark := counter.mark()
		var view shareView
		client.do(http.MethodGet, "/api/share/"+link, nil, http.StatusOK, &view)
		return counter.since(mark)
	}
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "地磚", Trade: "泥作", ExpectedOn: "2026-12-25"}, http.StatusCreated, nil)
	countView()
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "地墊", Trade: "泥作", ExpectedOn: "2026-12-25"}, http.StatusCreated, nil)
	one := countView()
	for _, item := range []string{"黏著劑", "填縫劑", "防水漆"} {
		tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: item, Trade: "泥作", ExpectedOn: "2026-12-25"}, http.StatusCreated, nil)
	}
	four := countView()
	if len(four) != len(one) {
		t.Errorf("crew link ran %d queries with 5 orders, %d with 2:\n%s\n---\n%s", len(four), len(one), strings.Join(four, "\n"), strings.Join(one, "\n"))
	}
	if reads := countMatching(four, "FROM material_orders mo"); reads != 1 {
		t.Errorf("crew link read material orders %d times, want once", reads)
	}
}
