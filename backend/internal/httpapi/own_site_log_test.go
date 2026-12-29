package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) siteLog(caseID int64, input store.SiteLogInput) store.SiteLog {
	tc.t.Helper()
	var log store.SiteLog
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), input, http.StatusCreated, &log)
	return log
}

func (tc *testClient) editSiteLog(log store.SiteLog, onlyMe *bool) store.SiteLog {
	tc.t.Helper()
	var saved store.SiteLog
	tc.do(http.MethodPut, fmt.Sprintf("/api/site-logs/%d", log.ID),
		store.SiteLogInput{LogDate: log.LogDate, Summary: log.Summary, PhotoIDs: log.PhotoIDs, OnlyMe: onlyMe}, http.StatusOK, &saved)
	return saved
}

func TestSiteLogKeptToHerselfLeavesEveryPageOfOthers(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	today := tc.store.Now().Format("2006-01-02")
	photo, after := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	log := tc.siteLog(caseID, store.SiteLogInput{LogDate: today, Summary: "牆面歪了要跟木工談", PhotoIDs: []int64{photo.ID}})
	tc.siteLog(caseID, store.SiteLogInput{LogDate: today, Summary: "廚房配管", PhotoIDs: []int64{after.ID}})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", caseID), store.BeforeAfterPairInput{Space: "客廳", BeforePhotoID: photo.ID, AfterPhotoID: after.ID}, http.StatusCreated, nil)
	tc.sendWeekly(caseID, store.WeeklyReportInput{Words: "本週進度", Done: "配管", Photos: weeklyPhotos(photo.ID)}, http.StatusOK)
	token := tc.progressLink(caseID)
	var peer store.ShareLink
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", caseID), nil, http.StatusOK, &peer)
	seenBy := func(token string) (string, int) {
		raw, err := json.Marshal(tc.shareView(token))
		if err != nil {
			t.Fatal(err)
		}
		request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, tc.server.URL+fmt.Sprintf("/api/share/%s/photos/%d", token, photo.ID), nil)
		if err != nil {
			t.Fatal(err)
		}
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close()
		return string(raw), response.StatusCode
	}
	mentionsPhoto := fmt.Sprintf(`"photoId":%d,`, photo.ID)
	pairsPhoto := fmt.Sprintf(`"beforePhotoId":%d,`, photo.ID)
	if page, status := seenBy(token); status != http.StatusOK || !strings.Contains(page, log.Summary) || !strings.Contains(page, mentionsPhoto) || !strings.Contains(page, pairsPhoto) {
		t.Fatalf("before hiding: status %d, page %s", status, page)
	}

	if hidden := tc.editSiteLog(log, new(true)); !hidden.OnlyMe {
		t.Fatalf("saved log = %+v", hidden)
	}
	if kept := tc.editSiteLog(log, nil); !kept.OnlyMe {
		t.Fatal("an edit that does not mention who sees the log showed it to the client")
	}
	page, status := seenBy(token)
	if status != http.StatusNotFound || strings.Contains(page, log.Summary) || strings.Contains(page, mentionsPhoto) || strings.Contains(page, pairsPhoto) || !strings.Contains(page, "廚房配管") {
		t.Fatalf("client still sees it: status %d, page %s", status, page)
	}
	if page, status := seenBy(peer.Token); status != http.StatusNotFound || strings.Contains(page, log.Summary) {
		t.Fatalf("peer still sees it: status %d", status)
	}
	if shown, err := tc.store.ShownClientPhoto(context.Background(), caseID); err != nil || (shown != nil && shown.ID == photo.ID) {
		t.Fatalf("client photo = %+v, %v", shown, err)
	}
	archived, err := tc.store.ListArchivePhotos(context.Background(), caseID)
	if err != nil || archived[0].Folder != "只給自己看的日誌" || archived[1].Folder != "施工日誌" {
		t.Fatalf("archive = %+v, %v", archived, err)
	}

	tc.editSiteLog(log, new(false))
	if page, status := seenBy(token); status != http.StatusOK || !strings.Contains(page, log.Summary) {
		t.Fatalf("shown again: status %d", status)
	}
}

func TestQuickNoteKeptToHerselfNeverJoinsTheLogTheClientReads(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	note := func(key, summary string, onlyMe bool) store.QuickRecord {
		var record store.QuickRecord
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quick-records", caseID),
			store.QuickRecordInput{Key: key, SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", Summary: summary, OnlyMe: &onlyMe}}, http.StatusOK, &record)
		return record
	}
	open := note("open-note-key-0001", "配管完成", false)
	own := note("own-note-key-00001", "師傅遲到", true)
	if own.AddedToLog || own.ID == open.ID {
		t.Fatalf("own note joined %+v", own)
	}
	if more := note("own-note-key-00002", "下次早點約", true); more.ID != own.ID {
		t.Fatalf("second own note = %+v, want log %d", more, own.ID)
	}
	if more := note("open-note-key-0002", "收工清潔", false); more.ID != open.ID {
		t.Fatalf("open note = %+v, want log %d", more, open.ID)
	}
}
