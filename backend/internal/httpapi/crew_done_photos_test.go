package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewRemovesAWrongPhotoFromItsDoneReport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 1, 0, 0, 0, time.UTC)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	carpenter := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-21", EndsOn: "2026-12-23"})
	other := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-24", EndsOn: "2026-12-26"})
	link, otherLink := "/api/share/"+tc.assignmentLink(carpenter), "/api/share/"+tc.assignmentLink(other)
	wrong, logged, kept := uploadedPhotoID(crew, link+"/crew-photos"), uploadedPhotoID(crew, link+"/crew-photos"), uploadedPhotoID(crew, link+"/crew-photos")
	handoff := uploadedPhotoID(crew, link+"/crew-photos?for=handoff")
	var view shareView
	crew.do(http.MethodPost, link+"/done", store.CrewDoneInput{Name: "阿木", PhotoIDs: []int64{wrong, logged, kept}, HandoffPhotoIDs: []int64{handoff}}, http.StatusOK, &view)
	if got := view.Crew.RemovablePhotoIDs; !slices.Equal(got, []int64{wrong, logged, kept, handoff}) {
		t.Fatalf("removable after the report = %v", got)
	}
	remove := func(link string, photoID int64, wantStatus int) {
		t.Helper()
		var target any
		if wantStatus == http.StatusOK {
			view = shareView{}
			target = &view
		}
		crew.do(http.MethodPost, fmt.Sprintf("%s/done-photos/%d/remove", link, photoID), nil, wantStatus, target)
	}
	remove(otherLink, wrong, http.StatusNotFound)
	remove(link, wrong, http.StatusOK)
	if !slices.Equal(view.Crew.PhotoIDs, []int64{logged, kept}) || view.Crew.DoneAt == nil {
		t.Fatalf("after removing = %+v", view.Crew.PhotoIDs)
	}
	remove(link, wrong, http.StatusNotFound)
	remove(link, handoff, http.StatusOK)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), map[string]any{"logDate": "2026-12-23", "summary": "木作完成", "photoIds": []int64{logged}}, http.StatusCreated, nil)
	if got := crew.sharedCrew(link[len("/api/share/"):]).RemovablePhotoIDs; !slices.Equal(got, []int64{kept}) {
		t.Fatalf("a photo in the site log must stay: removable = %v", got)
	}
	remove(link, logged, http.StatusConflict)

	*tc.clock = tc.clock.Add(time.Minute)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", carpenter), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	if got := crew.sharedCrew(link[len("/api/share/"):]).RemovablePhotoIDs; len(got) != 0 {
		t.Fatalf("after the designer confirmed, removable = %v", got)
	}
	remove(link, kept, http.StatusConflict)
}
