package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type missingPhotoFixture struct {
	tc         *testClient
	crew       *testClient
	caseID     int64
	carpenter  store.CrewAssignment
	painter    int64
	link       string
	painterURL string
	visitLink  string
}

func newMissingPhotoFixture(t *testing.T) *missingPhotoFixture {
	t.Helper()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 1, 0, 0, 0, time.UTC)
	tc.login()
	f := &missingPhotoFixture{tc: tc, crew: tc.anonymous(), caseID: tc.newCase("林宅")}
	f.carpenter = tc.assignWithPhotos(f.caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-21", EndsOn: "2026-12-23"}, "天花骨架", "管線走向", "檢修孔")
	f.painter = tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-24", EndsOn: "2026-12-26"})
	f.link, f.painterURL = tc.assignmentLink(f.carpenter.ID), "/api/share/"+tc.assignmentLink(f.painter)
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿木", Trades: []string{"木作"}}, http.StatusCreated, &contact)
	var visits shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &visits)
	f.visitLink = visits.Token
	return f
}

func (f *missingPhotoFixture) reportDone(reason string) {
	f.tc.t.Helper()
	f.crew.do(http.MethodPost, "/api/share/"+f.link+"/done", store.CrewDoneInput{Name: "阿木", PhotosMissingReason: reason}, http.StatusOK, nil)
}

func (f *missingPhotoFixture) expectCrewSees(step, answer string, askedAgain bool, missing int) {
	f.tc.t.Helper()
	for _, item := range f.crew.sharedCrew(f.link).PhotoItems {
		if len(item.PhotoIDs) == 0 && (item.Answer != answer || item.AskedAgain != askedAgain) {
			f.tc.t.Fatalf("%s: crew sees %+v, want answer %q asked again %v", step, item, answer, askedAgain)
		}
	}
	var view crewScheduleView
	f.crew.do(http.MethodGet, "/api/share/"+f.visitLink, nil, http.StatusOK, &view)
	listed := 0
	for _, visit := range view.Schedule.Finished {
		for _, need := range visit.Needs {
			if need.Kind == store.CrewNeedsPhotos {
				listed = need.Count
			}
		}
	}
	if listed != missing {
		f.tc.t.Fatalf("%s: my schedule asks for %d photos, want %d", step, listed, missing)
	}
}

func (f *missingPhotoFixture) expectHeldBack(step string, held bool) {
	f.tc.t.Helper()
	var view shareView
	f.crew.do(http.MethodGet, f.painterURL, nil, http.StatusOK, &view)
	if got := len(view.Crew.CoverHolds) > 0; got != held {
		f.tc.t.Fatalf("%s: the next trade is held back %v, want %v", step, got, held)
	}
}

func (f *missingPhotoFixture) photoGap() *store.ReadinessGap {
	f.tc.t.Helper()
	for _, crew := range f.tc.crewReadiness(f.caseID) {
		for _, gap := range crew.Gaps {
			if gap.Kind == store.GapPhotos {
				return &gap
			}
		}
	}
	return nil
}

func TestCrewThatSaysTheWorkWasNotDoneIsNotAskedForItsPhotosAgain(t *testing.T) {
	t.Parallel()
	f := newMissingPhotoFixture(t)
	f.reportDone("這次沒做這項")
	f.expectCrewSees("answered", "這次沒做這項", false, 0)
	f.expectHeldBack("the crew's word alone", true)
	if gap := f.photoGap(); gap == nil || gap.Reason != "這次沒做這項" {
		t.Fatalf("the designer's list must carry the reason: %+v", gap)
	}
	for _, item := range f.tc.scheduled(f.caseID, f.carpenter.ID).PhotoItems {
		if item.Answer != "這次沒做這項" {
			t.Fatalf("designer sees %+v", item)
		}
		f.tc.do(http.MethodPut, fmt.Sprintf("/api/photo-items/%d/waived", item.ID), store.CrewPhotoItemWaivedInput{Waived: true}, http.StatusOK, nil)
	}
	f.expectHeldBack("the designer agreed", false)
	if items := f.crew.sharedCrew(f.link).PhotoItems; len(items) != 0 {
		t.Fatalf("waived items stay off the crew link: %+v", items)
	}
}

func TestDesignerObjectsToTheReasonAndTheCrewIsAskedAgain(t *testing.T) {
	t.Parallel()
	f := newMissingPhotoFixture(t)
	path := fmt.Sprintf("/api/schedule/%d/photos-needed", f.carpenter.ID)
	f.reportDone("已經封起來了")
	f.expectCrewSees("answered", "已經封起來了", false, 0)
	f.crew.do(http.MethodPost, path, nil, http.StatusUnauthorized, nil)
	f.tc.do(http.MethodPost, "/api/schedule/999999/photos-needed", nil, http.StatusNotFound, nil)
	f.tc.do(http.MethodPost, path, nil, http.StatusOK, nil)
	f.expectCrewSees("asked again", "", true, 3)
	f.expectHeldBack("asked again", true)
	if gap := f.photoGap(); gap == nil || gap.Reason != "" {
		t.Fatalf("an answer the designer turned down is no answer: %+v", gap)
	}

	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", f.carpenter.ID), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	f.expectCrewSees("asked again although the work is confirmed", "", true, 3)

	*f.tc.clock = f.tc.clock.Add(time.Minute)
	item := f.carpenter.PhotoItems[0].ID
	photo := uploadedPhotoID(f.crew, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", f.link, item))
	f.expectCrewSees("one photographed", "", true, 2)
	f.crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/photo-items/%d/photos/%d/remove", f.link, item, photo), nil, http.StatusNoContent, nil)
	for _, shared := range f.crew.sharedCrew(f.link).PhotoItems {
		if shared.ID == item && (shared.Answer != "" || shared.AskedAgain) {
			t.Fatalf("removing the photo leaves the item simply missing: %+v", shared)
		}
	}
}

func TestPromiseToPhotographLaterStaysMissing(t *testing.T) {
	t.Parallel()
	f := newMissingPhotoFixture(t)
	f.reportDone("改天補拍")
	f.expectCrewSees("promised", "", false, 3)
	f.expectHeldBack("promised", true)
}

func TestItemsAddedAfterTheReportAreNotAnswered(t *testing.T) {
	t.Parallel()
	f := newMissingPhotoFixture(t)
	f.reportDone("這次沒做這項")
	input := store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-21", EndsOn: "2026-12-23", PhotoList: []string{"天花骨架", "管線走向", "檢修孔", "櫃體背板"}}
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.carpenter.ID), input, http.StatusOK, nil)
	unanswered := 0
	for _, item := range f.crew.sharedCrew(f.link).PhotoItems {
		if item.Answer == "" {
			unanswered++
		}
	}
	if gap := f.photoGap(); unanswered != 1 || gap == nil || gap.Reason != "" {
		t.Fatalf("unanswered = %d, gap = %+v", unanswered, gap)
	}
}
