package httpapi

import (
	"fmt"
	"net/http"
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
