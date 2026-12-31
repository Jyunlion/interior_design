package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func orderPath(id int64, action string) string {
	return strings.TrimSuffix(fmt.Sprintf("/api/change-orders/%d/%s", id, action), "/")
}

func (tc *testClient) sendOrder(id int64) store.ChangeOrder {
	tc.t.Helper()
	var sent store.ChangeOrder
	tc.do(http.MethodPost, orderPath(id, "send"), nil, http.StatusOK, &sent)
	return sent
}

func (tc *testClient) declineOrder(id int64, reason string) store.ChangeOrder {
	tc.t.Helper()
	sent := tc.sendOrder(id)
	*tc.clock = tc.clock.Add(time.Minute)
	tc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/reject", rejectRequest{Name: "林小姐", Reason: reason}, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Minute)
	return tc.changeOrder(id)
}

func (tc *testClient) reviseOrder(id int64) store.ChangeOrder {
	tc.t.Helper()
	var revision store.ChangeOrder
	tc.do(http.MethodPost, orderPath(id, "revise"), nil, http.StatusOK, &revision)
	return revision
}

func (tc *testClient) newOrder(caseID int64, photoIDs ...int64) store.ChangeOrder {
	tc.t.Helper()
	input := map[string]any{"title": "加做書櫃", "reason": "客廳收納不夠", "extraDays": 3, "replyDays": 7, "photoIds": photoIDs, "items": []map[string]any{item("木作", "書櫃", "式", 1000, 9000), item("油漆", "書櫃噴漆", "式", -1000, 2000)}}
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), input, http.StatusCreated, &order)
	return order
}

func TestADeclinedChangeOrderIsCopiedIntoANewDraftAndStaysAsItWas(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	original := tc.newOrder(caseID, tc.uploadPhoto(caseID).ID)
	tc.do(http.MethodPost, orderPath(original.ID, "revise"), nil, http.StatusConflict, nil)
	declined := tc.declineOrder(original.ID, "太貴了")

	revision := tc.reviseOrder(declined.ID)
	if revision.Status != store.ChangeOrderDraft || revision.Number != declined.Number+1 || revision.ShareToken != "" || revision.SentAt != nil || revision.DecidedAt != nil || revision.RejectReason != "" {
		t.Fatalf("the revision is a fresh draft: %+v", revision)
	}
	if revision.Title != declined.Title || revision.Reason != declined.Reason || revision.ExtraDays != 3 || revision.ReplyDays != 7 || revision.Total != declined.Total || !slices.Equal(revision.Items, declined.Items) {
		t.Fatalf("revision = %+v, declined = %+v", revision, declined)
	}
	if revision.Revises == nil || *revision.Revises != (store.ChangeOrderRef{ID: declined.ID, Number: declined.Number, Status: store.ChangeOrderRejected, RejectReason: "太貴了"}) {
		t.Fatalf("revises = %+v", revision.Revises)
	}
	if len(revision.PhotoIDs) != 1 || revision.PhotoIDs[0] == declined.PhotoIDs[0] {
		t.Fatalf("the photo is copied, not moved: %v, %v", revision.PhotoIDs, declined.PhotoIDs)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", revision.PhotoIDs[0]), nil, http.StatusOK, nil)

	edited := editOf(revision)
	edited.Items[0].UnitPrice, edited.PhotoIDs = 7000, []int64{}
	tc.do(http.MethodPut, orderPath(revision.ID, ""), edited, http.StatusOK, nil)
	sent := tc.sendOrder(revision.ID)
	kept := tc.changeOrder(declined.ID)
	if kept.RevisedBy == nil || kept.RevisedBy.ID != revision.ID || kept.RevisedBy.Status != store.ChangeOrderSent {
		t.Fatalf("revised by = %+v", kept.RevisedBy)
	}
	if kept.Status != store.ChangeOrderRejected || kept.RejectReason != "太貴了" || kept.Total != declined.Total || !slices.Equal(kept.Items, declined.Items) || !slices.Equal(kept.PhotoIDs, declined.PhotoIDs) || kept.ShareToken != declined.ShareToken || kept.ShareToken == sent.ShareToken {
		t.Fatalf("the declined order changed: %+v", kept)
	}
	for _, token := range []string{declined.ShareToken, sent.ShareToken} {
		var view shareView
		tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		if view.ChangeOrder.Revises != nil || view.ChangeOrder.RevisedBy != nil {
			t.Fatalf("the client sees %+v", view.ChangeOrder)
		}
	}
	tc.do(http.MethodPost, orderPath(sent.ID, "revise"), nil, http.StatusConflict, nil)
	tc.anonymous().do(http.MethodPost, orderPath(declined.ID, "revise"), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/change-orders/99999/revise", nil, http.StatusNotFound, nil)
}

func TestTappingReviseTwiceMakesOneDraft(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	declined := tc.declineOrder(tc.newOrder(caseID, tc.uploadPhoto(caseID).ID).ID, "")
	ids := make([]int64, 4)
	var taps sync.WaitGroup
	for i := range ids {
		taps.Go(func() { ids[i] = tc.reviseOrder(declined.ID).ID })
	}
	taps.Wait()
	var orders []store.ChangeOrder
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-orders", caseID), nil, http.StatusOK, &orders)
	if len(orders) != 2 || len(slices.Compact(ids)) != 1 || tc.reviseOrder(declined.ID).ID != ids[0] {
		t.Fatalf("ids = %v, orders = %+v", ids, orders)
	}
	if orders[1].RevisedBy == nil || orders[0].Revises == nil || len(orders[0].PhotoIDs) != 1 {
		t.Fatalf("listed = %+v", orders)
	}
}

func TestDeletingTheRevisionLeavesTheDeclinedOrderReadyToReviseAgain(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	declined := tc.declineOrder(tc.newOrder(tc.newCase("林宅")).ID, "太貴了")
	first := tc.reviseOrder(declined.ID)
	tc.do(http.MethodDelete, orderPath(first.ID, ""), nil, http.StatusNoContent, nil)
	if back := tc.changeOrder(declined.ID); back.RevisedBy != nil {
		t.Fatalf("revised by = %+v", back.RevisedBy)
	}
	second := tc.reviseOrder(declined.ID)
	again := tc.reviseOrder(tc.declineOrder(second.ID, "還是太貴").ID)
	if second.ID == first.ID || again.Revises == nil || again.Revises.ID != second.ID || again.Revises.RejectReason != "還是太貴" {
		t.Fatalf("second = %+v, again = %+v", second, again)
	}
}

func TestACrewReportFollowsTheRevisedChangeOrder(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆內漏水", Waiting: true})
	draft := *env.act(issue.ID, "change-order", nil, http.StatusOK).ChangeOrderID
	env.do(http.MethodPut, orderPath(draft, ""), map[string]any{"title": "換水管", "photoIds": []int64{}, "items": []map[string]any{item("水電", "換水管", "式", 1000, 9000)}}, http.StatusOK, nil)
	declined := env.declineOrder(draft, "太貴了")
	if told := env.summary().CrewResultsToTell; !slices.Equal(told, []int64{declined.ID}) {
		t.Fatalf("the crew has to hear the client said no: %v", told)
	}
	env.act(issue.ID, "dismiss-result", nil, http.StatusOK)

	revision := env.reviseOrder(declined.ID)
	moved, summary := env.issue(issue.ID), env.summary()
	if moved.ChangeOrderID == nil || *moved.ChangeOrderID != revision.ID || moved.ResultUntold || len(summary.CrewResultsToTell) != 0 || !slices.Equal(summary.CrewChangeDrafts, []int64{revision.ID}) {
		t.Fatalf("moved = %+v, results = %v, drafts = %v", moved, summary.CrewResultsToTell, summary.CrewChangeDrafts)
	}
	env.do(http.MethodPost, orderPath(revision.ID, "park"), nil, http.StatusOK, nil)
	env.do(http.MethodDelete, orderPath(revision.ID, ""), nil, http.StatusNoContent, nil)
	if back := env.issue(issue.ID); *back.ChangeOrderID != declined.ID || back.Status != store.CrewIssueHandled || back.HandledAt == nil || back.ResultUntold {
		t.Fatalf("after deleting the revision: %+v", back)
	}

	sent := env.sendOrder(env.reviseOrder(declined.ID).ID)
	*env.clock = env.clock.Add(time.Minute)
	signature, _ := signaturePNG(t)
	env.crew.do(http.MethodPost, "/api/share/"+sent.ShareToken+"/confirm", map[string]string{"name": "林小姐", "signature": signature}, http.StatusOK, nil)
	if told := env.summary().CrewResultsToTell; !slices.Equal(told, []int64{sent.ID}) {
		t.Fatalf("the earlier dismissal must not hide the new answer: %v", told)
	}
}

func TestAClientRequestFollowsTheRevisedChangeOrder(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.progressToken(caseID)+"/requests", store.ClientRequestInput{Location: "廚房", Description: "多兩個插座", Name: "林小姐"}, http.StatusCreated, nil)
	request := func() store.ClientRequest {
		var requests []store.ClientRequest
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", caseID), nil, http.StatusOK, &requests)
		return requests[0]
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", request().ID), nil, http.StatusOK, nil)
	draft := *request().ChangeOrderID
	tc.do(http.MethodPut, orderPath(draft, ""), map[string]any{"title": "廚房插座", "photoIds": []int64{}, "items": []map[string]any{item("水電", "插座", "個", 2000, 1200)}}, http.StatusOK, nil)
	declined := tc.declineOrder(draft, "")
	revision := tc.reviseOrder(declined.ID)
	if moved := request(); *moved.ChangeOrderID != revision.ID || moved.Status != store.ClientRequestConverted {
		t.Fatalf("request = %+v", moved)
	}
	tc.do(http.MethodDelete, orderPath(revision.ID, ""), nil, http.StatusNoContent, nil)
	if back := request(); *back.ChangeOrderID != declined.ID || back.Status != store.ClientRequestConverted {
		t.Fatalf("request = %+v", back)
	}
}

func TestSelectionPriceLinesMoveToTheRevisionOnlyWhileTheAnswerStands(t *testing.T) {
	t.Parallel()
	sc, counter, floor, order := pricedPair(t)
	declined := sc.declineOrder(order.ID, "先不換")
	revision := sc.reviseOrder(declined.ID)
	listed := sc.selections()
	if len(revision.Items) != 2 || *listed[counter.ID].ChangeOrderID != revision.ID || *listed[floor.ID].ChangeOrderID != revision.ID {
		t.Fatalf("revision = %+v, selections = %+v", revision, listed)
	}
	if kept := sc.changeOrder(declined.ID); !slices.Equal(kept.Items, declined.Items) {
		t.Fatalf("declined = %+v", kept.Items)
	}
	sc.do(http.MethodDelete, orderPath(revision.ID, ""), nil, http.StatusNoContent, nil)
	if back := sc.selections()[counter.ID]; back.ChangeOrderID == nil || *back.ChangeOrderID != declined.ID {
		t.Fatalf("selection after deleting the revision = %+v", back)
	}

	sc.addSelection(sc.caseID, store.SelectionInput{Location: "廚房", Item: "檯面", Spec: "美耐板", PriceDelta: delta(2000)})
	again := sc.reviseOrder(declined.ID)
	if len(again.Items) != 1 || again.Items[0].SelectionID != floor.ID || again.Total != 3000 {
		t.Fatalf("a price the client is choosing again is left out: %+v", again)
	}
}
