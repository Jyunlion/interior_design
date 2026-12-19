package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) pendingSettlementCase() (int64, store.SettlementRecord) {
	tc.t.Helper()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(caseID, 60000, 40000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 60000, PaidOn: "2026-11-02"}, http.StatusOK, nil)
	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	return caseID, record
}

func settlementTodos(todos []designerTodoResponse) []designerTodoResponse {
	var found []designerTodoResponse
	for _, todo := range todos {
		if todo.Kind == todoSettlement {
			found = append(found, todo)
		}
	}
	return found
}

func TestSettlementClientTodo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, record := tc.pendingSettlementCase()
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	todos := settlementTodos(tc.designerTodos(caseID))
	if len(todos) != 1 || todos[0].Title != "結算單 第 1 版" || todos[0].Amount != 40000 || todos[0].Token != record.ShareToken ||
		todos[0].TargetID != record.ID || todos[0].Since == nil {
		t.Fatalf("pending settlement todo: %+v", todos)
	}
	if summary := todoSummary(tc.progressTodos(progress.Token)); summary != "settlement|結算單 第 1 版|40000||false|0|true" {
		t.Fatalf("progress todos: %s", summary)
	}

	tc.approvedChangeOrder(caseID, "追加層板", 1000, 5000)
	if todos := settlementTodos(tc.designerTodos(caseID)); len(todos) != 0 {
		t.Fatalf("stale settlement must not be listed: %+v", todos)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 0 {
		t.Fatalf("stale settlement counted on list: %+v", summary)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	if todos := settlementTodos(tc.designerTodos(caseID)); len(todos) != 1 || todos[0].Amount != 45000 {
		t.Fatalf("refreshed settlement todo: %+v", todos)
	}

	tc.do(http.MethodDelete, "/api/share-links/"+record.ShareToken, nil, http.StatusNoContent, nil)
	if todos := settlementTodos(tc.designerTodos(caseID)); len(todos) != 0 {
		t.Fatalf("revoked settlement link listed: %+v", todos)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	todos = settlementTodos(tc.designerTodos(caseID))
	if len(todos) != 1 || todos[0].Token != record.ShareToken {
		t.Fatalf("new link should list the settlement again: %+v", todos)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	if todos := settlementTodos(tc.designerTodos(caseID)); len(todos) != 0 {
		t.Fatalf("confirmed settlement listed: %+v", todos)
	}
}

func TestCaseExportIncludesSettlements(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, record := tc.pendingSettlementCase()
	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Settlements) != 1 || export.Settlements[0].ID != record.ID || export.Settlements[0].Settlement.DueNow != 40000 ||
		export.Settlements[0].ShareToken != record.ShareToken || export.Settlements[0].Changed {
		t.Fatalf("export settlements: %+v", export.Settlements)
	}
	empty := tc.newCase("無結算")
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", empty), nil, http.StatusOK, &export)
	if export.Settlements == nil || len(export.Settlements) != 0 {
		t.Fatalf("empty export settlements: %+v", export.Settlements)
	}
}
