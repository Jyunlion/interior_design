package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewClaimsFromLinkToExpense(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "clientName": "林小姐"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-14", "endsOn": "2026-12-16"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	other := tc.crewLink(c.ID, "木作")

	path := "/api/share/" + link.Token + "/crew-claims"
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 0, "description": "配管"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": -5, "description": "配管"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": store.MaxCrewClaimAmount + 1, "description": "配管"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 1000, "description": " "}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": " ", "amount": 1000, "description": "配管"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 1000, "description": strings.Repeat("管", 201)}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 1000.5, "description": "配管"}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 1000, "description": "配管", "expenseId": 1}, http.StatusBadRequest, nil)

	receipt := uploadedPhotoID(crew, "/api/share/"+link.Token+"/crew-claim-photos")
	otherPhoto := uploadedPhotoID(crew, "/api/share/"+other+"/crew-claim-photos")
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, receipt), nil, http.StatusOK, nil)
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", other, receipt), nil, http.StatusNotFound, nil)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 1000, "description": "配管", "photoIds": []int64{otherPhoto}}, http.StatusBadRequest, nil)

	var view shareView
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 36000, "description": "全室配管配線第一期", "photoIds": []int64{receipt}}, http.StatusCreated, &view)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 5000, "description": "追加插座"}, http.StatusCreated, &view)
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 800, "description": "材料代墊"}, http.StatusCreated, &view)
	if len(view.Crew.Claims) != 3 || view.Crew.Claims[2].Amount != 36000 || view.Crew.Claims[2].Status != store.CrewClaimPending || len(view.Crew.Claims[2].PhotoIDs) != 1 {
		t.Fatalf("claims on link: %+v", view.Crew.Claims)
	}
	var otherView shareView
	crew.do(http.MethodGet, "/api/share/"+other, nil, http.StatusOK, &otherView)
	if len(otherView.Crew.Claims) != 0 {
		t.Fatalf("other crew sees claims: %+v", otherView.Crew.Claims)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	if _, body := crew.fetch("/api/share/" + progress.Token); strings.Contains(string(body), "配管") || strings.Contains(string(body), "pendingCrewClaims") {
		t.Fatalf("client link shows crew claims: %s", body)
	}
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, receipt), nil, http.StatusNotFound, nil)
	crew.do(http.MethodPost, "/api/share/"+progress.Token+"/crew-claims", map[string]any{"name": "王太太", "amount": 1, "description": "x"}, http.StatusBadRequest, nil)

	var summary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &summary)
	if summary.Summary.PendingCrewClaims != 3 {
		t.Fatalf("pending crew claims = %d", summary.Summary.PendingCrewClaims)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	found := false
	for _, entry := range activity {
		found = found || (entry.Kind == store.ActivityCrewClaim && entry.Title == "水電 NT$ 36,000" && entry.By == "阿明" && entry.Detail == "全室配管配線第一期")
	}
	if !found {
		t.Fatalf("activity: %+v", activity)
	}

	crew.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", c.ID), nil, http.StatusUnauthorized, nil)
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", c.ID), nil, http.StatusOK, &claims)
	if len(claims) != 3 || claims[2].Trade != "水電" || claims[2].CrewName != "阿明" || claims[2].Claimant != "阿明" || claims[2].PhotoIDs[0] != receipt {
		t.Fatalf("designer claims: %+v", claims)
	}
	first, second, third := claims[2], claims[1], claims[0]

	crew.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", first.ID), map[string]any{"amount": 35000, "spentOn": "2026-12-01"}, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", first.ID), map[string]any{"amount": 0, "spentOn": "2026-12-01"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", first.ID), map[string]any{"amount": 35000, "spentOn": "12/01"}, http.StatusBadRequest, nil)
	var recorded store.CrewClaim
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", first.ID), map[string]any{"amount": 35000, "spentOn": "2026-12-01"}, http.StatusOK, &recorded)
	if recorded.Status != store.CrewClaimRecorded || recorded.ExpenseID == nil || recorded.ResolvedAt == nil {
		t.Fatalf("recorded: %+v", recorded)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", first.ID), map[string]any{"amount": 35000, "spentOn": "2026-12-01"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", first.ID), map[string]any{"reason": "重複"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/crew-claims/999999/record", map[string]any{"amount": 1, "spentOn": "2026-12-01"}, http.StatusNotFound, nil)

	var expenses []store.Expense
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/expenses", c.ID), nil, http.StatusOK, &expenses)
	if len(expenses) != 1 || expenses[0].ID != *recorded.ExpenseID || expenses[0].Payee != "阿明" || expenses[0].Trade != "水電" || expenses[0].Amount != 35000 ||
		expenses[0].Note != "全室配管配線第一期" || expenses[0].Paid || fmt.Sprint(expenses[0].PhotoIDs) != fmt.Sprint([]int64{receipt}) {
		t.Fatalf("expense from claim: %+v", expenses)
	}
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, receipt), nil, http.StatusOK, nil)
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", other, receipt), nil, http.StatusNotFound, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", second.ID), map[string]any{"amount": 5000, "spentOn": "2026-12-02", "payee": "明哥水電行", "note": "插座 3 組"}, http.StatusOK, &recorded)
	secondExpense := *recorded.ExpenseID
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", third.ID), map[string]any{"reason": " "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", third.ID), map[string]any{"reason": strings.Repeat("長", 201)}, http.StatusBadRequest, nil)
	var returned store.CrewClaim
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", third.ID), map[string]any{"reason": "材料已含在第一期"}, http.StatusOK, &returned)
	if returned.Status != store.CrewClaimReturned || returned.ReturnReason != "材料已含在第一期" || returned.ExpenseID != nil {
		t.Fatalf("returned: %+v", returned)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", third.ID), map[string]any{"amount": 800, "spentOn": "2026-12-02"}, http.StatusConflict, nil)

	tc.do(http.MethodPost, "/api/expenses/paid", map[string]any{"ids": []int64{expenses[0].ID}}, http.StatusOK, nil)
	_, body := crew.fetch("/api/share/" + link.Token)
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	statuses := []store.CrewClaimStatus{view.Crew.Claims[0].Status, view.Crew.Claims[1].Status, view.Crew.Claims[2].Status}
	if fmt.Sprint(statuses) != fmt.Sprint([]store.CrewClaimStatus{store.CrewClaimReturned, store.CrewClaimRecorded, store.CrewClaimPaid}) ||
		view.Crew.Claims[0].ReturnReason != "材料已含在第一期" || view.Crew.Claims[1].RecordedAmount != nil ||
		view.Crew.Claims[2].Amount != 36000 || view.Crew.Claims[2].RecordedAmount == nil || *view.Crew.Claims[2].RecordedAmount != 35000 {
		t.Fatalf("crew claim statuses: %+v", view.Crew.Claims)
	}
	for _, secret := range []string{"明哥水電行", "插座 3 組", "expenseId", "expensePaid"} {
		if strings.Contains(string(body), secret) {
			t.Fatalf("crew link leaks %q: %s", secret, body)
		}
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", secondExpense), nil, http.StatusNoContent, nil)
	var reopened store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", c.ID), nil, http.StatusOK, &claims)
	for _, claim := range claims {
		if claim.ID == second.ID {
			reopened = claim
		}
	}
	if reopened.Status != store.CrewClaimPending || reopened.ExpenseID != nil || reopened.ResolvedAt != nil {
		t.Fatalf("claim after its expense was deleted: %+v", reopened)
	}

	var backup fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &backup)
	if len(backup.Cases[0].CrewClaims) != 3 {
		t.Fatalf("exported crew claims: %+v", backup.Cases[0].CrewClaims)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", assignment.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", c.ID), nil, http.StatusOK, &claims)
	if len(claims) != 0 {
		t.Fatalf("claims outlive their assignment: %+v", claims)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusNoContent, nil)
}

func TestCrewClaimsArePerLinkLimited(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("限制測試")
	token := tc.crewLink(caseID, "泥作")
	for range 5 {
		uploadedPhotoID(crew, "/api/share/"+token+"/crew-claim-photos")
	}
	crew.uploadPhotoTo("/api/share/"+token+"/crew-claim-photos", http.StatusConflict, nil)
	for i := range 20 {
		crew.do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿土", "amount": 100 + i, "description": "泥作"}, http.StatusCreated, nil)
	}
	crew.do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿土", "amount": 100, "description": "泥作"}, http.StatusConflict, nil)
}
