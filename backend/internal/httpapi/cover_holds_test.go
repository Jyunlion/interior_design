package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func holdLines(holds []store.CoverHold) string {
	lines := []string{}
	for _, hold := range holds {
		lines = append(lines, hold.Trade+"："+strings.Join(hold.Names, "、"))
	}
	return strings.Join(lines, "\n")
}

func TestCoveringCrewIsToldToWaitWhilePhotosAreMissing(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	pay := int64(48765)
	waterproof := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "防水", CrewName: "阿防秘密", CrewPhone: "0900111222", Note: "防水備註", AgreedPay: &pay, StartsOn: "2026-12-18", EndsOn: "2026-12-22"}, "防水層與轉角", "試水水位", "門檻收邊")
	tiling := tc.assign(caseID, store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿磚", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	painting := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-24", EndsOn: "2026-12-28"})
	waterproofLink, tilingLink, paintingLink := tc.assignmentLink(waterproof.ID), tc.assignmentLink(tiling), tc.assignmentLink(painting)
	photo := uploadedPhotoID(crew, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", waterproofLink, waterproof.PhotoItems[0].ID))

	expectHold := func(when, want string) {
		t.Helper()
		if got := holdLines(crew.shareView(tilingLink).Crew.CoverHolds); got != want {
			t.Fatalf("%s: crew link hold = %q, want %q", when, got, want)
		}
		if got := holdLines(tc.scheduled(caseID, tiling).CoverHolds); got != want {
			t.Fatalf("%s: schedule hold = %q, want %q", when, got, want)
		}
		var link crewLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", tiling), nil, http.StatusOK, &link)
		if got := holdLines(link.CoverHolds); got != want {
			t.Fatalf("%s: link hold = %q, want %q", when, got, want)
		}
		var reminders store.DayReminders
		tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-23", nil, http.StatusOK, &reminders)
		if len(reminders.Crews) != 1 || holdLines(reminders.Crews[0].CoverHolds) != want {
			t.Fatalf("%s: reminders = %+v", when, reminders.Crews)
		}
	}

	expectHold("while the waterproofing still has time", "")
	crew.do(http.MethodPost, "/api/share/"+waterproofLink+"/done", store.CrewDoneInput{Name: "阿防秘密", PhotosMissingReason: "改天補拍"}, http.StatusOK, nil)
	expectHold("after the done report", "防水：試水水位、門檻收邊")
	if holds := crew.shareView(paintingLink).Crew.CoverHolds; len(holds) != 0 {
		t.Fatalf("painting does not cover waterproofing: %+v", holds)
	}
	if holds := crew.shareView(waterproofLink).Crew.CoverHolds; len(holds) != 0 {
		t.Fatalf("the waterproofer is not told to wait: %+v", holds)
	}
	_, body := crew.shareGet("/api/share/" + tilingLink)
	for _, secret := range []string{"阿防秘密", "0900111222", "防水備註", "48765", "改天補拍"} {
		if strings.Contains(body, secret) {
			t.Fatalf("tiling link leaks %q: %s", secret, body)
		}
	}
	if status, _ := crew.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", tilingLink, photo)); status != http.StatusNotFound {
		t.Fatalf("tiling link opens a waterproofing photo: %d", status)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", waterproof.ID), map[string]bool{"confirmed": true}, http.StatusOK, nil)
	expectHold("after confirming the work anyway", "防水：試水水位、門檻收邊")
	uploadedPhotoID(crew, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", waterproofLink, waterproof.PhotoItems[1].ID))
	expectHold("after one more photo", "防水：門檻收邊")
	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-items/%d/waived", waterproof.PhotoItems[2].ID), store.CrewPhotoItemWaivedInput{Waived: true}, http.StatusOK, nil)
	expectHold("after waiving the last item", "")
}

func TestHoldStartsTheDayBeforeTheCoveringCrewAndEndsWhenItIsDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 22, 1, 0, 0, 0, time.UTC)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "防水", StartsOn: "2026-12-18", EndsOn: "2026-12-24"}, "試水水位")
	tiling := tc.assign(caseID, store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿磚", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	link := tc.assignmentLink(tiling)
	if got := holdLines(crew.shareView(link).Crew.CoverHolds); got != "防水：試水水位" {
		t.Fatalf("hold the day before = %q", got)
	}
	crew.do(http.MethodPost, "/api/share/"+link+"/done", store.CrewDoneInput{Name: "阿磚"}, http.StatusOK, nil)
	if holds := crew.shareView(link).Crew.CoverHolds; len(holds) != 0 {
		t.Fatalf("finished work is not held: %+v", holds)
	}
}

func TestNextTradeNoticeNamesTheMissingPhotos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	waterproof := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "防水", CrewName: "阿防", StartsOn: "2026-12-18", EndsOn: "2026-12-20"}, "防水層與轉角", "試水水位")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "磁磚", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	link := tc.assignmentLink(waterproof.ID)
	uploadedPhotoID(crew, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", link, waterproof.PhotoItems[0].ID))
	crew.do(http.MethodPost, "/api/share/"+link+"/done", store.CrewDoneInput{Name: "阿防", PhotosMissingReason: "改天補拍"}, http.StatusOK, nil)

	notice := func() *nextTradeNotice {
		t.Helper()
		var activity []activityEntry
		tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
		if len(activity) != 1 || activity[0].NextTrade == nil {
			t.Fatalf("activity = %+v", activity)
		}
		var schedule []caseCrewAssignment
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
		if !reflect.DeepEqual(schedule[0].NextTrade, activity[0].NextTrade) {
			t.Fatalf("schedule notice %+v differs from activity notice %+v", schedule[0].NextTrade, activity[0].NextTrade)
		}
		return activity[0].NextTrade
	}
	before := notice()
	if got := before.PhotosMissing; len(got) != 1 || got[0] != (store.MissingPhotoItem{ID: waterproof.PhotoItems[1].ID, Name: "試水水位"}) {
		t.Fatalf("missing = %+v", got)
	}
	if got := holdLines(before.CoverHolds); got != "防水：試水水位" {
		t.Fatalf("holds = %q", got)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-items/%d/waived", waterproof.PhotoItems[1].ID), store.CrewPhotoItemWaivedInput{Waived: true}, http.StatusOK, nil)
	if got := notice(); len(got.PhotosMissing) != 0 || len(got.CoverHolds) != 0 {
		t.Fatalf("notice after waiving = %+v", got)
	}
}
