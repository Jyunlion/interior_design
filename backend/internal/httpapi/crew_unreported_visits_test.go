package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestVisitPastItsLastDayStaysOnMyScheduleUntilReportedDone(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	tc := f.tc
	unlinked := tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "弱電", CrewName: "阿明", StartsOn: f.input.StartsOn, EndsOn: f.input.EndsOn})
	unreported := func() []store.CrewUnreportedVisit {
		t.Helper()
		view := f.openVisits()
		if slices.ContainsFunc(view.Schedule.Visits, func(visit store.CrewScheduleVisit) bool {
			return visit.ID == unlinked && visit.EndsOn < taipeiDay(*tc.clock)
		}) {
			t.Fatalf("a past visit is listed as upcoming: %+v", view.Schedule.Visits)
		}
		return view.Schedule.Unreported
	}
	f.days(5)
	if got := unreported(); len(got) != 0 || len(f.openVisits().Schedule.Visits) != 2 {
		t.Fatalf("on the last day the visit is still under way: %+v", got)
	}
	f.days(1)
	want := []store.CrewUnreportedVisit{{ID: f.id, Trade: "水電", CaseName: f.caseName(), StartsOn: f.input.StartsOn, EndsOn: f.input.EndsOn, CrewToken: f.caseLink}}
	if got := unreported(); !slices.Equal(got, want) || len(f.openVisits().Schedule.Visits) != 0 {
		t.Fatalf("the day after = %+v, want %+v", got, want)
	}

	more := func(endsOn string, status int) {
		t.Helper()
		f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/reschedule", store.CrewRescheduleInput{Name: "阿明", StartsOn: f.input.StartsOn, EndsOn: endsOn, Reason: "材料未到"}, status, nil)
	}
	more(tc.clock.AddDate(0, 0, -1).Format(time.DateOnly), http.StatusBadRequest)
	more("", http.StatusBadRequest)
	more(tc.clock.AddDate(0, 0, 2).Format(time.DateOnly), http.StatusOK)
	if got := unreported(); len(got) != 1 || !got[0].Rescheduling {
		t.Fatalf("asked for more days = %+v", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/dismiss", f.id), nil, http.StatusOK, nil)

	f.days(29)
	if got := unreported(); len(got) != 1 {
		t.Fatalf("30 days later = %+v", got)
	}
	f.days(1)
	if got := unreported(); len(got) != 0 {
		t.Fatalf("31 days later = %+v", got)
	}
	f.days(-20)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", f.caseID), nil, http.StatusOK, nil)
	if got := unreported(); len(got) != 0 {
		t.Fatalf("archived case = %+v", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/unarchive", f.caseID), nil, http.StatusOK, nil)
	f.finish()
	if view := f.openVisits(); len(view.Schedule.Unreported) != 0 || len(view.Schedule.Finished) != 1 {
		t.Fatalf("reported done = %+v", view.Schedule)
	}
}

func TestVisitOfAnAcceptedCaseIsNotAskedForACompletionReport(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.days(8)
	if got := f.openVisits().Schedule.Unreported; len(got) != 1 {
		t.Fatalf("before acceptance = %+v", got)
	}
	var link shareLinkResponse
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", f.caseID), nil, http.StatusOK, &link)
	signature, _ := signaturePNG(t)
	f.crew.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "林小姐", "signature": signature}, http.StatusOK, nil)
	if got := f.openVisits().Schedule.Unreported; len(got) != 0 {
		t.Fatalf("after acceptance = %+v", got)
	}
}

func (f *crewContentFixture) caseName() string {
	f.tc.t.Helper()
	var c store.CaseWithSummary
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", f.caseID), nil, http.StatusOK, &c)
	return c.Name
}

func TestCrewUndoesAPhotoUntilTheDesignerReliesOnIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	assignment := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-02"}, "給水管走向")
	token, itemID := tc.assignmentLink(assignment.ID), assignment.PhotoItems[0].ID
	path := fmt.Sprintf("/api/share/%s/photo-items/%d/photos", token, itemID)
	take := func() int64 {
		*tc.clock = tc.clock.Add(time.Minute)
		return uploadedPhotoID(crew, path)
	}
	undo := func(photoID int64, status int) {
		t.Helper()
		crew.do(http.MethodPost, fmt.Sprintf("%s/%d/remove", path, photoID), nil, status, nil)
	}
	assertRemovable := func(step string, want ...int64) {
		t.Helper()
		if got := crew.shareView(token).Crew.PhotoItems[0].RemovableIDs; !slices.Equal(got, want) {
			t.Fatalf("%s: removable = %v, want %v", step, got, want)
		}
	}
	early, logged, accepted := take(), take(), take()
	own := tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/photo-items/%d/photos", itemID), store.CrewPhotoItemPhotosInput{PhotoIDs: []int64{own}}, http.StatusOK, nil)
	assertRemovable("just taken", early, logged, accepted)
	undo(own, http.StatusConflict)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "配管", PhotoIDs: []int64{logged}}, http.StatusCreated, nil)
	assertRemovable("used in a site log", early, accepted)
	undo(logged, http.StatusConflict)

	crew.do(http.MethodPost, "/api/share/"+token+"/done", store.CrewDoneInput{Name: "阿明"}, http.StatusOK, nil)
	assertRemovable("reported done", early, accepted)
	undo(early, http.StatusNoContent)
	undo(early, http.StatusNotFound)

	*tc.clock = tc.clock.Add(time.Minute)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", assignment.ID), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	assertRemovable("designer confirmed")
	if message := crew.refusal(fmt.Sprintf("%s/%d/remove", path, accepted), nil); !strings.Contains(message, "設計師已經") {
		t.Fatalf("message = %q", message)
	}
	late := take()
	assertRemovable("added after the confirmation", late)
	undo(late, http.StatusNoContent)
}
