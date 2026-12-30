package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestFinishedCrewLearnsThePayIsNotFilledInYet(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-01", EndsOn: "2026-12-02"})
	token := tc.assignmentLink(visit)
	client := tc.anonymous()
	expectAwaiting := func(when string, want bool) {
		t.Helper()
		var view shareView
		client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		if view.Crew.AwaitsPay != want {
			t.Fatalf("%s: awaitsPay = %v, want %v", when, view.Crew.AwaitsPay, want)
		}
	}

	expectAwaiting("before finishing", false)
	client.do(http.MethodPost, "/api/share/"+token+"/done", map[string]any{"name": "阿明", "note": "", "photoIds": []int64{}}, http.StatusOK, nil)
	expectAwaiting("finished without agreed pay", true)

	expense := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-03", Payee: "阿明", Trade: "水電", Amount: 30000})
	expectAwaiting("paid directly", false)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", expense.ID), nil, http.StatusNoContent, nil)
	expectAwaiting("the direct payment taken back", true)

	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/agreed-pay", visit), map[string]any{"agreedPay": 65000}, http.StatusOK, nil)
	expectAwaiting("agreed pay filled in", false)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/agreed-pay", visit), map[string]any{"agreedPay": nil, "dayRate": 3000}, http.StatusOK, nil)
	expectAwaiting("paid by the day", false)
}

func TestHomeListsConfirmedCrewsWhosePayWasNeverSet(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	finish := func(trade, name string) int64 {
		visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, CrewName: name, StartsOn: "2026-12-01", EndsOn: "2026-12-02"})
		tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(visit)+"/done", map[string]any{"name": name, "note": "", "photoIds": []int64{}}, http.StatusOK, nil)
		return visit
	}
	expect := func(when string, want ...int64) {
		t.Helper()
		summary := tc.listedCases()[caseID]
		if !slices.Equal(summary.CrewPayUnset, want) || (summary.WaitingSince["crewPayUnset"] != "") != (len(want) > 0) {
			t.Fatalf("%s: pay unset = %v since %q, want %v", when, summary.CrewPayUnset, summary.WaitingSince["crewPayUnset"], want)
		}
	}
	confirm := func(visit int64) {
		tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", visit), map[string]any{"confirmed": true}, http.StatusOK, nil)
	}
	wiring, tiling := finish("水電", "阿明"), finish("泥作", "阿土")

	expect("waiting for the designer to confirm")
	confirm(wiring)
	confirm(tiling)
	expect("confirmed", wiring, tiling)

	expense := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-03", Payee: "阿明", Trade: "水電", Amount: 30000})
	expect("paid directly", tiling)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", expense.ID), nil, http.StatusNoContent, nil)
	expect("the direct payment taken back", wiring, tiling)

	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/agreed-pay", wiring), map[string]any{"agreedPay": 65000}, http.StatusOK, nil)
	expect("pay filled in", tiling)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/pay-skipped", tiling), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/schedule/999999/pay-skipped", nil, http.StatusNotFound, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/pay-skipped", tiling), nil, http.StatusOK, nil)
	expect("left open on purpose")

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+tc.assignmentLink(tiling), nil, http.StatusOK, &view)
	if !view.Crew.AwaitsPay {
		t.Fatal("the crew still waits for the pay the designer left open")
	}
}
