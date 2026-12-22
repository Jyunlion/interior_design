package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientAnswersSomeSelectionsAndLeavesTheRestWaiting(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "超耐磨", Trade: "泥作", PriceDelta: delta(500)})
	wall := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "亮面白", Trade: "泥作", PriceDelta: delta(9000)})
	matte := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "霧面白", Trade: "泥作"})
	mirror := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "鏡櫃", Spec: "白色", Trade: "木作"})
	crewLink := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-04", EndsOn: "2026-12-06"}))
	sc.markShareSent(sc.link)
	*sc.clock = sc.clock.Add(24 * time.Hour)
	sc.login()
	sc.remindSelections(sc.caseID, http.StatusOK)
	*sc.clock = sc.clock.Add(time.Hour)

	sc.answer(http.StatusBadRequest, confirmRequest{PriceTotal: delta(0)})
	sc.answer(http.StatusBadRequest, confirmRequest{Replies: []store.SelectionReply{{SelectionID: wall.ID, Comment: "只留言沒有選"}}})
	sc.answer(http.StatusConflict, confirmRequest{Choices: []int64{floor.ID}, PriceTotal: delta(9500)})
	partial := confirmRequest{Choices: []int64{floor.ID}, Replies: []store.SelectionReply{{SelectionID: mirror.ID, None: true}}, PriceTotal: delta(500)}
	sc.answer(http.StatusOK, partial)
	repliedAt := *sc.clock
	sc.answer(http.StatusConflict, partial)

	listed := sc.selections()
	want := map[int64]store.SelectionStatus{floor.ID: store.SelectionConfirmed, mirror.ID: store.SelectionRejected, wall.ID: store.SelectionDraft, matte.ID: store.SelectionDraft}
	for id, status := range want {
		if listed[id].Status != status {
			t.Fatalf("selection %d = %s, want %s", id, listed[id].Status, status)
		}
	}
	summary := sc.caseSummary()
	if summary.PendingSelections != 1 {
		t.Fatalf("pending = %d, want the one unanswered item", summary.PendingSelections)
	}
	gap := summary.CrewReadiness[0].Gaps[0]
	if gap.Kind != store.GapSelections || len(gap.Names) != 1 || gap.Names[0] != "客浴 壁磚" {
		t.Fatalf("readiness gap = %+v", gap)
	}
	assertCrewSelections(t, sc.crewSelections(crewLink), []shareCrewSelection{
		{Location: "客浴", Item: "壁磚", PhotoIDs: []int64{}, Waiting: true},
		{Location: "客廳", Item: "地板", Spec: "超耐磨", PhotoIDs: []int64{}, PriceUnsigned: true},
	})
	todo := todoOfKind(t, sc.designerTodos(sc.caseID), todoSelections)
	if todo.Count != 1 || todo.Since == nil || !todo.Since.Equal(repliedAt) || todo.LastRemindedAt != nil || todo.RemindCount != 0 {
		t.Fatalf("the wait for the rest starts at the client's reply: %+v", todo)
	}
	if summary.SelectionRemindsDue != 0 {
		t.Fatal("a client who just answered must not be reminded right away")
	}
	*sc.clock = sc.clock.Add(3 * 24 * time.Hour)
	sc.login()
	if summary = sc.caseSummary(); summary.SelectionRemindsDue != 1 {
		t.Fatalf("reminders due three days after the partial reply = %d, want 1", summary.SelectionRemindsDue)
	}
	sc.remindSelections(sc.caseID, http.StatusOK)

	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{matte.ID}, PriceTotal: delta(0)})
	if summary = sc.caseSummary(); summary.PendingSelections != 0 || sc.selections()[wall.ID].Status != store.SelectionDeclined {
		t.Fatalf("after the second reply: %+v", summary)
	}
}

func TestPartialReplyConflictsOnlyWhenAnAnsweredOptionChanged(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地板", Spec: "超耐磨", PriceDelta: delta(500)})
	tap := sc.addSelection(sc.caseID, store.SelectionInput{Item: "龍頭", Spec: "霧黑", PriceDelta: delta(0)})
	wall := sc.addSelection(sc.caseID, store.SelectionInput{Item: "壁磚", Spec: "亮面白", PriceDelta: delta(100)})
	sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", wall.ID), store.SelectionInput{Item: "壁磚", Spec: "亮面白", PriceDelta: delta(200)}, http.StatusOK, nil)
	sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", floor.ID), store.SelectionInput{Item: "地板", Spec: "超耐磨", PriceDelta: delta(700)}, http.StatusOK, nil)
	sc.answer(http.StatusConflict, confirmRequest{Choices: []int64{floor.ID, tap.ID}, PriceTotal: delta(500)})
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{tap.ID}, PriceTotal: delta(0)})
	sc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", floor.ID), nil, http.StatusNoContent, nil)
	sc.answer(http.StatusConflict, confirmRequest{Choices: []int64{floor.ID}, PriceTotal: delta(700)})
	if waiting := sc.waitingSelections(sc.caseID); len(waiting) != 1 || waiting[0] != wall.ID {
		t.Fatalf("waiting = %v", waiting)
	}
}

func TestTwoSubmitsAtOnceConfirmSelectionsOnce(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Item: "地板", Spec: "超耐磨"})
	sc.addSelection(sc.caseID, store.SelectionInput{Item: "壁磚", Spec: "亮面白"})
	reply := shareWrite{method: http.MethodPost, path: "/api/share/" + sc.link + "/confirm", body: fmt.Sprintf(`{"name":"陳小姐","choices":[%d],"priceTotal":0}`, floor.ID)}
	if statuses := sc.anonymous().statusesAtOnce(reply, reply); !slices.Equal(statuses, []int{http.StatusOK, http.StatusConflict}) {
		t.Fatalf("statuses = %v, want one 200 and one 409", statuses)
	}
}
