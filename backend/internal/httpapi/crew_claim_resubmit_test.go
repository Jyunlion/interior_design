package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) returnedClaim(token string, amount int64, photoIDs []int64) shareCrewClaim {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-claims",
		map[string]any{"name": "阿明", "amount": amount, "description": "配管第一期", "photoIds": photoIDs}, http.StatusCreated, &view)
	claim := view.Crew.Claims[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", claim.ID), map[string]any{"reason": "請扣掉材料"}, http.StatusOK, nil)
	return claim
}

func claimByID(t *testing.T, claims []shareCrewClaim, id int64) shareCrewClaim {
	t.Helper()
	for _, claim := range claims {
		if claim.ID == id {
			return claim
		}
	}
	t.Fatalf("claim %d not on link: %+v", id, claims)
	return shareCrewClaim{}
}

func TestCrewResubmitsReturnedClaim(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &ming)
	caseID := tc.newCase("林宅")
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	token := tc.assignmentLink(assignment)
	otherToken := tc.crewLink(caseID, "木作")
	path := "/api/share/" + token + "/crew-claims"

	kept := uploadedPhotoID(crew, "/api/share/"+token+"/crew-claim-photos")
	dropped := uploadedPhotoID(crew, "/api/share/"+token+"/crew-claim-photos")
	returned := tc.returnedClaim(token, 36000, []int64{kept, dropped})
	otherReturned := tc.returnedClaim(token, 500, []int64{uploadedPhotoID(crew, "/api/share/"+token+"/crew-claim-photos")})
	foreign := tc.returnedClaim(otherToken, 900, nil)
	var view shareView
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 100, "description": "已經核對"}, http.StatusCreated, &view)
	handled := view.Crew.Claims[0]
	tc.recordClaim(handled.ID, 100, false)

	resubmit := func(from int64, photoIDs []int64, status int) {
		t.Helper()
		crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 33000, "description": "配管第一期（已扣材料）", "photoIds": photoIDs, "resubmittedFrom": from},
			status, &view)
	}
	resubmit(handled.ID, nil, http.StatusConflict)
	resubmit(foreign.ID, nil, http.StatusBadRequest)
	resubmit(999999, nil, http.StatusBadRequest)
	resubmit(returned.ID, []int64{otherReturned.PhotoIDs[0]}, http.StatusBadRequest)

	fresh := uploadedPhotoID(crew, "/api/share/"+token+"/crew-claim-photos")
	resubmit(returned.ID, []int64{kept, fresh}, http.StatusCreated)
	again := view.Crew.Claims[0]
	if again.Status != store.CrewClaimPending || !again.Resubmission || again.Resubmitted || again.Amount != 33000 || fmt.Sprint(again.PhotoIDs) != fmt.Sprint([]int64{kept, fresh}) {
		t.Fatalf("resubmitted claim: %+v", again)
	}
	old := claimByID(t, view.Crew.Claims, returned.ID)
	if old.Status != store.CrewClaimReturned || !old.Resubmitted || fmt.Sprint(old.PhotoIDs) != fmt.Sprint([]int64{dropped}) {
		t.Fatalf("returned claim after resubmit: %+v", old)
	}
	if claimByID(t, view.Crew.Claims, otherReturned.ID).Resubmitted {
		t.Fatal("unrelated returned claim marked resubmitted")
	}
	resubmit(returned.ID, nil, http.StatusConflict)

	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)
	resubmitted := map[int64]store.CrewClaim{}
	for _, claim := range claims {
		resubmitted[claim.ID] = claim
	}
	if from := resubmitted[again.ID].ResubmittedFrom; from == nil || *from != returned.ID || !resubmitted[returned.ID].Resubmitted || resubmitted[returned.ID].ResubmittedFrom != nil {
		t.Fatalf("designer claims: %+v", claims)
	}

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), nil, http.StatusOK, &detail)
	for _, claim := range detail.Claims {
		if claim.CrewAssignmentID != assignment || claim.CrewName != "阿明" || claim.Claimant != "阿明" || claim.Resubmitted != (claim.ID == returned.ID) {
			t.Fatalf("contact claim: %+v", claim)
		}
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", again.ID), map[string]any{"amount": 33000, "spentOn": "2026-12-15"}, http.StatusOK, nil)
}

func TestCrewResubmitRespectsPendingLimit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	token := tc.crewLink(tc.newCase("限制測試"), "泥作")
	returned := tc.returnedClaim(token, 100, nil)
	for i := range 20 {
		crew.do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿土", "amount": 200 + i, "description": "泥作"}, http.StatusCreated, nil)
	}
	crew.do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿土", "amount": 100, "description": "泥作", "resubmittedFrom": returned.ID},
		http.StatusConflict, nil)
}
