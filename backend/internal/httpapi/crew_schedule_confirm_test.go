package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func visitConfirmPath(token string, id int64) string {
	return fmt.Sprintf("/api/share/%s/visits/%d/confirm", token, id)
}

func scheduleVisit(t *testing.T, view crewScheduleView, id int64) store.CrewScheduleVisit {
	t.Helper()
	for _, visit := range view.Schedule.Visits {
		if visit.ID == id {
			return visit
		}
	}
	t.Fatalf("visit %d not on schedule: %+v", id, view.Schedule.Visits)
	return store.CrewScheduleVisit{}
}

func TestCrewScheduleConfirmsOnlyThisCrewsSentVisits(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	fixture := seedCrewSchedule(tc)
	var link shareLinkResponse
	tc.do(http.MethodPost, fixture.contactPath+"/schedule-link", nil, http.StatusOK, &link)
	crew := tc.anonymous()
	name := map[string]string{"name": "阿明"}

	var failure errorResponse
	crew.do(http.MethodPost, visitConfirmPath(link.Token, fixture.paintID), name, http.StatusNotFound, &failure)
	if failure.Error != "visit_not_found" {
		t.Fatalf("unsent visit confirm error = %+v", failure)
	}

	paintLink := tc.assignmentLink(fixture.paintID)
	mudLink := tc.assignmentLink(fixture.mudID)
	pastLink := tc.assignmentLink(fixture.pastID)
	archivedLink := tc.assignmentLink(fixture.archivedID)
	for _, id := range []int64{fixture.mudID, fixture.pastID, fixture.doneID, fixture.archivedID, 999999} {
		crew.do(http.MethodPost, visitConfirmPath(link.Token, id), name, http.StatusNotFound, nil)
	}
	crew.do(http.MethodPost, visitConfirmPath(link.Token, fixture.paintID), map[string]string{"name": " "}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, visitConfirmPath(link.Token, fixture.paintID), map[string]any{"name": "阿明", "extra": true}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, visitConfirmPath("guess", fixture.paintID), name, http.StatusNotFound, &failure)
	if failure.Error != "link_not_found" {
		t.Fatalf("bad token error = %+v", failure)
	}
	crew.do(http.MethodPost, visitConfirmPath(fixture.statementLink, fixture.paintID), name, http.StatusNotFound, nil)
	crew.do(http.MethodPost, visitConfirmPath(paintLink, fixture.paintID), name, http.StatusNotFound, nil)

	var view crewScheduleView
	crew.do(http.MethodPost, visitConfirmPath(link.Token, fixture.paintID), name, http.StatusOK, &view)
	if view.Kind != store.ShareCrewSchedule || !scheduleVisit(t, view, fixture.paintID).Confirmed || scheduleVisit(t, view, fixture.demolitionID).Confirmed {
		t.Fatalf("view after confirm = %+v", view.Schedule.Visits)
	}

	var assignment shareView
	crew.do(http.MethodGet, "/api/share/"+paintLink, nil, http.StatusOK, &assignment)
	if assignment.Crew == nil || assignment.Crew.ConfirmedAt == nil || assignment.Crew.ConfirmedBy != "阿明" {
		t.Fatalf("assignment link not confirmed: %+v", assignment.Crew)
	}
	for _, other := range []string{mudLink, pastLink, archivedLink} {
		var untouched shareView
		crew.do(http.MethodGet, "/api/share/"+other, nil, http.StatusOK, &untouched)
		if untouched.Crew == nil || untouched.Crew.ConfirmedAt != nil {
			t.Fatalf("other assignment confirmed: %+v", untouched.Crew)
		}
	}

	tc.do(http.MethodDelete, fixture.contactPath+"/schedule-link", nil, http.StatusNoContent, nil)
	crew.do(http.MethodPost, visitConfirmPath(link.Token, fixture.paintID), name, http.StatusNotFound, nil)
}

func TestCrewScheduleOpensAreDedupedAndSkipDesignerPreview(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &ming)
	contactPath := fmt.Sprintf("/api/crew-contacts/%d", ming.ID)
	var link shareLinkResponse
	tc.do(http.MethodPost, contactPath+"/schedule-link", nil, http.StatusOK, &link)

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.ScheduleLastOpenedAt != nil {
		t.Fatalf("designer preview counted as open: %v", detail.ScheduleLastOpenedAt)
	}

	crew := tc.anonymous()
	firstVisit := *tc.clock
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Minute)
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.ScheduleLastOpenedAt == nil || !detail.ScheduleLastOpenedAt.Equal(firstVisit.Truncate(time.Second)) {
		t.Fatalf("last opened after one visit = %v", detail.ScheduleLastOpenedAt)
	}

	*tc.clock = firstVisit.Add(store.LinkVisitWindow)
	crew.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.ScheduleLastOpenedAt == nil || !detail.ScheduleLastOpenedAt.Equal(tc.clock.Truncate(time.Second)) {
		t.Fatalf("last opened after second visit = %v", detail.ScheduleLastOpenedAt)
	}

	tc.do(http.MethodPost, contactPath+"/schedule-link", nil, http.StatusOK, &link)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.ScheduleLastOpenedAt != nil {
		t.Fatalf("last opened not reset for new link: %v", detail.ScheduleLastOpenedAt)
	}
}
