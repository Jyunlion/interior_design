package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func delta(amount int64) *int64 { return &amount }

type selectionCase struct {
	*testClient
	caseID int64
	link   string
}

func newSelectionCase(t *testing.T) selectionCase {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	return selectionCase{testClient: tc, caseID: caseID, link: link.Token}
}

func (sc selectionCase) answer(wantStatus int, request confirmRequest) shareView {
	sc.t.Helper()
	request.Name = "陳小姐"
	if request.Seen == nil {
		request.Seen = sc.seenSelections(sc.link)
	}
	var view shareView
	if wantStatus == http.StatusOK {
		sc.anonymous().do(http.MethodPost, "/api/share/"+sc.link+"/confirm", request, wantStatus, &view)
	} else {
		sc.anonymous().do(http.MethodPost, "/api/share/"+sc.link+"/confirm", request, wantStatus, nil)
	}
	return view
}

func (sc selectionCase) toChangeOrder(wantStatus int, ids ...int64) store.ChangeOrder {
	sc.t.Helper()
	path, input := fmt.Sprintf("/api/cases/%d/selection-change-order", sc.caseID), store.SelectionChangeOrderInput{SelectionIDs: ids}
	var order store.ChangeOrder
	if wantStatus != http.StatusOK {
		sc.do(http.MethodPost, path, input, wantStatus, nil)
		return order
	}
	sc.do(http.MethodPost, path, input, wantStatus, &order)
	return order
}

func (sc selectionCase) selections() map[int64]store.Selection {
	sc.t.Helper()
	var listed []store.Selection
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selections", sc.caseID), nil, http.StatusOK, &listed)
	byID := map[int64]store.Selection{}
	for _, selection := range listed {
		byID[selection.ID] = selection
	}
	return byID
}

func TestClientSeesPricesAndConfirmsOnlyThePriceShown(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	included := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "超耐磨", PriceDelta: delta(0)})
	upgrade := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", PriceDelta: delta(12000)})
	cheaper := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "國產磚", PriceDelta: delta(-3000)})
	unstated := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "窗簾", Spec: "米色"})
	if included.PriceDelta == nil || *included.PriceDelta != 0 || *cheaper.PriceDelta != -3000 || unstated.PriceDelta != nil {
		t.Fatalf("prices = %v %v %v", included.PriceDelta, cheaper.PriceDelta, unstated.PriceDelta)
	}
	all := []int64{upgrade.ID, cheaper.ID, unstated.ID}
	seenUpgrade := []string{sc.anonymous().shareView(sc.link).Selections[0].Fingerprint}
	sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", upgrade.ID), store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", PriceDelta: delta(15000)}, http.StatusOK, nil)
	sc.answer(http.StatusConflict, confirmRequest{Choices: all, Seen: seenUpgrade})
	*sc.clock = sc.clock.Add(time.Minute)
	view := sc.answer(http.StatusOK, confirmRequest{Choices: all, Replies: []store.SelectionReply{{SelectionID: upgrade.ID, Comment: " 顏色再深一點 "}}})
	for _, selection := range view.Selections {
		if selection.ID == upgrade.ID && (*selection.PriceDelta != 15000 || selection.ClientComment != "顏色再深一點" || selection.Status != store.SelectionConfirmed) {
			t.Fatalf("confirmed upgrade = %+v", selection)
		}
	}
	sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", upgrade.ID), store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", PriceDelta: delta(1)}, http.StatusConflict, nil)
	sc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", upgrade.ID), nil, http.StatusConflict, nil)
	if activity := sc.latestActivity(); activity.Kind != store.ActivitySelectionsConfirmed || activity.Detail != "客廳 地板：顏色再深一點" {
		t.Fatalf("activity = %+v", activity)
	}
}

func (sc selectionCase) latestActivity() store.Activity {
	sc.t.Helper()
	var activity []store.Activity
	sc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	return activity[0]
}

func TestClientLikesNoneAndConfirmsTheRest(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	oak := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "白橡木", Trade: "木作"})
	sc.confirmSelections(sc.caseID)
	*sc.clock = sc.clock.Add(time.Minute)
	walnut := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "胡桃木", Trade: "木作"})
	ash := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "梣木", Trade: "木作"})
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
	crew := sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
	crewLink := sc.assignmentLink(crew)

	none := store.SelectionReply{SelectionID: walnut.ID, None: true, Comment: "都太深了"}
	sc.answer(http.StatusBadRequest, confirmRequest{Choices: []int64{ash.ID}, Replies: []store.SelectionReply{none}})
	sc.answer(http.StatusBadRequest, confirmRequest{Replies: []store.SelectionReply{none, {SelectionID: ash.ID, Comment: "重複"}}})
	sc.answer(http.StatusConflict, confirmRequest{Replies: []store.SelectionReply{{SelectionID: oak.ID, None: true, Comment: "已確認的不能回"}}})
	sc.answer(http.StatusBadRequest, confirmRequest{Replies: []store.SelectionReply{{SelectionID: walnut.ID, None: true, Comment: strings.Repeat("長", 501)}}})
	*sc.clock = sc.clock.Add(time.Minute)
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{tile.ID}, Replies: []store.SelectionReply{none}})

	listed := sc.selections()
	if listed[walnut.ID].Status != store.SelectionRejected || listed[ash.ID].Status != store.SelectionRejected || listed[ash.ID].RejectedBy != "陳小姐" || listed[ash.ID].ConfirmedAt != nil {
		t.Fatalf("rejected = %+v %+v", listed[walnut.ID], listed[ash.ID])
	}
	if listed[tile.ID].Status != store.SelectionConfirmed || listed[oak.ID].Status != store.SelectionConfirmed || listed[oak.ID].Spec != "白橡木" {
		t.Fatalf("confirmed = %+v %+v", listed[tile.ID], listed[oak.ID])
	}
	var activity []store.Activity
	sc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	kinds := map[store.ActivityKind]store.Activity{}
	for _, entry := range activity[:2] {
		kinds[entry.Kind] = entry
	}
	if rejected := kinds[store.ActivitySelectionsRejected]; rejected.Title != "客廳 地板" || rejected.Detail != "客廳 地板：都太深了" || rejected.By != "陳小姐" || kinds[store.ActivitySelectionsConfirmed].Title != "選材 1 項" {
		t.Fatalf("activity = %+v", activity[:2])
	}
	held := []shareCrewSelection{{Location: "客廳", Item: "地板", PhotoIDs: []int64{}, Waiting: true}}
	assertCrewSelections(t, sc.crewSelections(crewLink), held)

	summary := sc.caseSummary()
	if summary.PendingSelections != 0 || len(summary.CrewReadiness) != 1 || summary.CrewReadiness[0].Gaps[0].Kind != store.GapSelectionOptions || summary.CrewReadiness[0].Gaps[0].Names[0] != "客廳 地板" {
		t.Fatalf("summary after 都不喜歡 = %+v", summary.CrewReadiness)
	}

	*sc.clock = sc.clock.Add(time.Minute)
	light := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "淺橡木", Trade: "木作"})
	summary = sc.caseSummary()
	if summary.PendingSelections != 1 || summary.CrewReadiness[0].Gaps[0].Kind != store.GapSelections {
		t.Fatalf("a new option must wait for the client again: %+v", summary)
	}
	assertCrewSelections(t, sc.crewSelections(crewLink), held)
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{light.ID}})
	assertCrewSelections(t, sc.crewSelections(crewLink), []shareCrewSelection{{Location: "客廳", Item: "地板", Spec: "淺橡木", PhotoIDs: []int64{}}})
	if summary = sc.caseSummary(); summary.CrewReadiness[0].Gaps[0].Kind != store.GapCrew {
		t.Fatalf("readiness after the new option is confirmed = %+v", summary.CrewReadiness)
	}
}

func (sc selectionCase) caseSummary() store.CaseSummary {
	sc.t.Helper()
	var c store.CaseWithSummary
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", sc.caseID), nil, http.StatusOK, &c)
	return c.Summary
}

func TestDeletingRejectedOptionsRestoresTheEarlierConfirmation(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	sc.addSelection(sc.caseID, store.SelectionInput{Item: "地板", Spec: "白橡木", Trade: "木作"})
	sc.confirmSelections(sc.caseID)
	walnut := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地板", Spec: "胡桃木", Trade: "木作"})
	sc.answer(http.StatusOK, confirmRequest{Replies: []store.SelectionReply{{SelectionID: walnut.ID, None: true}}})
	link := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	if shown := sc.crewSelections(link); len(shown) != 1 || !shown[0].Waiting {
		t.Fatalf("crew must hold while the client wants other options: %+v", shown)
	}
	sc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", walnut.ID), nil, http.StatusNoContent, nil)
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{{Item: "地板", Spec: "白橡木", PhotoIDs: []int64{}}})
}

func TestConfirmedPriceDifferencesBecomeOneChangeOrderDraft(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", Trade: "木作", PriceDelta: delta(12000)})
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "國產磚", Trade: "泥作", PriceDelta: delta(-3000)})
	curtain := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "窗簾", Spec: "米色", PriceDelta: delta(0)})
	sc.toChangeOrder(http.StatusConflict, floor.ID)
	sc.confirmSelections(sc.caseID)
	sc.toChangeOrder(http.StatusConflict, curtain.ID)
	sc.toChangeOrder(http.StatusNotFound)
	sc.toChangeOrder(http.StatusNotFound, floor.ID, 999999)

	order := sc.toChangeOrder(http.StatusOK, floor.ID, tile.ID)
	if order.Status != store.ChangeOrderDraft || order.ShareToken != "" || order.Total != 9000 || order.Title != "選材價差 2 項" || len(order.Items) != 2 {
		t.Fatalf("draft = %+v", order)
	}
	first, second := order.Items[0], order.Items[1]
	if first.Name != "地板 選材價差" || first.Space != "客廳" || first.Trade != "木作" || first.BrandModel != "海島型" || first.QuantityMilli != 1000 || first.UnitPrice != 12000 {
		t.Fatalf("addition = %+v", first)
	}
	if second.Name != "地磚 選材價差" || second.Space != "客浴" || second.Trade != "泥作" || second.QuantityMilli != -1000 || second.UnitPrice != 3000 {
		t.Fatalf("deduction = %+v", second)
	}
	if again := sc.toChangeOrder(http.StatusOK, tile.ID, floor.ID); again.ID != order.ID {
		t.Fatalf("a second tap made change order %d", again.ID)
	}
	var orders []store.ChangeOrder
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-orders", sc.caseID), nil, http.StatusOK, &orders)
	if len(orders) != 1 {
		t.Fatalf("change orders = %+v", orders)
	}
	linked := sc.selections()[floor.ID]
	if linked.ChangeOrderID == nil || *linked.ChangeOrderID != order.ID || linked.ChangeOrderNumber != 1 || linked.ChangeOrderStatus != store.ChangeOrderDraft {
		t.Fatalf("selection link = %+v", linked)
	}
	var view shareView
	sc.anonymous().do(http.MethodGet, "/api/share/"+sc.link, nil, http.StatusOK, &view)
	for _, selection := range view.Selections {
		if selection.ChangeOrderID != nil || selection.ChangeOrderNumber != 0 {
			t.Fatalf("the client must not learn about a draft change order: %+v", selection)
		}
	}
}

func TestAPriceDifferenceKeepsAPlaceThatIsNotARoomInItsName(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	long := strings.Repeat("長", 21)
	whole := sc.addSelection(sc.caseID, store.SelectionInput{Location: "全室", Item: "地板", Spec: "海島型", PriceDelta: delta(12000)})
	described := sc.addSelection(sc.caseID, store.SelectionInput{Location: long, Item: "壁紙", Spec: "米色", PriceDelta: delta(500)})
	sc.confirmSelections(sc.caseID)
	order := sc.toChangeOrder(http.StatusOK, whole.ID, described.ID)
	for i, name := range []string{"全室 地板 選材價差", long + " 壁紙 選材價差"} {
		if item := order.Items[i]; item.Name != name || item.Space != "" {
			t.Fatalf("line %d = %+v", i, item)
		}
	}
}

func TestCrewWorkSaysWhichRoomASignedPriceDifferenceIsIn(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", Trade: "木作", PriceDelta: delta(12345)})
	sc.confirmSelections(sc.caseID)
	link := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	order := sc.toChangeOrder(http.StatusOK, floor.ID)
	sc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	signature, _ := signaturePNG(t)
	sc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "陳小姐", "signature": signature}, http.StatusOK, nil)
	if items := sc.anonymous().shareView(link).Crew.Work.Items; len(items) != 1 || items[0].Space != "客廳" || items[0].Name != "地板 選材價差" {
		t.Fatalf("crew work = %+v", items)
	}
}

func TestCrewHoldsAPriceDifferenceUntilTheChangeOrderIsSigned(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", Trade: "木作", PriceDelta: delta(12345)})
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "超耐磨", Trade: "木作", PriceDelta: delta(0)})
	sc.confirmSelections(sc.caseID)
	assignment := sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	link := sc.assignmentLink(assignment)
	included := shareCrewSelection{Location: "主臥", Item: "地板", Spec: "超耐磨", PhotoIDs: []int64{}}
	held := shareCrewSelection{Location: "客廳", Item: "地板", Spec: "海島型", PhotoIDs: []int64{}, PriceUnsigned: true}
	stillHeld := func(stage string) {
		t.Helper()
		t.Log(stage)
		assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{held, included})
		if _, body := sc.anonymous().fetch("/api/share/" + link); strings.Contains(string(body), "12345") || strings.Contains(string(body), "priceDelta") {
			t.Fatalf("crew link shows the price: %s", body)
		}
	}
	stillHeld("confirmed")
	order := sc.toChangeOrder(http.StatusOK, floor.ID)
	stillHeld("draft")
	sc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	stillHeld("sent")
	var message struct {
		Selections store.CrewSelectionCount `json:"selections"`
	}
	sc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment), nil, http.StatusOK, &message)
	if message.Selections != (store.CrewSelectionCount{Confirmed: 1, Unsigned: 1}) {
		t.Fatalf("LINE counts = %+v", message.Selections)
	}
	signature, _ := signaturePNG(t)
	sc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "陳小姐", "signature": signature}, http.StatusOK, nil)
	held.PriceUnsigned = false
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{held, included})
}

func TestCrewStopsHoldingAPriceDifferenceTheDesignerSettled(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", Trade: "木作", PriceDelta: delta(12345)})
	sc.confirmSelections(sc.caseID)
	link := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	shown := shareCrewSelection{Location: "客廳", Item: "地板", Spec: "海島型", PhotoIDs: []int64{}}
	for _, settled := range []bool{true, false} {
		sc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/selection-price-settled", sc.caseID), store.SelectionPriceSettledInput{SelectionIDs: []int64{floor.ID}, Settled: settled}, http.StatusOK, nil)
		shown.PriceUnsigned = !settled
		assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{shown})
	}
}

func TestSupersededPriceDifferenceCannotBecomeAChangeOrder(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	old := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地板", Spec: "海島型", PriceDelta: delta(12000)})
	sc.confirmSelections(sc.caseID)
	*sc.clock = sc.clock.Add(time.Minute)
	newer := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地板", Spec: "實木", PriceDelta: delta(20000)})
	sc.toChangeOrder(http.StatusConflict, old.ID)
	sc.confirmSelections(sc.caseID)
	sc.toChangeOrder(http.StatusConflict, old.ID)
	single := sc.toChangeOrder(http.StatusOK, newer.ID)
	if single.Title != "地板 選材價差" || single.Total != 20000 {
		t.Fatalf("draft = %+v", single)
	}
}

func TestTwoTapsAtOnceMakeOneChangeOrder(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地板", Spec: "海島型", PriceDelta: delta(12000)})
	sc.confirmSelections(sc.caseID)
	sc.useProductionPool()
	ids := make(chan int64, 2)
	for range 2 {
		go func() { ids <- sc.toChangeOrder(http.StatusOK, floor.ID).ID }()
	}
	if a, b := <-ids, <-ids; a != b {
		t.Fatalf("two taps made change orders %d and %d", a, b)
	}
}
