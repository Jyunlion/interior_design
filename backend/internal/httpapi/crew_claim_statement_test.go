package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) claimOnNewLink(caseID int64, trade, crewName, claimant string, amount int64, description string) store.CrewClaim {
	tc.t.Helper()
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, CrewName: crewName, StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	token := tc.assignmentLink(assignment)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": claimant, "amount": amount, "description": description}, http.StatusCreated, nil)
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)
	for _, claim := range claims {
		if claim.CrewAssignmentID == assignment {
			return claim
		}
	}
	tc.t.Fatalf("claim %q not listed: %+v", description, claims)
	return store.CrewClaim{}
}

func TestCrewClaimsOnContactPageAndStatement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Aliases: []string{"明哥"}}, http.StatusCreated, &ming)
	lin := tc.newCase("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", lin), map[string]any{"name": "林宅", "clientName": "林小姐", "address": "台北市信義路 99 號"}, http.StatusOK, nil)
	wang := tc.newCase("王宅")

	paid := tc.claimOnNewLink(lin, "水電", "明哥", "明哥", 36000, "配管第一期")
	pending := tc.claimOnNewLink(wang, "水電", "", "阿明", 5000, "追加插座")
	returned := tc.claimOnNewLink(lin, "水電", "阿明", "阿明", 800, "材料代墊")
	other := tc.claimOnNewLink(lin, "木作", "阿華", "阿華", 9999, "阿華的櫃子")

	recordPath := fmt.Sprintf("/api/crew-claims/%d/record", paid.ID)
	tc.do(http.MethodPost, recordPath, map[string]any{"amount": 35000, "spentOn": "2026-12-01", "paid": true, "paidOn": "2026-12-02"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, recordPath, map[string]any{"amount": 35000, "spentOn": "2026-12-01", "paid": true, "paidOn": "12/01"}, http.StatusBadRequest, nil)
	var recorded store.CrewClaim
	tc.do(http.MethodPost, recordPath, map[string]any{"amount": 35000, "spentOn": "2026-12-01", "paid": true, "paidOn": "2026-11-30"}, http.StatusOK, &recorded)
	if !recorded.ExpensePaid || recorded.Status != store.CrewClaimRecorded {
		t.Fatalf("recorded as paid: %+v", recorded)
	}
	var expenses []store.Expense
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/expenses", lin), nil, http.StatusOK, &expenses)
	if len(expenses) != 1 || !expenses[0].Paid || expenses[0].PaidOn != "2026-11-30" || expenses[0].Payee != "明哥" {
		t.Fatalf("paid expense from claim: %+v", expenses)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", returned.ID), map[string]any{"reason": "已含在第一期"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", other.ID), map[string]any{"reason": "阿華退回原因"}, http.StatusOK, nil)

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), nil, http.StatusOK, &detail)
	got := []string{}
	for _, claim := range detail.Claims {
		got = append(got, fmt.Sprintf("%d %s %s %d %s %s", claim.CaseID, claim.CaseName, claim.Trade, claim.Amount, claim.Status, claim.ReturnReason))
	}
	want := []string{
		fmt.Sprintf("%d 王宅 水電 5000 pending ", wang),
		fmt.Sprintf("%d 林宅 水電 800 returned 已含在第一期", lin),
		fmt.Sprintf("%d 林宅 水電 36000 paid ", lin),
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("contact claims = %v, want %v", got, want)
	}
	if detail.Claims[0].ID != pending.ID || detail.Claims[0].Description != "追加插座" || detail.Claims[0].CreatedAt.IsZero() {
		t.Fatalf("contact claim: %+v", detail.Claims[0])
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", ming.ID), nil, http.StatusOK, &link)
	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	for _, secret := range []string{"林小姐", "信義路", "阿華", "9999", "caseId", "expenseId", "claimant"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("statement leaks %q: %s", secret, raw)
		}
	}
	var view struct {
		Statement store.CrewStatement `json:"statement"`
	}
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	statement := view.Statement
	if statement.PaidTotal != 35000 || statement.UnpaidTotal != 0 || len(statement.Cases) != 1 || len(statement.Cases[0].Entries) != 1 {
		t.Fatalf("statement totals: %+v", statement)
	}
	if entry := statement.Cases[0].Entries[0]; entry.ClaimedOn != "2026-12-01" || entry.Amount != 35000 || !entry.Paid {
		t.Fatalf("entry from claim: %+v", entry)
	}
	wantClaims := []store.CrewStatementClaim{
		{CaseName: "王宅", ClaimedOn: "2026-12-01", Amount: 5000, Description: "追加插座", Status: store.CrewClaimPending},
		{CaseName: "林宅", ClaimedOn: "2026-12-01", Amount: 800, Description: "材料代墊", Status: store.CrewClaimReturned, ReturnReason: "已含在第一期"},
	}
	if fmt.Sprint(statement.Claims) != fmt.Sprint(wantClaims) {
		t.Fatalf("statement claims = %+v", statement.Claims)
	}

	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 1200, Note: "手動記"})
	*tc.clock = tc.clock.Add(61 * 24 * time.Hour)
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if len(view.Statement.Claims) != 1 || view.Statement.Claims[0].Status != store.CrewClaimPending {
		t.Fatalf("old returned claim still listed: %+v", view.Statement.Claims)
	}
	for _, entry := range view.Statement.Cases[0].Entries {
		if (entry.Note == "手動記") != (entry.ClaimedOn == "") {
			t.Fatalf("claimedOn on entry %+v", entry)
		}
	}
}
