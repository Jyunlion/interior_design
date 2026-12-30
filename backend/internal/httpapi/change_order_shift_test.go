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
	path := fmt.Sprintf("/api/schedule/%d/shift", shift.VisitID)
	var plan store.CrewShiftPlan
	env.do(http.MethodGet, fmt.Sprintf("%s?startsOn=%s&endsOn=%s", path, shift.StartsOn, shift.EndsOn), nil, http.StatusOK, &plan)
	env.do(http.MethodPost, path, store.CrewShiftInput{StartsOn: shift.StartsOn, EndsOn: shift.EndsOn, Picked: []int64{env.later}, Version: plan.Version, ChangeOrderID: env.order.ID}, http.StatusOK, nil)
	if start := env.startOf(env.later); start != "2026-12-23" {
		t.Fatalf("later crew starts on %s", start)
	}
	if shift := env.offered(); shift != nil {
		t.Fatalf("already shifted: %+v", shift)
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
