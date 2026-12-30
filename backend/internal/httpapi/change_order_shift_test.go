package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type orderShiftEnv struct {
	crewIssueEnv
	later int64
	order store.ChangeOrder
}

func newOrderShiftEnv(t *testing.T, extraDays int) orderShiftEnv {
	env := newCrewIssueEnv(t)
	later := env.assign(env.caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "小陳", StartsOn: "2026-12-21", EndsOn: "2026-12-23"})
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆內漏水", Waiting: true})
	converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
	path := fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID)
	env.do(http.MethodPut, path, map[string]any{"title": "換水管", "extraDays": extraDays, "photoIds": []int64{}, "items": []map[string]any{item("水電", "換水管", "式", 1000, 9000)}}, http.StatusOK, nil)
	var order store.ChangeOrder
	env.do(http.MethodPost, path+"/send", nil, http.StatusOK, &order)
	*env.clock = env.clock.Add(time.Minute)
	return orderShiftEnv{crewIssueEnv: env, later: later, order: order}
}

func (env orderShiftEnv) clientSigns() {
	env.t.Helper()
	signature, _ := signaturePNG(env.t)
	env.crew.do(http.MethodPost, "/api/share/"+env.order.ShareToken+"/confirm", map[string]string{"name": "林小姐", "signature": signature}, http.StatusOK, nil)
}

func (env orderShiftEnv) offered() *store.ChangeOrderShift {
	env.t.Helper()
	var view designerChangeOrder
	env.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", env.order.ID), nil, http.StatusOK, &view)
	if listed := slices.Contains(env.summary().ChangeOrdersToShift, env.order.ID); listed != (view.Shift != nil) {
		env.t.Fatalf("the reminder and the change order disagree: %v, %+v", listed, view.Shift)
	}
	return view.Shift
}

func (env orderShiftEnv) accept(shift *store.ChangeOrderShift) store.ShiftNotice {
	env.t.Helper()
	path := fmt.Sprintf("/api/schedule/%d/shift", shift.VisitID)
	var plan store.CrewShiftPlan
	env.do(http.MethodGet, fmt.Sprintf("%s?startsOn=%s&endsOn=%s", path, shift.StartsOn, shift.EndsOn), nil, http.StatusOK, &plan)
	var notice store.ShiftNotice
	env.do(http.MethodPost, path, store.CrewShiftInput{StartsOn: shift.StartsOn, EndsOn: shift.EndsOn, Picked: []int64{env.later}, Version: plan.Version, ChangeOrderIDs: shift.OrderIDs}, http.StatusOK, &notice)
	return notice
}

func (env orderShiftEnv) signedOrder(extraDays int) orderShiftEnv {
	env.t.Helper()
	input := map[string]any{"title": "加做書櫃", "extraDays": extraDays, "photoIds": []int64{}, "items": []map[string]any{item("木作", "書櫃", "式", 1000, 9000)}}
	var order store.ChangeOrder
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", env.caseID), input, http.StatusCreated, &order)
	env.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	*env.clock = env.clock.Add(time.Minute)
	env.order = order
	env.clientSigns()
	return env
}

func (env orderShiftEnv) startOf(id int64) string {
	env.t.Helper()
	var visits []store.CrewAssignment
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", env.caseID), nil, http.StatusOK, &visits)
	for _, visit := range visits {
		if visit.ID == id {
			return visit.StartsOn
		}
	}
	env.t.Fatalf("no visit %d", id)
	return ""
}

func TestSignedExtraDaysOfferToShiftTheSchedule(t *testing.T) {
	t.Parallel()
	env := newOrderShiftEnv(t, 2)
	if shift := env.offered(); shift != nil {
		t.Fatalf("the client has not decided: %+v", shift)
	}
	env.clientSigns()
	shift := env.offered()
	if shift == nil || shift.VisitID != 1 || shift.StartsOn != "2026-12-14" || shift.EndsOn != "2026-12-18" {
		t.Fatalf("extend the crew that found the problem by two working days: %+v", shift)
	}
	if start := env.startOf(env.later); start != "2026-12-21" {
		t.Fatalf("nothing moves by itself: %s", start)
	}
	env.accept(shift)
	if start := env.startOf(env.later); start != "2026-12-23" {
		t.Fatalf("later crew starts on %s", start)
	}
	if shift := env.offered(); shift != nil {
		t.Fatalf("already shifted: %+v", shift)
	}
}

func TestUndoingTheShiftOffersItAgain(t *testing.T) {
	t.Parallel()
	env := newOrderShiftEnv(t, 2)
	env.clientSigns()
	before := env.offered()
	notice := env.accept(before)
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/shift-undo", env.caseID), store.CrewShiftUndoInput{Key: notice.Key}, http.StatusNoContent, nil)
	if start := env.startOf(env.later); start != "2026-12-21" {
		t.Fatalf("undone: %s", start)
	}
	if again := env.offered(); again == nil || !slices.Equal(again.OrderIDs, before.OrderIDs) || again.EndsOn != before.EndsOn {
		t.Fatalf("the added days still need a decision: %+v", again)
	}
}

func TestUndoLeavesADismissedOfferAlone(t *testing.T) {
	t.Parallel()
	first := newOrderShiftEnv(t, 2)
	first.clientSigns()
	first.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/shift-settled", first.order.ID), nil, http.StatusOK, nil)
	second := first.signedOrder(1)
	notice := second.accept(second.offered())
	second.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/shift-undo", second.caseID), store.CrewShiftUndoInput{Key: notice.Key}, http.StatusNoContent, nil)
	if shift := first.offered(); shift != nil {
		t.Fatalf("already dismissed: %+v", shift)
	}
	if shift := second.offered(); shift == nil || shift.ExtraDays != 1 {
		t.Fatalf("only the undone one comes back: %+v", shift)
	}
}

func TestTwoSignedChangeOrdersAreShiftedTogether(t *testing.T) {
	t.Parallel()
	first := newOrderShiftEnv(t, 2)
	first.clientSigns()
	second := first.signedOrder(1)
	for _, env := range []orderShiftEnv{first, second} {
		shift := env.offered()
		if shift == nil || shift.ExtraDays != 3 || !slices.Equal(shift.OrderIDs, []int64{first.order.ID, second.order.ID}) {
			t.Fatalf("ask once for both: %+v", shift)
		}
	}
	first.accept(second.offered())
	if start := first.startOf(first.later); start != "2026-12-24" {
		t.Fatalf("three working days later: %s", start)
	}
	if first.offered() != nil || second.offered() != nil {
		t.Fatal("both are settled")
	}
}

func TestShiftOfferCanBeDismissed(t *testing.T) {
	t.Parallel()
	env := newOrderShiftEnv(t, 2)
	path := fmt.Sprintf("/api/change-orders/%d/shift-settled", env.order.ID)
	env.do(http.MethodPost, path, nil, http.StatusNotFound, nil)
	env.clientSigns()
	env.do(http.MethodPost, path, nil, http.StatusOK, nil)
	if shift := env.offered(); shift != nil {
		t.Fatalf("dismissed: %+v", shift)
	}
	if start := env.startOf(env.later); start != "2026-12-21" {
		t.Fatalf("dismissing moved the schedule: %s", start)
	}
}

func TestNoShiftOfferWithoutExtraDaysOrLaterCrews(t *testing.T) {
	t.Parallel()
	t.Run("no extra days", func(t *testing.T) {
		t.Parallel()
		env := newOrderShiftEnv(t, 0)
		env.clientSigns()
		if shift := env.offered(); shift != nil {
			t.Fatalf("offered: %+v", shift)
		}
	})
	t.Run("nobody comes later", func(t *testing.T) {
		t.Parallel()
		env := newOrderShiftEnv(t, 2)
		env.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", env.later), nil, http.StatusNoContent, nil)
		env.clientSigns()
		if shift := env.offered(); shift != nil {
			t.Fatalf("offered: %+v", shift)
		}
	})
}

func TestFinishedCrewIsNotToldTheClientDecision(t *testing.T) {
	t.Parallel()
	env := newOrderShiftEnv(t, 0)
	env.clientSigns()
	if waiting := env.summary().CrewResultsToTell; !slices.Equal(waiting, []int64{env.order.ID}) {
		t.Fatalf("the crew is still working: %v", waiting)
	}
	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	if waiting := env.summary().CrewResultsToTell; len(waiting) != 0 || env.issue(1).ResultUntold {
		t.Fatalf("the crew already left: %v", waiting)
	}
	env.do(http.MethodPost, "/api/schedule/1/rework", map[string]any{"note": "補一段"}, http.StatusOK, nil)
	if waiting := env.summary().CrewResultsToTell; !slices.Equal(waiting, []int64{env.order.ID}) {
		t.Fatalf("called back to work, so the decision matters again: %v", waiting)
	}
}
