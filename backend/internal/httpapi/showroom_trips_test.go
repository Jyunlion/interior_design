package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) showroom(caseID int64) store.Showroom {
	tc.t.Helper()
	var room store.Showroom
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/showroom-trip", caseID), nil, http.StatusOK, &room)
	return room
}

func (tc *testClient) planTrip(caseID int64, trip store.ShowroomTrip, wantStatus int) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/showroom-trip", caseID), trip, wantStatus, nil)
}

func (tc *testClient) candidate(caseID int64, key string, input store.SelectionCandidateInput) store.Selection {
	tc.t.Helper()
	record := tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + key, Candidate: &input}, http.StatusOK)
	return tc.selectionByID(caseID, record.ID)
}

func (tc *testClient) selectionByID(caseID, id int64) store.Selection {
	tc.t.Helper()
	for _, selection := range tc.showroom(caseID).Selections {
		if selection.ID == id {
			return selection
		}
	}
	tc.t.Fatalf("selection %d is not listed", id)
	return store.Selection{}
}

func (tc *testClient) markTag(id int64, input store.SelectionSeenInput, wantStatus int) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/seen", id), input, wantStatus, nil)
}

func TestPlanningAShowroomTrip(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.newMaterial(store.MaterialInput{Name: "地磚", Vendor: "冠軍建材"})
	if room := tc.showroom(caseID); room.Trip != nil || room.CaseName != "林宅" || len(room.Vendors) != 1 || room.Vendors[0] != "冠軍建材" {
		t.Fatalf("before planning: %+v", room)
	}

	tc.planTrip(caseID, store.ShowroomTrip{Day: "2026-12-26", Stops: []string{" 冠軍建材 ", "冠軍建材", "", "雅舍地板"}, Items: []store.ShowroomItem{
		{Location: "客浴", Item: "地磚", Stop: "冠軍建材"}, {Location: "客浴", Item: " 地磚 "}, {Location: "主臥", Item: "木地板", Stop: "沒有要去的店"},
	}}, http.StatusOK)
	trip := tc.showroom(caseID).Trip
	if trip == nil || strings.Join(trip.Stops, "、") != "冠軍建材、雅舍地板" || len(trip.Items) != 2 || trip.Items[0].Stop != "冠軍建材" || trip.Items[1].Stop != "" {
		t.Fatalf("trip = %+v", trip)
	}

	for name, bad := range map[string]store.ShowroomTrip{
		"no day":      {Items: []store.ShowroomItem{{Item: "地磚"}}},
		"nothing":     {Day: "2026-12-26"},
		"no name":     {Day: "2026-12-26", Items: []store.ShowroomItem{{Location: "客浴"}}},
		"a long shop": {Day: "2026-12-26", Stops: []string{strings.Repeat("店", 51)}, Items: []store.ShowroomItem{{Item: "地磚"}}},
	} {
		t.Run(name, func(t *testing.T) { tc.planTrip(caseID, bad, http.StatusBadRequest) })
	}
	tc.planTrip(999999, *trip, http.StatusNotFound)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/showroom-trip", caseID), nil, http.StatusUnauthorized, nil)
}

func TestAPhotoTakenInAShopBecomesAnOption(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	white, _ := tilePair(sc)
	photo, tag := sc.uploadPhoto(sc.caseID).ID, sc.uploadPhoto(sc.caseID).ID
	tile := store.SelectionCandidateInput{Location: "客浴", Item: "壁磚", Vendor: "冠軍建材", Price: 320, Unit: "片", PhotoIDs: []int64{photo, tag}}

	seen := sc.candidate(sc.caseID, "tile", tile)
	if seen.Spec != "型號見照片" || seen.Trade != "泥作" || seen.Status != store.SelectionDraft || len(seen.PhotoIDs) != 2 || seen.Seen == nil || *seen.Seen != (store.SelectionSeen{Vendor: "冠軍建材", Price: 320, Unit: "片"}) {
		t.Fatalf("candidate = %+v %+v", seen, seen.Seen)
	}
	if again := sc.candidate(sc.caseID, "tile", tile); again.ID != seen.ID {
		t.Fatalf("sending it twice made %d and %d", seen.ID, again.ID)
	}

	chosen := tile
	chosen.PhotoIDs, chosen.Chosen = []int64{sc.uploadPhoto(sc.caseID).ID}, true
	picked := sc.candidate(sc.caseID, "nod", chosen)
	if picked.Status != store.SelectionConfirmed || picked.InPersonAt == nil || picked.ConfirmedBy != "" || !picked.InPersonUndo {
		t.Fatalf("picked = %+v", picked)
	}
	if other := sc.selectionByID(sc.caseID, white.ID); other.Status != store.SelectionDeclined {
		t.Fatalf("the other option is still %s", other.Status)
	}

	words := store.SelectionSeenInput{Spec: "冠軍 60x60 霧灰", SelectionSeen: *picked.Seen}
	sc.markTag(picked.ID, words, http.StatusOK)
	if filled := sc.selectionByID(sc.caseID, picked.ID); filled.Spec != "冠軍 60x60 霧灰" || filled.Status != store.SelectionConfirmed {
		t.Fatalf("filled = %+v", filled)
	}
	words.Spec = "換成別款"
	sc.markTag(picked.ID, words, http.StatusConflict)
	words.Spec, words.Price = "冠軍 60x60 霧灰", 300
	sc.markTag(picked.ID, words, http.StatusOK)

	var orders store.SelectionOrders
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-orders", sc.caseID), nil, http.StatusOK, &orders)
	if len(orders.ToOrder) != 1 || orders.ToOrder[0].Vendor != "冠軍建材" {
		t.Fatalf("to order = %+v", orders.ToOrder)
	}

	for name, bad := range map[string]store.SelectionCandidateInput{
		"nothing seen":    {Location: "客浴", Item: "壁磚"},
		"no item":         {Spec: "白磚"},
		"negative price":  {Item: "壁磚", Spec: "白磚", Price: -1},
		"a long unit":     {Item: "壁磚", Spec: "白磚", Price: 1, Unit: strings.Repeat("片", 11)},
		"a missing photo": {Item: "壁磚", PhotoIDs: []int64{999999}},
	} {
		t.Run(name, func(t *testing.T) {
			sc.recordQuick(sc.caseID, store.QuickRecordInput{Key: quickKey + name, Candidate: &bad}, http.StatusBadRequest)
		})
	}
}

func TestATripShowsWhatTheClientChoseAndIsAlreadyOrdered(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	white, _ := tilePair(sc)
	if ordered := sc.showroom(sc.caseID).Ordered; ordered == nil || len(ordered) != 0 {
		t.Fatalf("before ordering = %#v", ordered)
	}
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{white.ID}})
	order := orderOf(white.ID)
	order.Orders[0].Vendor = "冠軍建材"
	sc.order(http.StatusCreated, order)
	if ordered := sc.showroom(sc.caseID).Ordered; len(ordered) != 1 || ordered[0] != (store.OrderedSelection{SelectionID: white.ID, Vendor: "冠軍建材"}) {
		t.Fatalf("ordered = %+v", ordered)
	}
}
