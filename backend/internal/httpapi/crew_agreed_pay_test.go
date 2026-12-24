package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func agreedPay(amount int64) *int64 {
	return &amount
}

func (tc *testClient) caseScheduleEntry(caseID, assignmentID int64) caseCrewAssignment {
	tc.t.Helper()
	var schedule []caseCrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	for _, entry := range schedule {
		if entry.ID == assignmentID {
			return entry
		}
	}
	tc.t.Fatalf("assignment %d not in schedule %+v", assignmentID, schedule)
	return caseCrewAssignment{}
}

func TestCrewAgreedPayShowsClaimedSoFarOnOwnLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	input := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-18"}

	input.AgreedPay = agreedPay(-1)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusBadRequest, nil)
	input.AgreedPay = agreedPay(store.MaxCrewClaimAmount + 1)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusBadRequest, nil)
	input.AgreedPay = agreedPay(65000)
	plumbing := tc.assign(caseID, input)
	other := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿華", StartsOn: "2026-12-19", AgreedPay: agreedPay(120000)})
	token := tc.assignmentLink(plumbing)
	otherToken := tc.assignmentLink(other)
	client := tc.anonymous()

	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Crew.Pay == nil || view.Crew.Pay.Agreed != 65000 || view.Crew.Pay.Claimed != 0 || view.Crew.Pay.Ack != nil {
		t.Fatalf("pay before claims: %+v", view.Crew.Pay)
	}
	claim := func(amount int64, description string) {
		client.do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿明", "amount": amount, "description": description}, http.StatusCreated, &view)
	}
	claim(30000, "第一期")
	claim(5000, "材料")
	claim(40000, "超過議定也能送")
	client.do(http.MethodPost, "/api/share/"+otherToken+"/crew-claims", map[string]any{"name": "阿華", "amount": 9000, "description": "櫃體"}, http.StatusCreated, nil)
	ids := map[string]int64{}
	for _, c := range view.Crew.Claims {
		ids[c.Description] = c.ID
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", ids["材料"]), map[string]any{"reason": "已含"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", ids["第一期"]), map[string]any{"amount": 30000, "spentOn": "2026-12-01"}, http.StatusOK, nil)

	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Crew.Pay.Agreed != 65000 || view.Crew.Pay.Claimed != 70000 {
		t.Fatalf("pay counts pending and recorded but not returned claims: %+v", view.Crew.Pay)
	}
	entry := tc.caseScheduleEntry(caseID, plumbing)
	if entry.AgreedPay == nil || *entry.AgreedPay != 65000 || entry.ClaimedPay != 70000 {
		t.Fatalf("designer schedule pay: %+v %d", entry.AgreedPay, entry.ClaimedPay)
	}

	input.AgreedPay = agreedPay(0)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", plumbing), input, http.StatusOK, nil)
	if entry := tc.caseScheduleEntry(caseID, plumbing); entry.AgreedPay != nil {
		t.Fatalf("zero clears agreed pay: %+v", *entry.AgreedPay)
	}
	var raw map[string]json.RawMessage
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &raw)
	var crew map[string]json.RawMessage
	if err := json.Unmarshal(raw["crew"], &crew); err != nil || string(crew["pay"]) != "null" {
		t.Fatalf("no agreed pay means no pay summary: %s %v", crew["pay"], err)
	}
}

func TestUnpaidExpenseExpectedPayDateOnCrewStatement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
	path := fmt.Sprintf("/api/cases/%d/expenses", caseID)

	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 1000, ExpectedPayOn: "2026-11-30"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 1000, ExpectedPayOn: "12/10"}, http.StatusBadRequest, nil)
	unpaid := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 20000, Note: "尾款", ExpectedPayOn: "2026-12-10"})
	if unpaid.ExpectedPayOn != "2026-12-10" {
		t.Fatalf("expected pay date not saved: %+v", unpaid)
	}
	paid := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 3000, Note: "已付", Paid: true, ExpectedPayOn: "2026-12-10"})
	if paid.ExpectedPayOn != "" {
		t.Fatalf("paid expense keeps expected pay date: %+v", paid)
	}

	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-01"})
	token := tc.assignmentLink(assignment)
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿明", "amount": 8000, "description": "追加"}, http.StatusCreated, &view)
	recordPath := fmt.Sprintf("/api/crew-claims/%d/record", view.Crew.Claims[0].ID)
	tc.do(http.MethodPost, recordPath, map[string]any{"amount": 8000, "spentOn": "2026-12-05", "expectedPayOn": "2026-12-04"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, recordPath, map[string]any{"amount": 8000, "spentOn": "2026-12-05", "expectedPayOn": "2026-12-15"}, http.StatusOK, nil)

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", contact.ID), nil, http.StatusOK, &link)
	var statement crewStatementView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &statement)
	expected := map[string]string{}
	for _, entry := range statement.Statement.Cases[0].Entries {
		expected[entry.Note] = entry.ExpectedPayOn
	}
	if fmt.Sprint(expected) != fmt.Sprint(map[string]string{"尾款": "2026-12-10", "已付": "", "追加": "2026-12-15"}) {
		t.Fatalf("statement expected pay dates: %v", expected)
	}

	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{unpaid.ID}}, http.StatusOK, nil)
	var expenses []store.Expense
	tc.do(http.MethodGet, path, nil, http.StatusOK, &expenses)
	for _, expense := range expenses {
		if expense.ID == unpaid.ID && (!expense.Paid || expense.ExpectedPayOn != "") {
			t.Fatalf("marking paid clears the expected pay date: %+v", expense)
		}
	}
}
