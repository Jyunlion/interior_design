package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type dateChangeFixture struct {
	tc        *testClient
	crew      *testClient
	id        int64
	caseLink  string
	visitLink string
}

func newDateChangeFixture(t *testing.T) dateChangeFixture {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿強", StartsOn: "2026-12-28"}, http.StatusCreated, &assignment)
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿強"}, http.StatusCreated, &contact)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &link)
	return dateChangeFixture{tc: tc, crew: tc.anonymous(), id: assignment.ID, caseLink: tc.assignmentLink(assignment.ID), visitLink: link.Token}
}

func (f dateChangeFixture) move(startsOn string) store.CrewAssignment {
	f.tc.t.Helper()
	return f.save(store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿強", StartsOn: startsOn})
}

func (f dateChangeFixture) save(input store.CrewAssignmentInput) store.CrewAssignment {
	f.tc.t.Helper()
	var saved store.CrewAssignment
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.id), input, http.StatusOK, &saved)
	return saved
}

func (f dateChangeFixture) openCase() *shareCrew {
	f.tc.t.Helper()
	var view shareView
	f.crew.do(http.MethodGet, "/api/share/"+f.caseLink, nil, http.StatusOK, &view)
	return view.Crew
}

func (f dateChangeFixture) openVisit() store.CrewScheduleVisit {
	f.tc.t.Helper()
	var view crewScheduleView
	f.crew.do(http.MethodGet, "/api/share/"+f.visitLink, nil, http.StatusOK, &view)
	return scheduleVisit(f.tc.t, view, f.id)
}

func (f dateChangeFixture) confirm() {
	f.tc.t.Helper()
	var view shareView
	f.crew.do(http.MethodGet, "/api/share/"+f.caseLink, nil, http.StatusOK, &view)
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/confirm", map[string]any{"name": "阿強", "seen": []string{view.Fingerprint}}, http.StatusOK, nil)
}

func (f dateChangeFixture) designerView() store.CrewAssignment {
	f.tc.t.Helper()
	saved, err := f.tc.store.GetCrewAssignment(f.tc.t.Context(), f.id)
	if err != nil {
		f.tc.t.Fatal(err)
	}
	return saved
}

func assertChangedFrom(t *testing.T, change *store.CrewDates, startsOn string) {
	t.Helper()
	if startsOn == "" {
		if change != nil {
			t.Fatalf("date change = %+v, want none", *change)
		}
		return
	}
	if change == nil || change.StartsOn != startsOn || change.EndsOn != startsOn {
		t.Fatalf("date change = %+v, want from %s", change, startsOn)
	}
}

func TestCrewSeesTheConfirmedDateUntilTheNewOneIsConfirmed(t *testing.T) {
	t.Parallel()
	f := newDateChangeFixture(t)
	f.openCase()
	f.confirm()
	assertChangedFrom(t, f.openCase().DateChange, "")

	assertChangedFrom(t, f.move("2026-12-22").DateChange, "2026-12-28")
	assertChangedFrom(t, f.openCase().DateChange, "2026-12-28")
	assertChangedFrom(t, f.openVisit().DateChange, "2026-12-28")
	f.move("2026-12-24")
	assertChangedFrom(t, f.openCase().DateChange, "2026-12-28")

	f.confirm()
	assertChangedFrom(t, f.openCase().DateChange, "")
	assertChangedFrom(t, f.openVisit().DateChange, "")
	assertChangedFrom(t, f.move("2026-12-26").DateChange, "2026-12-24")
}

func TestDateMovedBackToTheConfirmedOneStillNeedsAConfirmation(t *testing.T) {
	t.Parallel()
	f := newDateChangeFixture(t)
	f.confirm()
	f.move("2026-12-22")
	back := f.move("2026-12-28")
	assertChangedFrom(t, back.DateChange, "2026-12-28")
	if back.ConfirmedAt != nil {
		t.Fatal("moving the date back restored the confirmation")
	}
}

func TestUnconfirmedCrewIsComparedWithTheDateItLastSaw(t *testing.T) {
	t.Parallel()
	f := newDateChangeFixture(t)
	assertChangedFrom(t, f.move("2026-12-20").DateChange, "")
	f.openCase()
	f.move("2026-12-22")
	assertChangedFrom(t, f.move("2026-12-23").DateChange, "2026-12-20")
	assertChangedFrom(t, f.move("2026-12-20").DateChange, "")
	f.move("2026-12-23")
	assertChangedFrom(t, f.openVisit().DateChange, "2026-12-20")
	assertChangedFrom(t, f.move("2026-12-25").DateChange, "2026-12-23")
}

func TestNewDatesAreUnseenUntilEitherLinkIsOpenedAgain(t *testing.T) {
	t.Parallel()
	for _, link := range []string{"case link", "my schedule"} {
		t.Run(link, func(t *testing.T) {
			t.Parallel()
			f := newDateChangeFixture(t)
			open := func() { f.openCase() }
			if link == "my schedule" {
				open = func() { f.openVisit() }
			}
			open()
			firstSeen := f.designerView().DatesSeenAt
			if firstSeen == nil {
				t.Fatal("first open was not recorded")
			}
			*f.tc.clock = f.tc.clock.Add(time.Minute)
			if f.move("2026-12-22").DatesSeenAt != nil {
				t.Fatal("the new date counts as seen before the link was opened")
			}
			f.tc.do(http.MethodGet, "/api/share/"+f.caseLink, nil, http.StatusOK, nil)
			if f.designerView().DatesSeenAt != nil {
				t.Fatal("the designer preview counts as the crew seeing the date")
			}
			*f.tc.clock = f.tc.clock.Add(time.Minute)
			open()
			seen := f.designerView().DatesSeenAt
			if seen == nil || !seen.After(*firstSeen) {
				t.Fatalf("seen at %v after reopening, first seen %v", seen, firstSeen)
			}
		})
	}
}

func TestReplacedCrewIsNotToldAboutSomeoneElsesDates(t *testing.T) {
	t.Parallel()
	f := newDateChangeFixture(t)
	f.openCase()
	f.confirm()
	replaced := f.save(store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿忠", StartsOn: "2026-12-22"})
	assertChangedFrom(t, replaced.DateChange, "")
	if replaced.DatesSeenAt != nil {
		t.Fatal("the replaced crew's visit counts for the new crew")
	}
}

func TestAcceptedRescheduleKeepsTheConfirmedDateInTheNotice(t *testing.T) {
	t.Parallel()
	f := newDateChangeFixture(t)
	f.confirm()
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/reschedule", map[string]any{"name": "阿強", "startsOn": "2026-12-30", "reason": "前一場延誤"}, http.StatusOK, nil)
	assertChangedFrom(t, f.openCase().DateChange, "")
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", f.id), nil, http.StatusOK, nil)
	assertChangedFrom(t, f.openCase().DateChange, "2026-12-28")
}
