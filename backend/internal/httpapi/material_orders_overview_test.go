package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) materialOrder(caseID int64, input store.MaterialOrderInput) store.MaterialOrder {
	tc.t.Helper()
	var order store.MaterialOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), input, http.StatusCreated, &order)
	return order
}

func openOrderItems(orders []store.OpenMaterialOrder) []string {
	items := []string{}
	for _, order := range orders {
		items = append(items, order.CaseName+":"+order.Item+":"+fmt.Sprint(order.Warnings))
	}
	return items
}

func TestOpenMaterialOrdersListAllCasesByUrgency(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 19, 2, 0, 0, 0, time.UTC)
	wang := tc.newCase("王宅")
	lee := tc.newCase("李宅")
	old := tc.newCase("舊案")
	tc.assign(wang, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-24"})
	tc.materialOrder(wang, store.MaterialOrderInput{Item: "地磚", Vendor: "大同建材", Trade: "泥作", ExpectedOn: "2026-12-25"})
	tc.materialOrder(wang, store.MaterialOrderInput{Item: "乳膠漆", Vendor: "大同建材"})
	tc.materialOrder(lee, store.MaterialOrderInput{Item: "木皮", Vendor: "林木行", OrderedOn: "2026-12-10", ExpectedOn: "2026-12-17"})
	tc.materialOrder(lee, store.MaterialOrderInput{Item: "龍頭", Vendor: "大同建材", ExpectedOn: "2026-12-21"})
	tc.materialOrder(lee, store.MaterialOrderInput{Item: "壁磚", Vendor: "大同建材", ExpectedOn: "2026-12-20"})
	arrived := tc.materialOrder(lee, store.MaterialOrderInput{Item: "馬桶", ExpectedOn: "2026-12-20"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", arrived.ID), nil, http.StatusOK, nil)
	tc.materialOrder(old, store.MaterialOrderInput{Item: "封存的料", OrderedOn: "2026-11-20", ExpectedOn: "2026-12-01"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", old), nil, http.StatusOK, nil)

	var listed openMaterialOrders
	tc.do(http.MethodGet, "/api/material-orders", nil, http.StatusOK, &listed)
	want := []string{"李宅:木皮:[overdue]", "王宅:地磚:[late_for_crew]", "李宅:壁磚:[]", "李宅:龍頭:[]", "王宅:乳膠漆:[]"}
	if got := openOrderItems(listed.Orders); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("orders = %v, want %v", got, want)
	}
	first := listed.Orders[1]
	if first.CaseID != wang || first.Vendor != "大同建材" || first.Trade != "泥作" || first.CrewStartsOn != "2026-12-23" || first.CaseAddress != "" {
		t.Fatalf("tile = %+v", first)
	}

	tc.anonymous().do(http.MethodGet, "/api/material-orders", nil, http.StatusUnauthorized, nil)
}

func TestOpenMaterialOrdersShowTheFirstPhotoOfTheOrderedSelection(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first, second := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	var pictured, plain store.Selection
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Item: "地磚", Spec: "霧面灰", PhotoIDs: []int64{first.ID, second.ID}}, http.StatusCreated, &pictured)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Item: "壁磚", Spec: "亮面白"}, http.StatusCreated, &plain)
	tc.materialOrder(caseID, store.MaterialOrderInput{Item: "地磚", SelectionID: &pictured.ID})
	tc.materialOrder(caseID, store.MaterialOrderInput{Item: "壁磚", SelectionID: &plain.ID})
	tc.materialOrder(caseID, store.MaterialOrderInput{Item: "矽利康"})

	var listed openMaterialOrders
	tc.do(http.MethodGet, "/api/material-orders", nil, http.StatusOK, &listed)
	photos := map[string]int64{}
	for _, order := range listed.Orders {
		if order.PhotoID != nil {
			photos[order.Item] = *order.PhotoID
		}
	}
	if len(listed.Orders) != 3 || len(photos) != 1 || photos["地磚"] != first.ID {
		t.Fatalf("photos = %v of %d orders, want only the tile with %d", photos, len(listed.Orders), first.ID)
	}
}

func TestOpenMaterialOrdersQueryCountDoesNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	addCase := func(name string) {
		caseID := tc.newCase(name)
		tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-24"})
		tc.materialOrder(caseID, store.MaterialOrderInput{Item: name + "地磚", Vendor: "大同建材", Trade: "泥作", ExpectedOn: "2026-12-25"})
		tc.materialOrder(caseID, store.MaterialOrderInput{Item: name + "木皮", OrderedOn: "2026-11-20", ExpectedOn: "2026-12-01"})
	}
	queries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/material-orders", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	addCase("甲")
	single := queries()
	for _, name := range []string{"乙", "丙", "丁", "戊"} {
		addCase(name)
	}
	if many := queries(); many != single {
		t.Fatalf("GET /api/material-orders ran %d queries with 1 case and %d with 5", single, many)
	}
}
