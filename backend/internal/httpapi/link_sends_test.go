package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (c *testClient) openedLinks(path string) []store.LinkOpen {
	c.t.Helper()
	var states []store.LinkState
	c.do(http.MethodGet, path, nil, http.StatusOK, &states)
	opened := []store.LinkOpen{}
	for _, state := range states {
		if state.FirstOpenedAt != nil {
			opened = append(opened, store.LinkOpen{Kind: state.Kind, TargetID: state.TargetID, FirstOpenedAt: *state.FirstOpenedAt, LastOpenedAt: *state.LastOpenedAt, OpenCount: state.OpenCount})
		}
	}
	return opened
}

func TestLinkStatesFollowSendingAndOpening(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("傳送狀態")
	statesPath := fmt.Sprintf("/api/cases/%d/link-states", caseID)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	stateNow := func() store.LinkState {
		t.Helper()
		var states []store.LinkState
		tc.do(http.MethodGet, statesPath, nil, http.StatusOK, &states)
		if len(states) != 1 || states[0].Token != link.Token || states[0].SendUnknown {
			t.Fatalf("states = %+v", states)
		}
		return states[0]
	}

	if state := stateNow(); state.SentAt != nil || state.FirstOpenedAt != nil {
		t.Fatalf("made but not sent = %+v", state)
	}
	sentPath := "/api/share-links/" + link.Token + "/sent"
	tc.do(http.MethodPost, sentPath, nil, http.StatusNoContent, nil)
	if state := stateNow(); state.SentAt == nil || !state.SentAt.Equal(*tc.clock) || state.OpenCount != 0 {
		t.Fatalf("sent = %+v", state)
	}
	tc.do(http.MethodDelete, sentPath, nil, http.StatusNoContent, nil)
	if state := stateNow(); state.SentAt != nil {
		t.Fatalf("taken back = %+v", state)
	}
	tc.do(http.MethodPost, sentPath, nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	if state := stateNow(); state.FirstOpenedAt == nil || state.OpenCount != 1 {
		t.Fatalf("opened = %+v", state)
	}
	tc.do(http.MethodDelete, sentPath, nil, http.StatusConflict, nil)
	tc.do(http.MethodDelete, "/api/share-links/unknown/sent", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodDelete, sentPath, nil, http.StatusUnauthorized, nil)
}

func TestAppointmentKnowsWhetherItWasSentAndSeen(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("約時間")
	casePath := fmt.Sprintf("/api/cases/%d/appointments", caseID)
	input := store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "14:00", Title: "見面"}
	var visit store.Appointment
	tc.do(http.MethodPost, casePath, input, http.StatusCreated, &visit)
	if visit.SentAt != nil || visit.SeenAt != nil || visit.SendUnknown {
		t.Fatalf("new visit = %+v", visit)
	}
	visitPath := fmt.Sprintf("/api/appointments/%d", visit.ID)
	tc.do(http.MethodPost, visitPath+"/sent", nil, http.StatusOK, &visit)
	if visit.SentAt == nil || !visit.SentAt.Equal(*tc.clock) {
		t.Fatalf("sent visit = %+v", visit)
	}
	var untold store.Appointment
	tc.do(http.MethodDelete, visitPath+"/sent", nil, http.StatusOK, &untold)
	if untold.SentAt != nil {
		t.Fatalf("taken back = %+v", untold)
	}
	tc.do(http.MethodPost, visitPath+"/sent", nil, http.StatusOK, nil)

	var listed caseAppointments
	tc.do(http.MethodGet, casePath, nil, http.StatusOK, &listed)
	*tc.clock = tc.clock.Add(time.Hour)
	tc.anonymous().do(http.MethodGet, "/api/share/"+listed.ProgressToken, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, casePath, nil, http.StatusOK, &listed)
	if seen := listed.Appointments[0].SeenAt; seen == nil || !seen.Equal(*tc.clock) {
		t.Fatalf("seen = %+v", listed.Appointments[0])
	}

	*tc.clock = tc.clock.Add(time.Hour)
	input.Note = "請帶印章"
	var edited store.Appointment
	tc.do(http.MethodPut, visitPath, input, http.StatusOK, &edited)
	if edited.SentAt == nil || edited.SeenAt != nil {
		t.Fatalf("note change = %+v", edited)
	}
	input.StartsOn = "2026-12-21"
	var moved store.Appointment
	tc.do(http.MethodPut, visitPath, input, http.StatusOK, &moved)
	if moved.SentAt != nil || moved.SeenAt != nil {
		t.Fatalf("moved visit = %+v", moved)
	}
}

func TestCrewCountsAsAskedOnlyAfterTheLinkWasSent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("請師傅")
	var visit store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-16", "endsOn": "2026-12-17"}, http.StatusCreated, &visit)
	asked := func() bool {
		t.Helper()
		var c store.CaseWithSummary
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
		for _, crew := range c.Summary.CrewReadiness {
			for _, gap := range crew.Gaps {
				if gap.Kind == store.GapCrew {
					return gap.Sent
				}
			}
		}
		t.Fatalf("no crew gap in %+v", c.Summary.CrewReadiness)
		return false
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", visit.ID), nil, http.StatusOK, &link)
	if asked() {
		t.Fatal("a link nobody sent counts as asked")
	}
	tc.do(http.MethodPost, "/api/share-links/"+link.Token+"/sent", nil, http.StatusNoContent, nil)
	tc.do(http.MethodPost, "/api/crew-dates-told", map[string]any{"visits": []map[string]any{{"id": visit.ID, "startsOn": "2026-12-16", "endsOn": "2026-12-17"}}}, http.StatusOK, nil)
	if !asked() {
		t.Fatal("a sent link should count as asked")
	}
	tc.do(http.MethodDelete, "/api/share-links/"+link.Token+"/sent", nil, http.StatusNoContent, nil)
	if asked() {
		t.Fatal("taking the send back should also forget the dates told")
	}
}
