package httpapi

import (
	"fmt"
	"maps"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) storageCheck(caseID int64) store.StorageCheck {
	tc.t.Helper()
	var check store.StorageCheck
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/storage", caseID), nil, http.StatusOK, &check)
	return check
}

func (tc *testClient) saveBelongings(caseID int64, amounts store.Belongings, wantStatus int) store.Belongings {
	tc.t.Helper()
	var saved store.Belongings
	target := any(&saved)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/storage/belongings", caseID), store.BelongingsInput{Amounts: amounts}, wantStatus, target)
	return saved
}

func (tc *testClient) setHolds(caseID int64, wantStatus int, cabinets ...store.CabinetHoldsInput) store.StorageCheck {
	tc.t.Helper()
	var check store.StorageCheck
	target := any(&check)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/storage/cabinets", caseID), store.CabinetsHoldInput{Cabinets: cabinets}, wantStatus, target)
	return check
}

func TestStorageCheckReusesWhatTheFirstMeetingAsked(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	if empty := tc.storageCheck(caseID); empty.Intake != nil || len(empty.Answers)+len(empty.Amounts)+len(empty.Cabinets)+len(empty.Needs) != 0 {
		t.Fatalf("a new case = %+v", empty)
	}
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "household", Picked: []string{"adults:2", "children:1"}})
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "storage", Picked: []string{"books"}})
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "budget", Value: "120-150"})
	tc.addCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/needs", caseID), store.NeedsInput{Needs: []store.NeedInput{
		{Space: "玄關", Text: "鞋子還差約 8 雙的收納", Priority: "want", SourceKey: "storage:shoes"}, {Space: "全室", Text: "要貓門", Priority: "want"},
	}}, http.StatusOK, nil)
	check := tc.storageCheck(caseID)
	if len(check.Answers) != 2 || check.Answers[0].Key != "household" || check.Answers[1].Key != "storage" || len(check.Cabinets) != 1 || len(check.Needs) != 1 || check.Needs[0].SourceKey != "storage:shoes" || check.CaseName == "" {
		t.Fatalf("storage check = %+v", check)
	}
	tc.do(http.MethodGet, "/api/cases/999999/storage", nil, http.StatusNotFound, nil)
}

func TestBelongingsAreKeptPerAnswer(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	tc.saveBelongings(caseID, store.Belongings{"shoes": 26, "books": 100}, http.StatusOK)
	want := store.Belongings{"shoes": 40, "books": 100, "bedding": 0}
	if saved := tc.saveBelongings(caseID, store.Belongings{"shoes": 40, "bedding": 0}, http.StatusOK); !maps.Equal(saved, want) {
		t.Fatalf("saved = %v", saved)
	}
	if kept := tc.storageCheck(caseID).Amounts; !maps.Equal(kept, want) {
		t.Fatalf("kept = %v", kept)
	}
	for name, bad := range map[string]store.Belongings{"nothing": {}, "unknown": {"wine": 3}, "negative": {"shoes": -1}, "too many": {"shoes": 10000}} {
		t.Run(name, func(t *testing.T) { tc.saveBelongings(caseID, bad, http.StatusBadRequest) })
	}
	tc.saveBelongings(999999, store.Belongings{"shoes": 1}, http.StatusNotFound)
	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if !maps.Equal(export.Belongings, want) {
		t.Fatalf("exported = %v", export.Belongings)
	}
}

func TestSayingWhatACabinetHoldsNeedsNoNewConfirmation(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	link := tc.crewLink(caseID, "系統櫃")
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120), cabinetSpec("主臥", "衣櫃", 240))
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	listed := tc.cabinets(caseID).Cabinets
	check := tc.setHolds(caseID, http.StatusOK, store.CabinetHoldsInput{ID: listed[0].ID, Holds: store.HoldsShoes}, store.CabinetHoldsInput{ID: listed[1].ID, Holds: store.HoldsClothes})
	if check.Cabinets[0].Holds != store.HoldsShoes || check.Cabinets[1].Holds != store.HoldsClothes {
		t.Fatalf("holds = %+v", check.Cabinets)
	}
	if list := tc.cabinets(caseID); list.Awaiting || list.Unsent || len(list.Confirmations) != 1 {
		t.Fatalf("the agreed list was reopened: %+v", list)
	}
	client := tc.anonymous().shareView(token).Cabinets
	if client.Awaiting || client.Lines[0].Holds != store.HoldsShoes || client.Lines[1].Holds != store.HoldsClothes {
		t.Fatalf("the client sees %+v", client)
	}
	crew := tc.anonymous().shareView(link).Crew
	if crew.Cabinets.Revising || crew.Cabinets.Lines[0].Holds != "" || crew.ContentUpdate != nil && crew.ContentUpdate.Cabinets != nil && crew.ContentUpdate.Cabinets.After[0].Holds != "" {
		t.Fatalf("the crew sees %+v", crew.Cabinets)
	}

	narrower := cabinetSpec("主臥", "衣櫃", 180)
	narrower.Holds = store.HoldsHanging
	tc.editCabinet(listed[1].ID, narrower)
	if line := tc.anonymous().shareView(token).Cabinets.Lines[1]; *line.WidthCm != 240 || line.Holds != "" {
		t.Fatalf("the client sees a use that belongs to the unsent size: %+v", line)
	}

	other := tc.newCase("別的案件")
	tc.setHolds(other, http.StatusOK, store.CabinetHoldsInput{ID: listed[0].ID, Holds: store.HoldsBooks})
	if kept := tc.cabinets(caseID).Cabinets[0].Holds; kept != store.HoldsShoes {
		t.Fatalf("another case changed this cabinet to %q", kept)
	}
	tc.setHolds(caseID, http.StatusBadRequest)
	tc.setHolds(caseID, http.StatusBadRequest, store.CabinetHoldsInput{ID: listed[0].ID, Holds: "wine"})
}
