package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSiteLogKeepsPhotoOrderCaptionsAndCrews(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	first, second, third := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	var log store.SiteLog
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{
		LogDate: "2026-12-01", PhotoIDs: []int64{third, first}, Crews: []string{" 木作（阿木）2 人 ", "木作（阿木）2 人", ""}, Captions: map[int64]string{third: "廚房\n給水管", second: "不在這篇"},
	}, http.StatusCreated, &log)
	if log.Summary != "現場照片" || !slices.Equal(log.PhotoIDs, []int64{third, first}) || !slices.Equal(log.Crews, []string{"木作（阿木）2 人"}) || len(log.Captions) != 1 || log.Captions[third] != "廚房 給水管" {
		t.Fatalf("created log = %+v", log)
	}

	path := fmt.Sprintf("/api/site-logs/%d", log.ID)
	tc.do(http.MethodPut, path, map[string]any{"logDate": "2026-12-01", "summary": "放樣", "concealedWork": false, "photoIds": []int64{first, third}, "stopReason": ""}, http.StatusOK, &log)
	if !slices.Equal(log.PhotoIDs, []int64{first, third}) || len(log.Crews) != 1 || log.Captions[third] != "廚房 給水管" {
		t.Fatalf("an older app must not wipe crews and captions: %+v", log)
	}

	tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + "diary", SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", PhotoIDs: []int64{second}, Crews: []string{"木作（阿木）3 人", "水電"}, StopReason: "weather"}}, http.StatusOK)
	grown := tc.siteLogs(caseID)[0]
	if !slices.Equal(grown.PhotoIDs, []int64{first, third, second}) || !slices.Equal(grown.Crews, []string{"木作（阿木）3 人", "水電"}) || grown.StopReason != "weather" || grown.Summary != "放樣" {
		t.Fatalf("a later note should follow what is there: %+v", grown)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	var view struct {
		Progress struct {
			SiteLogs []map[string]any `json:"siteLogs"`
		} `json:"progress"`
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if len(view.Progress.SiteLogs) != 1 || view.Progress.SiteLogs[0]["crews"] != nil || fmt.Sprint(view.Progress.SiteLogs[0]["photoIds"]) != fmt.Sprintf("[%d %d %d]", first, third, second) {
		t.Fatalf("the client sees the photos in order and no crews: %+v", view.Progress.SiteLogs)
	}

	long := store.SiteLogInput{LogDate: "2026-12-01", Summary: "放樣", PhotoIDs: []int64{first}}
	long.Captions = map[int64]string{first: strings.Repeat("長", 101)}
	tc.do(http.MethodPut, path, long, http.StatusBadRequest, nil)
	long.Captions, long.Crews = nil, []string{strings.Repeat("長", 61)}
	tc.do(http.MethodPut, path, long, http.StatusBadRequest, nil)

	var emptied store.SiteLog
	tc.do(http.MethodPut, path, map[string]any{"logDate": "2026-12-01", "summary": "放樣", "photoIds": []int64{}, "crews": []string{}, "captions": map[string]string{}}, http.StatusOK, &emptied)
	if len(emptied.PhotoIDs) != 0 || len(emptied.Captions) != 0 || emptied.Crews == nil || len(emptied.Crews) != 0 {
		t.Fatalf("an emptied log should stay recorded as nobody there: %+v", emptied)
	}
}
