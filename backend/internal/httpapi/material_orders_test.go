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

func warningsOf(order store.MaterialOrder) string {
	return fmt.Sprint(order.Warnings)
}

func (tc *testClient) archivedSummary(caseID int64) store.CaseSummary {
	tc.t.Helper()
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases?archived=true", nil, http.StatusOK, &cases)
	for _, c := range cases {
		if c.ID == caseID {
			return c.Summary
		}
	}
	tc.t.Fatalf("case %d is not archived", caseID)
	return store.CaseSummary{}
}

func TestMaterialOrdersTrackArrivalAndWarnAgainstCrewStart(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 19, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	otherID := tc.newCase("李宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-28", EndsOn: "2026-12-30"})
	firstTile := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-24"})
	tc.assign(otherID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-20", EndsOn: "2026-12-21"})
	orders := fmt.Sprintf("/api/cases/%d/material-orders", caseID)

	var tile, wood, faucet, paint store.MaterialOrder
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "霧面灰地磚", Vendor: "大同建材", Note: "60x60 40 箱", Trade: "泥作", ExpectedOn: "2026-12-25"}, http.StatusCreated, &tile)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "木皮", Vendor: "林木行", Trade: "木作", OrderedOn: "2026-12-10", ExpectedOn: "2026-12-17"}, http.StatusCreated, &wood)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "龍頭", ExpectedOn: "2026-12-22"}, http.StatusCreated, &faucet)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "乳膠漆"}, http.StatusCreated, &paint)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: ""}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: strings.Repeat("磚", 101)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "磚", OrderedOn: "2026-12-19", ExpectedOn: "2026-12-18"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/cases/999999/material-orders", store.MaterialOrderInput{Item: "磚"}, http.StatusNotFound, nil)

	if tile.OrderedOn != "2026-12-19" || tile.CrewStartsOn != "2026-12-23" || tile.CrewVisitID != firstTile || warningsOf(tile) != "[late_for_crew]" {
		t.Fatalf("tile = %+v", tile)
	}
	if wood.CrewStartsOn != "" || wood.CrewVisitID != 0 || warningsOf(wood) != "[overdue]" || warningsOf(faucet) != "[]" {
		t.Fatalf("wood = %+v, faucet = %+v", wood, faucet)
	}

	var listed caseMaterialOrders
	tc.do(http.MethodGet, orders, nil, http.StatusOK, &listed)
	if len(listed.Orders) != 4 || listed.Orders[0].ID != wood.ID || listed.Orders[1].ID != faucet.ID || listed.Orders[3].ID != paint.ID {
		t.Fatalf("listed = %+v", listed.Orders)
	}
	if len(listed.Trades) != 1 || listed.Trades[0] != (tradeStart{Trade: "泥作", StartsOn: "2026-12-23"}) {
		t.Fatalf("trades = %+v", listed.Trades)
	}
	if summary := tc.listedCases()[caseID]; summary.MaterialOrdersOverdue != 1 || summary.MaterialOrdersLate != 1 || len(summary.DeliveriesToday) != 0 {
		t.Fatalf("summary = %+v", summary)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	if status, body := tc.anonymous().shareGet("/api/share/" + link.Token); status != http.StatusOK || strings.Contains(body, "大同建材") || strings.Contains(body, "materialOrders") {
		t.Fatalf("progress link = %d %s", status, body)
	}

	var arrived store.MaterialOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", wood.ID), nil, http.StatusOK, &arrived)
	if arrived.ArrivedOn != "2026-12-19" || warningsOf(arrived) != "[]" {
		t.Fatalf("arrived = %+v", arrived)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", wood.ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/reopen", faucet.ID), nil, http.StatusConflict, nil)

	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(firstTile)+"/done", map[string]any{"name": "阿泥"}, http.StatusOK, nil)
	tc.do(http.MethodGet, orders, nil, http.StatusOK, &listed)
	for _, order := range listed.Orders {
		if order.ID == tile.ID && (order.CrewStartsOn != "2026-12-28" || len(order.Warnings) != 0) {
			t.Fatalf("tile after first crew done = %+v", order)
		}
	}
	if summary := tc.listedCases()[caseID]; summary.MaterialOrdersOverdue != 0 || summary.MaterialOrdersLate != 0 {
		t.Fatalf("summary after arrival = %+v", summary)
	}

	var reopened store.MaterialOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/reopen", wood.ID), nil, http.StatusOK, &reopened)
	if reopened.ArrivedOn != "" || warningsOf(reopened) != "[overdue]" {
		t.Fatalf("reopened = %+v", reopened)
	}

	var edited store.MaterialOrder
	tc.do(http.MethodPut, fmt.Sprintf("/api/material-orders/%d", tile.ID), store.MaterialOrderInput{Item: "霧面灰地磚", Vendor: "大同建材", Trade: "泥作", OrderedOn: "2026-12-19", ExpectedOn: "2026-12-30"}, http.StatusOK, &edited)
	if edited.ExpectedOn != "2026-12-30" || warningsOf(edited) != fmt.Sprint([]domain.MaterialOrderWarning{domain.MaterialOrderLateForCrew}) {
		t.Fatalf("edited = %+v", edited)
	}
	tc.do(http.MethodPut, "/api/material-orders/999999", store.MaterialOrderInput{Item: "磚"}, http.StatusNotFound, nil)

	*tc.clock = time.Date(2027, 1, 5, 2, 0, 0, 0, time.UTC)
	tc.login()
	if summary := tc.listedCases()[caseID]; summary.MaterialOrdersOverdue != 3 || summary.MaterialOrdersLate != 0 {
		t.Fatalf("summary weeks later = %+v", summary)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/material-orders/%d", paint.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/material-orders/%d", paint.ID), nil, http.StatusNotFound, nil)
	var export struct {
		MaterialOrders []store.MaterialOrder `json:"materialOrders"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.MaterialOrders) != 3 {
		t.Fatalf("export = %+v", export.MaterialOrders)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if summary := tc.archivedSummary(caseID); summary.MaterialOrdersOverdue != 0 {
		t.Fatalf("archived summary = %+v", summary)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
}

func TestMaterialOrderMatchesCrewTradeWrittenDifferently(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 19, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電工程", StartsOn: "2026-12-23", EndsOn: "2026-12-24"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "電工", StartsOn: "2026-12-21", EndsOn: "2026-12-21"})

	var pipes store.MaterialOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID),
		store.MaterialOrderInput{Item: "PVC 管", Trade: "水電", ExpectedOn: "2026-12-25"}, http.StatusCreated, &pipes)
	if pipes.CrewStartsOn != "2026-12-23" || warningsOf(pipes) != "[late_for_crew]" {
		t.Fatalf("pipes = %+v", pipes)
	}
}

func TestHomeListsMaterialArrivingToday(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 19, 2, 0, 0, 0, time.UTC)
	caseID, otherID := tc.newCase("林宅"), tc.newCase("陳宅")
	orders := fmt.Sprintf("/api/cases/%d/material-orders", caseID)
	var tile, wood store.MaterialOrder
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "霧面灰地磚", Vendor: "大同建材", OrderedOn: "2026-12-10", ExpectedOn: "2026-12-19"}, http.StatusCreated, &tile)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "木皮", OrderedOn: "2026-12-10", ExpectedOn: "2026-12-19"}, http.StatusCreated, &wood)
	tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "龍頭", OrderedOn: "2026-12-10", ExpectedOn: "2026-12-20"}, http.StatusCreated, nil)

	want := []store.MaterialDelivery{{ID: tile.ID, Item: "霧面灰地磚", Vendor: "大同建材"}, {ID: wood.ID, Item: "木皮"}}
	if got := tc.listedCases()[caseID].DeliveriesToday; !slices.Equal(got, want) {
		t.Fatalf("deliveries today = %+v, want %+v", got, want)
	}
	if got := tc.listedCases()[otherID].DeliveriesToday; len(got) != 0 {
		t.Fatalf("another case lists %+v", got)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	if status, body := tc.anonymous().shareGet("/api/share/" + link.Token); status != http.StatusOK || strings.Contains(body, "deliveriesToday") {
		t.Fatalf("progress link = %d %s", status, body)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", tile.ID), nil, http.StatusOK, nil)
	if got := tc.listedCases()[caseID].DeliveriesToday; !slices.Equal(got, want[1:]) {
		t.Fatalf("deliveries after one arrived = %+v", got)
	}
}
