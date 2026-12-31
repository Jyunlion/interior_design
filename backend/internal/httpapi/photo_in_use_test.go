package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type pairedFix struct {
	backupTestEnv
	caseID, itemID int64
	before         store.Photo
	fix            trackedUpload
	pair           store.BeforeAfterPair
	itemPath       string
}

func newPairedFix(t *testing.T) pairedFix {
	t.Helper()
	env := newBackupTestEnv(t)
	env.login()
	f := pairedFix{backupTestEnv: env, caseID: env.newCase("配對宅")}
	f.before = env.uploadPhoto(f.caseID)
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", f.caseID),
		store.SiteLogInput{LogDate: "2026-11-01", Summary: "現況", PhotoIDs: []int64{f.before.ID}}, http.StatusCreated, nil)
	f.itemID = env.punchItem(f.caseID, store.PunchItemInput{Location: "主臥", Description: "裂縫", Trade: "油漆"}).ID
	env.newContact(store.CrewContactInput{Name: "阿彩", Trades: []string{"油漆"}, Phone: "0911000111"})
	f.itemPath = fmt.Sprintf("/api/share/%s/punch-items/%d", env.dispatchPunch(f.caseID, "油漆").Token, f.itemID)
	fixID := uploadedPhotoID(env.anonymous(), f.itemPath+"/photos")
	f.fix = env.track("paired fix photo", "photos", fixID)
	f.report(fixID)
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", f.caseID),
		store.BeforeAfterPairInput{Space: "主臥", BeforePhotoID: f.before.ID, AfterPhotoID: fixID}, http.StatusCreated, &f.pair)
	env.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/cover", f.caseID), map[string]any{"photoId": fixID}, http.StatusOK, nil)
	return f
}

func (f pairedFix) report(photoIDs ...int64) {
	f.t.Helper()
	f.anonymous().do(http.MethodPost, f.itemPath+"/fix", store.PunchFixInput{Name: "阿彩", PhotoIDs: append([]int64{}, photoIDs...)}, http.StatusOK, nil)
}

func (f pairedFix) runJobAfterCleanupAge() {
	f.t.Helper()
	*f.clock = f.clock.Add(store.StaleShareUploadAge + 24*time.Hour)
	f.runBackupJob(testJobToken, http.StatusOK)
	f.login()
}

func (f pairedFix) requireStillShown() {
	f.t.Helper()
	if !f.uploadExists("photos", f.fix.id, f.fix.file) {
		f.t.Fatal("the photo in a before-after pair was deleted")
	}
	var album caseBeforeAfter
	f.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/before-after", f.caseID), nil, http.StatusOK, &album)
	if len(album.Pairs) != 1 || album.Pairs[0].AfterPhotoID != f.fix.id {
		f.t.Fatalf("pairs: %+v", album.Pairs)
	}
	var progress shareLinkResponse
	f.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", f.caseID), nil, http.StatusOK, &progress)
	f.anonymous().do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, f.fix.id), nil, http.StatusOK, nil)
	var choices store.CaseCoverChoices
	f.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/cover", f.caseID), nil, http.StatusOK, &choices)
	if choices.Mode != store.CoverPicked || choices.Photos[0].ID != f.fix.id {
		f.t.Fatalf("cover: %+v", choices)
	}
}

func TestFixPhotoTheDesignerPairedStaysWhenTheCrewReportsAgain(t *testing.T) {
	t.Parallel()
	f := newPairedFix(t)
	leftOut := f.track("fix photo nobody used", "photos", uploadedPhotoID(f.anonymous(), f.itemPath+"/photos"))
	f.report()
	f.requireStillShown()
	if f.uploadExists("photos", leftOut.id, leftOut.file) {
		t.Fatal("a fix photo left out of the report should be deleted")
	}
	f.do(http.MethodPut, fmt.Sprintf("/api/before-after/%d", f.pair.ID),
		store.BeforeAfterPairInput{Space: "主臥窗邊", BeforePhotoID: f.before.ID, AfterPhotoID: f.fix.id}, http.StatusOK, nil)

	f.deleteCase(f.caseID)
	if f.uploadExists("photos", f.fix.id, f.fix.file) {
		t.Fatal("a kept photo goes with its case")
	}
}

func TestFixPhotoTheDesignerPairedStaysAfterReopening(t *testing.T) {
	t.Parallel()
	f := newPairedFix(t)
	f.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", f.itemID), nil, http.StatusOK, nil)
	f.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/reopen", f.itemID), nil, http.StatusOK, nil)
	f.runJobAfterCleanupAge()
	f.requireStillShown()
}

func TestFixPhotoTheDesignerPairedStaysAfterDeletingTheDefect(t *testing.T) {
	t.Parallel()
	f := newPairedFix(t)
	f.do(http.MethodDelete, fmt.Sprintf("/api/punch-items/%d", f.itemID), nil, http.StatusNoContent, nil)
	f.runJobAfterCleanupAge()
	f.requireStillShown()
}
