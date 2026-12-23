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

func (tc *testClient) changeOrder(id int64) store.ChangeOrder {
	tc.t.Helper()
	var order store.ChangeOrder
	tc.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", id), nil, http.StatusOK, &order)
	return order
}

func editOf(order store.ChangeOrder) store.ChangeOrderInput {
	input := store.ChangeOrderInput{Title: order.Title, Reason: order.Reason, PhotoIDs: order.PhotoIDs}
	for _, item := range order.Items {
		input.Items = append(input.Items, item.LineItem)
	}
	return input
}

func (sc selectionCase) saveOrder(order store.ChangeOrder, input store.ChangeOrderInput) store.ChangeOrder {
	sc.t.Helper()
	var saved store.ChangeOrder
	sc.do(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", order.ID), input, http.StatusOK, &saved)
	return saved
}

func (sc selectionCase) sharedSelection(id int64) store.Selection {
	sc.t.Helper()
	var view shareView
	sc.anonymous().do(http.MethodGet, "/api/share/"+sc.link, nil, http.StatusOK, &view)
	index := slices.IndexFunc(view.Selections, func(s store.Selection) bool { return s.ID == id })
	if index < 0 {
		sc.t.Fatalf("selection %d is not on the client page", id)
	}
	return view.Selections[index]
}

func pricedPair(t *testing.T) (sc selectionCase, counter, floor store.Selection, order store.ChangeOrder) {
	t.Helper()
	sc = newOrderingCase(t)
	counter = sc.addSelection(sc.caseID, store.SelectionInput{Location: "廚房", Item: "檯面", Spec: "石英石", PriceDelta: delta(12000)})
	floor = sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", PriceDelta: delta(3000)})
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{counter.ID, floor.ID}})
	return sc, counter, floor, sc.toChangeOrder(http.StatusOK, counter.ID, floor.ID)
}

func TestTakingBackDropsTheLineFromAnUnsentChangeOrder(t *testing.T) {
	t.Parallel()
	sc, counter, floor, order := pricedPair(t)
	renamed := editOf(order)
	renamed.Items[0].Name, renamed.Items[0].UnitPrice = "廚房檯面升級石英石", 11000
	renamed.Items = append(renamed.Items, renamed.Items[1])
	renamed.Items[2].Name, renamed.Items[2].UnitPrice, renamed.Items[2].SelectionID = "搬運", 500, 0
	sc.saveOrder(order, renamed)
	if shared := sc.sharedSelection(counter.ID); shared.TakeBackUntil == nil || shared.TakeBackBlocked != "" {
		t.Fatalf("an unsent draft must not hide the take back: %+v", shared)
	}

	*sc.clock = sc.clock.Add(time.Minute)
	sc.takeBack(counter.ID)
	left := sc.changeOrder(order.ID)
	if len(left.Items) != 2 || left.Items[0].Name != "地板 選材價差" || left.Items[0].Space != "客廳" || left.Total != 3500 || left.Title != "客廳 地板 選材價差" || strings.Contains(left.Reason, "檯面") || !strings.Contains(left.Reason, "客廳 地板：海島型") {
		t.Fatalf("draft after the take back = %+v", left)
	}
	listed := sc.selections()
	if listed[counter.ID].Status != store.SelectionDraft || listed[counter.ID].ChangeOrderID != nil || listed[floor.ID].ChangeOrderID == nil {
		t.Fatalf("selections = %+v", listed)
	}
	if record := sc.takeBacks()[0]; record.ChangeOrderID == nil || *record.ChangeOrderID != order.ID || record.ChangeOrderNumber != order.Number {
		t.Fatalf("history = %+v", record)
	}
	if activity := sc.latestActivity(); activity.Title != "廚房 檯面的確認（石英石），變更單 #1 草稿已拿掉這一行" {
		t.Fatalf("activity = %+v", activity)
	}
	if message := sc.refusalOf(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", order.ID), renamed); !strings.Contains(message, "業主") || !strings.Contains(message, "重新整理") {
		t.Fatalf("saving the page opened before the take back = %q", message)
	}
	if sc.changeOrder(order.ID).Total != 3500 {
		t.Fatal("the refused save changed the draft")
	}

	sc.takeBack(floor.ID)
	if last := sc.changeOrder(order.ID); len(last.Items) != 1 || last.Total != 500 || last.Status != store.ChangeOrderDraft {
		t.Fatalf("the designer's own line stays: %+v", last)
	}
}

func TestASentChangeOrderStopsTheTakeBackAndSaysWhy(t *testing.T) {
	t.Parallel()
	sc, counter, _, order := pricedPair(t)
	path := fmt.Sprintf("/api/change-orders/%d", order.ID)
	sc.do(http.MethodPost, path+"/send", nil, http.StatusOK, nil)
	if shared := sc.sharedSelection(counter.ID); shared.TakeBackUntil != nil || shared.TakeBackBlocked != store.TakeBackBlockedBySentOrder || shared.ChangeOrderID != nil {
		t.Fatalf("client sees %+v", shared)
	}
	if message := sc.anonymous().refusal(sc.takeBackPath(counter.ID), store.SelectionTakeBackInput{Name: "陳先生"}); !strings.Contains(message, "變更單已經傳給您") {
		t.Fatalf("message = %q", message)
	}
	if left := sc.changeOrder(order.ID); len(left.Items) != 2 || left.Total != 15000 {
		t.Fatalf("a sent change order must not change: %+v", left)
	}
	sc.do(http.MethodPost, path+"/withdraw", nil, http.StatusOK, nil)
	sc.takeBack(counter.ID)
	if left := sc.changeOrder(order.ID); len(left.Items) != 1 || left.Total != 3000 {
		t.Fatalf("after withdrawing: %+v", left)
	}
}

func TestTakingBackWhileTheChangeOrderIsSentKeepsThemInStep(t *testing.T) {
	t.Parallel()
	sc, counter, _, order := pricedPair(t)
	statuses := sc.statusesAtOnce(
		shareWrite{method: http.MethodPost, path: fmt.Sprintf("/api/change-orders/%d/send", order.ID)},
		shareWrite{method: http.MethodPost, path: sc.takeBackPath(counter.ID), body: `{"name":"陳先生"}`})
	left, takenBack := sc.changeOrder(order.ID), len(sc.takeBacks()) == 1
	if left.Status != store.ChangeOrderSent || (len(left.Items) == 1) != takenBack || (sc.selections()[counter.ID].ChangeOrderID == nil) != takenBack {
		t.Fatalf("statuses %v, taken back %v, order %+v", statuses, takenBack, left)
	}
}

func TestRemovingThePriceLineAsksForItAgain(t *testing.T) {
	t.Parallel()
	sc, counter, floor, order := pricedPair(t)
	edited := editOf(order)
	edited.Title, edited.Items[0].Name, edited.Items[0].UnitPrice, edited.Items[0].BrandModel = "廚房升級", "石英石檯面", 10000, ""
	edited.Items[0], edited.Items[1] = edited.Items[1], edited.Items[0]
	order = sc.saveOrder(order, edited)
	if sc.selections()[counter.ID].ChangeOrderID == nil || sc.caseSummary().SelectionsToPrice != 0 {
		t.Fatal("renaming, repricing or moving the line must keep the link")
	}

	removed := editOf(order)
	restored := editOf(order)
	removed.Items = removed.Items[:1]
	sc.saveOrder(order, removed)
	listed := sc.selections()
	if listed[counter.ID].ChangeOrderID != nil || listed[counter.ID].ChangeOrderNumber != 0 || listed[floor.ID].ChangeOrderID == nil {
		t.Fatalf("selections = %+v", listed)
	}
	if summary := sc.caseSummary(); summary.SelectionsToPrice != 1 {
		t.Fatalf("summary = %+v", summary)
	}

	sc.saveOrder(order, restored)
	if sc.selections()[counter.ID].ChangeOrderID == nil || sc.caseSummary().SelectionsToPrice != 0 {
		t.Fatal("putting the line back must link it again")
	}
	sc.saveOrder(order, removed)
	if second := sc.toChangeOrder(http.StatusOK, counter.ID); second.ID == order.ID || second.Total != 12000 {
		t.Fatalf("second draft = %+v", second)
	}
	if message := sc.refusalOf(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", order.ID), restored); message == "" {
		t.Fatal("one difference must not be billed in two drafts")
	}
}

func TestSelectionLinksStayOutOfClientPagesQuotesAndBundles(t *testing.T) {
	t.Parallel()
	sc, _, _, order := pricedPair(t)
	var sent store.ChangeOrder
	sc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &sent)
	if _, body := sc.anonymous().fetch("/api/share/" + sent.ShareToken); strings.Contains(string(body), "selectionId") {
		t.Fatalf("client change order = %s", body)
	}
	var bundle store.QuoteBundle
	sc.do(http.MethodPost, "/api/quote-bundles", map[string]any{"name": "檯面", "items": editOf(order).Items}, http.StatusCreated, &bundle)
	if bundle.Items[0].SelectionID != 0 {
		t.Fatalf("bundle = %+v", bundle)
	}
}

func TestDeletingADraftReleasesItsSelections(t *testing.T) {
	t.Parallel()
	sc, counter, _, order := pricedPair(t)
	path := fmt.Sprintf("/api/change-orders/%d", order.ID)
	photo := sc.uploadPhoto(sc.caseID).ID
	input := editOf(order)
	input.PhotoIDs = []int64{photo}
	sc.saveOrder(order, input)
	sc.do(http.MethodPost, path+"/send", nil, http.StatusOK, nil)
	sc.do(http.MethodDelete, path, nil, http.StatusConflict, nil)
	sc.do(http.MethodPost, path+"/withdraw", nil, http.StatusOK, nil)
	sc.anonymous().do(http.MethodDelete, path, nil, http.StatusUnauthorized, nil)
	sc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	sc.do(http.MethodGet, path, nil, http.StatusNotFound, nil)
	sc.do(http.MethodDelete, path, nil, http.StatusNotFound, nil)
	if summary := sc.caseSummary(); summary.SelectionsToPrice != 2 || len(summary.ChangeDrafts) != 0 || sc.selections()[counter.ID].ChangeOrderID != nil {
		t.Fatalf("summary = %+v", summary)
	}
	if again := sc.toChangeOrder(http.StatusOK, counter.ID); len(again.Items) != 1 || len(again.PhotoIDs) != 0 {
		t.Fatalf("new draft = %+v", again)
	}
	*sc.clock = sc.clock.Add(time.Minute)
	sc.takeBack(counter.ID)
}

func TestDeletingADraftReopensWhatItCameFrom(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆內漏水要換管", Waiting: true})
	converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
	env.do(http.MethodDelete, fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID), nil, http.StatusNoContent, nil)
	if summary := env.summary(); summary.WaitingCrewIssues != 1 || len(summary.CrewChangeDrafts) != 0 {
		t.Fatalf("summary = %+v", summary)
	}
	if again := env.act(issue.ID, "change-order", nil, http.StatusOK); again.ChangeOrderID == nil {
		t.Fatal("the report must be convertible again")
	}

	client := env.anonymous()
	client.do(http.MethodPost, "/api/share/"+env.progressToken(env.caseID)+"/requests", map[string]any{"name": "王太太", "location": "主臥", "description": "想加插座"}, http.StatusCreated, nil)
	requests := func() []store.ClientRequest {
		var listed []store.ClientRequest
		env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", env.caseID), nil, http.StatusOK, &listed)
		return listed
	}
	var asked store.ClientRequest
	env.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", requests()[0].ID), nil, http.StatusOK, &asked)
	env.do(http.MethodDelete, fmt.Sprintf("/api/change-orders/%d", *asked.ChangeOrderID), nil, http.StatusNoContent, nil)
	if reopened := requests()[0]; reopened.Status != store.ClientRequestReceived || reopened.ChangeOrderID != nil || reopened.ResolvedAt != nil {
		t.Fatalf("request = %+v", reopened)
	}
}

func (sc selectionCase) changeOrders() []store.ChangeOrder {
	sc.t.Helper()
	var orders []store.ChangeOrder
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-orders", sc.caseID), nil, http.StatusOK, &orders)
	return orders
}

func draftedDifference(t *testing.T) (selectionCase, store.Selection, store.ChangeOrder) {
	t.Helper()
	sc := newOrderingCase(t)
	counter := sc.addSelection(sc.caseID, store.SelectionInput{Location: "廚房", Item: "檯面", Spec: "石英石", PriceDelta: delta(12000)})
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{counter.ID}})
	return sc, counter, sc.toChangeOrder(http.StatusOK, counter.ID)
}

func (sc selectionCase) takeBackAndChooseAgain(id int64) store.ChangeOrder {
	sc.t.Helper()
	*sc.clock = sc.clock.Add(time.Minute)
	sc.takeBack(id)
	*sc.clock = sc.clock.Add(time.Minute)
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{id}})
	return sc.toChangeOrder(http.StatusOK, id)
}

func TestTakingBackTheOnlyLineRemovesADraftNobodyWroteIn(t *testing.T) {
	t.Parallel()
	sc, counter, order := draftedDifference(t)
	*sc.clock = sc.clock.Add(time.Minute)
	sc.takeBack(counter.ID)
	if left := sc.changeOrders(); len(left) != 0 {
		t.Fatalf("empty draft stays: %+v", left)
	}
	if summary := sc.caseSummary(); len(summary.ChangeDrafts) != 0 {
		t.Fatalf("summary = %+v", summary)
	}
	if record := sc.takeBacks()[0]; record.ChangeOrderID != nil || record.Spec != "石英石" {
		t.Fatalf("history = %+v", record)
	}
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{counter.ID}})
	again := sc.toChangeOrder(http.StatusOK, counter.ID)
	if orders := sc.changeOrders(); len(orders) != 1 || again.Number != order.Number || again.Total != 12000 {
		t.Fatalf("orders = %+v", orders)
	}
}

func TestADraftTheDesignerWroteInIsKeptAndFilledAgain(t *testing.T) {
	t.Parallel()
	for name, test := range map[string]struct {
		write      func(sc selectionCase, input *store.ChangeOrderInput)
		title      string
		reasonHead string
	}{
		"title":      {write: func(_ selectionCase, input *store.ChangeOrderInput) { input.Title = "廚房升級" }, title: "廚房升級"},
		"reason":     {write: func(_ selectionCase, input *store.ChangeOrderInput) { input.Reason += "\n工期不變" }, title: "廚房 檯面 選材價差", reasonHead: "工期不變\n"},
		"extra days": {write: func(_ selectionCase, input *store.ChangeOrderInput) { input.ExtraDays = 2 }, title: "廚房 檯面 選材價差"},
		"reply days": {write: func(_ selectionCase, input *store.ChangeOrderInput) { input.ReplyDays = 3 }, title: "廚房 檯面 選材價差"},
		"photo": {write: func(sc selectionCase, input *store.ChangeOrderInput) {
			input.PhotoIDs = []int64{sc.uploadPhoto(sc.caseID).ID}
		}, title: "廚房 檯面 選材價差"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			sc, counter, order := draftedDifference(t)
			input := editOf(order)
			test.write(sc, &input)
			saved := sc.saveOrder(order, input)
			again := sc.takeBackAndChooseAgain(counter.ID)
			if orders := sc.changeOrders(); len(orders) != 1 || again.ID != order.ID {
				t.Fatalf("orders = %+v", orders)
			}
			if again.Title != test.title || again.Reason != test.reasonHead+order.Reason || again.Total != 12000 || len(again.Items) != 1 ||
				again.ExtraDays != saved.ExtraDays || again.ReplyDays != saved.ReplyDays || !slices.Equal(again.PhotoIDs, saved.PhotoIDs) {
				t.Fatalf("filled again = %+v", again)
			}
		})
	}
}

func TestADraftEmptiedByHandIsUsedForTheNextDifference(t *testing.T) {
	t.Parallel()
	sc, _, floor, order := pricedPair(t)
	written := sc.saveOrder(order, store.ChangeOrderInput{Title: order.Title, Reason: order.Reason, PhotoIDs: []int64{}})
	sc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/park", written.ID), nil, http.StatusOK, nil)
	again := sc.toChangeOrder(http.StatusOK, floor.ID)
	if again.ID != order.ID || again.Parked || again.Title != "客廳 地板 選材價差" || strings.Count(again.Reason, "地板") != 1 || strings.Contains(again.Reason, "檯面") || again.Total != 3000 {
		t.Fatalf("filled again = %+v", again)
	}
	own := sc.saveOrder(again, store.ChangeOrderInput{Title: "客廳", PhotoIDs: []int64{}})
	var ownDraft store.ChangeOrder
	sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", sc.caseID), store.ChangeOrderInput{Title: "設計師自己開的", PhotoIDs: []int64{}}, http.StatusCreated, &ownDraft)
	sc.do(http.MethodDelete, fmt.Sprintf("/api/change-orders/%d", own.ID), nil, http.StatusNoContent, nil)
	if next := sc.toChangeOrder(http.StatusOK, floor.ID); next.ID == ownDraft.ID || sc.changeOrder(ownDraft.ID).Title != "設計師自己開的" {
		t.Fatalf("a draft the designer opened was taken: %+v", next)
	}
}
