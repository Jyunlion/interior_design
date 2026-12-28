package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (f *scopeFixture) leftovers(action string, wantStatus int, ids ...int64) store.LeftoverVisits {
	f.tc.t.Helper()
	path := fmt.Sprintf("/api/cases/%d/leftover-visits", f.caseID)
	var visits store.LeftoverVisits
	if action == "" {
		f.tc.do(http.MethodGet, path, nil, wantStatus, &visits)
		return visits
	}
	var target any
	if wantStatus == http.StatusOK {
		target = &visits
	}
	f.tc.do(http.MethodPost, path+"/"+action, store.VisitsCalledOffInput{VisitIDs: ids}, wantStatus, target)
	return visits
}

func (f *scopeFixture) scheduled() []int64 {
	f.tc.t.Helper()
	var visits []store.CrewAssignment
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", f.caseID), nil, http.StatusOK, &visits)
	ids := []int64{}
	for _, visit := range visits {
		ids = append(ids, visit.ID)
	}
	return ids
}

func TestCallingOffLeftoverVisitsLetsTheClientSignAndKeepsTheirRecords(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作", "油漆", "清潔")
	carpenter := f.finish("木作", "2026-12-20", "2026-12-21")
	pay := int64(40000)
	painter := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿德", StartsOn: "2026-12-28", EndsOn: "2026-12-30", AgreedPay: &pay})
	cleaner := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "清潔", CrewName: "阿潔", StartsOn: "2026-12-31"})
	var contact store.CrewContact
	f.tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿德"}, http.StatusCreated, &contact)
	var schedule shareLinkResponse
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &schedule)
	token := f.tc.assignmentLink(painter)
	seen := f.client.shareView(token)
	f.client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]any{"name": "阿德", "seen": []string{seen.Fingerprint}}, http.StatusOK, nil)
	f.client.do(http.MethodPost, "/api/share/"+token+"/crew-claims", store.CrewClaimInput{Name: "阿德", Amount: 5000, Description: "先買的漆"}, http.StatusCreated, nil)

	coming := f.leftovers("", http.StatusOK).Coming
	if len(coming) != 2 || coming[0].ID != painter || coming[0].Told == nil || coming[0].ClaimedPay != 5000 || coming[1].Told != nil {
		t.Fatalf("leftover visits = %+v", coming)
	}
	f.leftovers("call-off", http.StatusConflict, carpenter, painter)
	f.leftovers("call-off", http.StatusBadRequest)
	if f.acceptanceLink().CanClose {
		t.Fatal("visits still to come do not block the acceptance")
	}
	off := f.leftovers("call-off", http.StatusOK, painter, cleaner)
	if len(off.Coming) != 0 || len(off.CalledOff) != 2 || off.CalledOff[0].Told == nil || off.CalledOff[0].SeenOffAt != nil || off.CalledOff[0].ShareToken != token {
		t.Fatalf("after calling off = %+v", off)
	}
	if link := f.acceptanceLink(); link.WorkLeft != nil {
		t.Fatalf("still left = %+v", link.WorkLeft)
	}
	if ids := f.scheduled(); !slices.Equal(ids, []int64{carpenter}) {
		t.Fatalf("schedule = %v", ids)
	}
	if people := f.tc.crewWeek("2026-12-28"); len(people) != 0 {
		t.Fatalf("week = %+v", people)
	}

	var own crewScheduleView
	f.client.do(http.MethodGet, "/api/share/"+schedule.Token, nil, http.StatusOK, &own)
	if len(own.Schedule.Visits) != 1 || !own.Schedule.Visits[0].CalledOff {
		t.Fatalf("my schedule = %+v", own.Schedule.Visits)
	}
	page := f.client.shareView(token)
	if page.Crew.CalledOffAt == nil || page.Crew.DateChange != nil || len(page.Crew.Claims) != 1 {
		t.Fatalf("crew page = %+v", page.Crew)
	}
	f.client.do(http.MethodPost, "/api/share/"+token+"/done", map[string]any{"name": "阿德"}, http.StatusConflict, nil)
	f.client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]any{"name": "阿德", "seen": []string{page.Fingerprint}}, http.StatusNotFound, nil)
	if off = f.leftovers("", http.StatusOK); off.CalledOff[0].SeenOffAt == nil || off.CalledOff[1].SeenOffAt != nil {
		t.Fatalf("who saw it = %+v", off.CalledOff)
	}
	var profit struct {
		Trades []struct {
			Trade         string `json:"trade"`
			PendingClaims int64  `json:"pendingClaims"`
			AgreedLeft    int64  `json:"agreedLeft"`
		} `json:"trades"`
	}
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/profit", f.caseID), nil, http.StatusOK, &profit)
	for _, trade := range profit.Trades {
		if trade.Trade == "油漆" && (trade.PendingClaims != 5000 || trade.AgreedLeft != 0) {
			t.Fatalf("expected cost of a visit called off = %+v", trade)
		}
	}
}

func TestUndoingACallOffRestoresTheVisitUnlessTheCrewHeard(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "油漆")
	painter := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿德", StartsOn: "2026-12-28"})
	token := f.tc.assignmentLink(painter)
	confirm := func() {
		view := f.client.shareView(token)
		f.client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]any{"name": "阿德", "seen": []string{view.Fingerprint}}, http.StatusOK, nil)
	}
	visit := func() store.CrewAssignment {
		t.Helper()
		found, err := f.tc.store.GetCrewAssignment(t.Context(), painter)
		if err != nil {
			t.Fatal(err)
		}
		return found
	}
	confirm()
	f.leftovers("call-off", http.StatusOK, painter)
	f.leftovers("call-off", http.StatusConflict, painter)
	f.leftovers("undo", http.StatusOK, painter)
	if back := visit(); back.ConfirmedAt == nil || back.ConfirmedBy != "阿德" || back.CalledOffAt != nil || back.DatesSeenAt == nil {
		t.Fatalf("nobody heard, so the visit is as before: %+v", back)
	}
	f.leftovers("call-off", http.StatusOK, painter)
	if told := f.leftovers("told", http.StatusOK, painter).CalledOff; told[0].ToldOffAt == nil {
		t.Fatalf("told = %+v", told)
	}
	f.leftovers("undo", http.StatusOK, painter)
	if back := visit(); back.ConfirmedAt != nil || back.DatesSeenAt != nil {
		t.Fatalf("the crew thinks it is off, so it has to be told again: %+v", back)
	}
	if person := f.tc.crewWeek("2026-12-28")["阿德"]; person.State != store.CrewWeekUnsent {
		t.Fatalf("week = %+v", person)
	}
	f.leftovers("undo", http.StatusConflict, painter)
}
