package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) contactClaimStatuses(contactID int64) map[int64]store.CrewClaimStatus {
	tc.t.Helper()
	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", contactID), nil, http.StatusOK, &detail)
	statuses := map[int64]store.CrewClaimStatus{}
	for _, claim := range detail.Claims {
		statuses[claim.ID] = claim.Status
	}
	return statuses
}

func TestRecordCrewContactClaimsInOneStep(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Aliases: []string{"明哥"}}, http.StatusCreated, &ming)
	lin := tc.newCase("林宅")
	wang := tc.newCase("王宅")
	first := tc.claimOnNewLink(lin, "水電", "明哥", "明哥", 36000, "配管第一期")
	second := tc.claimOnNewLink(wang, " 水電 ", "", "阿明", 5000, "追加插座")
	done := tc.claimOnNewLink(wang, "水電", "阿明", "阿明", 800, "材料代墊")
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", done.ID), map[string]any{"amount": 800, "spentOn": "2026-12-01"}, http.StatusOK, nil)
	foreign := tc.claimOnNewLink(lin, "木作", "阿華", "阿華", 9999, "阿華的櫃子")

	path := fmt.Sprintf("/api/crew-contacts/%d/claims/record", ming.ID)
	tc.do(http.MethodPost, "/api/crew-contacts/999999/claims/record", map[string]any{"claimIds": []int64{first.ID}}, http.StatusNotFound, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{first.ID, first.ID}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{first.ID, foreign.ID}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{first.ID, done.ID}}, http.StatusConflict, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{first.ID, second.ID}, "paid": true, "paidOn": "2099-01-01"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{first.ID, second.ID}, "extra": 1}, http.StatusBadRequest, nil)
	if statuses := tc.contactClaimStatuses(ming.ID); statuses[first.ID] != store.CrewClaimPending || statuses[second.ID] != store.CrewClaimPending {
		t.Fatalf("failed batch left claims changed: %v", statuses)
	}
	tc.anonymous().do(http.MethodPost, path, map[string]any{"claimIds": []int64{first.ID}}, http.StatusUnauthorized, nil)

	var recorded []store.CrewClaim
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{second.ID, first.ID}, "paid": true, "paidOn": "2026-11-30"}, http.StatusOK, &recorded)
	if len(recorded) != 2 || recorded[0].ID != second.ID || recorded[1].ID != first.ID {
		t.Fatalf("recorded claims order: %+v", recorded)
	}
	for _, claim := range recorded {
		if claim.Status != store.CrewClaimRecorded || !claim.ExpensePaid || claim.ExpenseID == nil {
			t.Fatalf("recorded claim: %+v", claim)
		}
	}
	today := tc.clock.In(domain.Taipei).Format("2006-01-02")
	expenseOf := func(caseID, expenseID int64) store.Expense {
		t.Helper()
		var expenses []store.Expense
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/expenses", caseID), nil, http.StatusOK, &expenses)
		for _, expense := range expenses {
			if expense.ID == expenseID {
				return expense
			}
		}
		t.Fatalf("expense %d not in case %d: %+v", expenseID, caseID, expenses)
		return store.Expense{}
	}
	got := []string{}
	for _, pair := range []struct {
		caseID int64
		claim  store.CrewClaim
	}{{lin, recorded[1]}, {wang, recorded[0]}} {
		expense := expenseOf(pair.caseID, *pair.claim.ExpenseID)
		if expense.SpentOn != today {
			t.Fatalf("expense spentOn %q, want %q", expense.SpentOn, today)
		}
		got = append(got, fmt.Sprintf("%s %s %d %s %v %s", expense.Payee, expense.Trade, expense.Amount, expense.Note, expense.Paid, expense.PaidOn))
	}
	want := []string{"明哥 水電 36000 配管第一期 true 2026-11-30", "阿明 水電 5000 追加插座 true 2026-11-30"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("expenses = %v, want %v", got, want)
	}
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{first.ID}}, http.StatusConflict, nil)

	unpaid := tc.claimOnNewLink(lin, "水電", "阿明", "阿明", 1200, "補料")
	tc.do(http.MethodPost, path, map[string]any{"claimIds": []int64{unpaid.ID}}, http.StatusOK, &recorded)
	if expense := expenseOf(lin, *recorded[0].ExpenseID); expense.Paid || expense.PaidOn != "" {
		t.Fatalf("unpaid batch expense: %+v", expense)
	}
}

func TestCrewStatementMarksResubmittedClaim(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &ming)
	caseID := tc.newCase("林宅")
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	token := tc.assignmentLink(assignment)
	returned := tc.returnedClaim(token, 36000, nil)
	tc.returnedClaim(token, 500, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-claims",
		map[string]any{"name": "阿明", "amount": 33000, "description": "配管第一期（已扣材料）", "resubmittedFrom": returned.ID}, http.StatusCreated, nil)

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", ming.ID), nil, http.StatusOK, &link)
	var view struct {
		Statement store.CrewStatement `json:"statement"`
	}
	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	got := []string{}
	for _, claim := range view.Statement.Claims {
		got = append(got, fmt.Sprintf("%d %s %v", claim.Amount, claim.Status, claim.Resubmitted))
	}
	want := []string{"33000 pending false", "500 returned false", "36000 returned true"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("statement claims = %v, want %v", got, want)
	}
}
