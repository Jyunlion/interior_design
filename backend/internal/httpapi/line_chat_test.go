package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/linechat"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

const testJobToken = "job-secret"

type fakeSummarizer struct {
	mu       sync.Mutex
	requests []linechat.DayRequest
	fail     bool
}

func (f *fakeSummarizer) Source() string {
	return linechat.SourceAI
}

func (f *fakeSummarizer) Summarize(_ context.Context, request linechat.DayRequest) (linechat.DayDigest, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.fail {
		return linechat.DayDigest{}, errors.New("upstream down")
	}
	f.requests = append(f.requests, request)
	return linechat.DayDigest{
		Progress:         []string{fmt.Sprintf("%s 共 %d 則", request.Date, len(request.Messages))},
		Issues:           []string{},
		Decisions:        []string{},
		Todos:            []string{},
		ChangeCandidates: []linechat.ChangeCandidate{{Title: "客廳加嵌燈", Reason: "陳小姐提出"}},
		LogText:          "水電配管完成",
	}, nil
}

func newLineTestClient(t *testing.T, summarizer linechat.Summarizer) *testClient {
	t.Helper()
	return newLineTestClientWithStore(t, storetest.Open(t), summarizer)
}

func newLineTestClientWithStore(t *testing.T, dataStore *store.Store, summarizer linechat.Summarizer) *testClient {
	t.Helper()
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	tc := &testClient{t: t, store: dataStore, clock: &now}
	dataStore.SetClock(func() time.Time { return *tc.clock })
	tc.server = httptest.NewServer(NewRouter(Config{Store: dataStore, Password: testPassword, Summarizer: summarizer, JobToken: testJobToken}))
	t.Cleanup(tc.server.Close)
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookie jar: %v", err)
	}
	tc.client = &http.Client{Jar: jar}
	return tc
}

func (tc *testClient) runDailyJob(token string, wantStatus int) dailyDigestResponse {
	tc.t.Helper()
	request, err := http.NewRequest(http.MethodPost, tc.server.URL+"/api/jobs/daily-digest", nil)
	if err != nil {
		tc.t.Fatalf("new request: %v", err)
	}
	if token != "" {
		request.Header.Set(jobTokenHeader, token)
	}
	var response dailyDigestResponse
	tc.send(request, wantStatus, &response)
	return response
}

const crewExport = "[LINE] 與王師傅的聊天\n儲存日期：2026/12/01 08:00\n\n" +
	"2026/11/29（日）\n08:00\t王師傅\t拆除開始\n" +
	"2026/11/30（一）\n09:15\t王師傅\t廚房配管\n09:20\t林設計\t好\n"

func createLineCase(tc *testClient) int64 {
	tc.t.Helper()
	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "信義區林宅", "address": "台北市信義區"}, http.StatusCreated, &created)
	return created.ID
}

func TestLineImportDigestAndSaveAsSiteLog(t *testing.T) {
	t.Parallel()
	summarizer := &fakeSummarizer{}
	tc := newLineTestClient(t, summarizer)
	tc.login()
	caseID := createLineCase(tc)
	importPath := fmt.Sprintf("/api/cases/%d/line-imports", caseID)

	var result store.LineImportResult
	tc.do(http.MethodPost, importPath, map[string]string{"text": crewExport}, http.StatusOK, &result)
	if result.ChatName != "王師傅" || result.Imported != 3 || result.Duplicates != 0 || strings.Join(result.Dates, ",") != "2026-11-29,2026-11-30" {
		t.Fatalf("first import = %#v", result)
	}

	again := crewExport + "10:00\t王師傅\t明天封板\n"
	tc.do(http.MethodPost, importPath, map[string]string{"text": again, "chatName": "王師傅"}, http.StatusOK, &result)
	if result.Imported != 1 || result.Duplicates != 3 || strings.Join(result.Dates, ",") != "2026-11-30" {
		t.Fatalf("re-import = %#v", result)
	}
	tc.do(http.MethodPost, importPath, map[string]string{"text": "隨便一段文字"}, http.StatusBadRequest, nil)

	var digest store.LineDigest
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/line-days/2026-11-30/digest", caseID), nil, http.StatusOK, &digest)
	if digest.Status != store.DigestDraft || digest.Source != linechat.SourceAI || digest.MessageCount != 3 || digest.Content.LogText != "水電配管完成" {
		t.Fatalf("digest = %#v", digest)
	}
	request := summarizer.requests[0]
	if request.CaseName != "信義區林宅" || request.Messages[0].ChatName != "王師傅" || request.Messages[0].Time != "09:15" {
		t.Errorf("summarizer request = %#v", request)
	}

	var days []store.LineDay
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/line-days", caseID), nil, http.StatusOK, &days)
	if len(days) != 2 || days[0].Date != "2026-11-30" || days[0].Digest == nil || days[1].Digest != nil {
		t.Fatalf("days = %#v", days)
	}

	var messages []linechat.DayMessage
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/line-days/2026-11-29/messages", caseID), nil, http.StatusOK, &messages)
	if len(messages) != 1 || messages[0].Body != "拆除開始" {
		t.Fatalf("messages = %#v", messages)
	}

	var log store.SiteLog
	siteLogPath := fmt.Sprintf("/api/line-digests/%d/site-log", digest.ID)
	tc.do(http.MethodPost, siteLogPath, map[string]any{"logDate": "2026-11-30", "summary": "水電配管完成，明天封板", "photoIds": []int64{}}, http.StatusCreated, &log)
	if log.CaseID != caseID || log.Summary != "水電配管完成，明天封板" {
		t.Fatalf("site log = %#v", log)
	}
	tc.do(http.MethodPost, siteLogPath, map[string]any{"logDate": "2026-11-30", "summary": "again"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/line-days/2026-11-30/digest", caseID), nil, http.StatusConflict, nil)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/line-days", caseID), nil, http.StatusOK, &days)
	if days[0].Digest.Status != store.DigestSaved || days[0].Digest.SiteLogID == nil || *days[0].Digest.SiteLogID != log.ID {
		t.Fatalf("saved digest = %#v", days[0].Digest)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/site-logs/%d", log.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/line-days", caseID), nil, http.StatusOK, &days)
	if days[0].Digest.Status != store.DigestDraft || days[0].Digest.SiteLogID != nil {
		t.Fatalf("digest after deleting its site log = %#v", days[0].Digest)
	}
	tc.do(http.MethodPost, siteLogPath, map[string]any{"logDate": "2026-11-30", "summary": "重新存一次"}, http.StatusCreated, nil)
}

func TestDailyDigestJob(t *testing.T) {
	t.Parallel()
	summarizer := &fakeSummarizer{}
	tc := newLineTestClient(t, summarizer)
	tc.login()
	caseID := createLineCase(tc)
	importPath := fmt.Sprintf("/api/cases/%d/line-imports", caseID)
	tc.do(http.MethodPost, importPath, map[string]string{"text": crewExport + "\n2026/12/01（二）\n07:00\t王師傅\t今天的不算\n"}, http.StatusOK, nil)

	tc.runDailyJob("", http.StatusUnauthorized)
	tc.runDailyJob("wrong", http.StatusUnauthorized)

	response := tc.runDailyJob(testJobToken, http.StatusOK)
	if response.From != "2026-11-24" || response.To != "2026-11-30" || response.Generated != 2 || response.Failed != 0 {
		t.Fatalf("first run = %#v", response)
	}
	if response = tc.runDailyJob(testJobToken, http.StatusOK); response.Generated != 0 {
		t.Fatalf("second run should find nothing new: %#v", response)
	}

	tc.do(http.MethodPost, importPath, map[string]string{"text": crewExport + "10:00\t王師傅\t明天封板\n"}, http.StatusOK, nil)
	var days []store.LineDay
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/line-days", caseID), nil, http.StatusOK, &days)
	if !days[1].HasNewMessages || days[1].Date != "2026-11-30" {
		t.Fatalf("expected new messages flag on 11/30: %#v", days)
	}
	if response = tc.runDailyJob(testJobToken, http.StatusOK); response.Generated != 1 {
		t.Fatalf("third run should refresh the stale draft: %#v", response)
	}

	summarizer.fail = true
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/line-days/2026-12-01/digest", caseID), nil, http.StatusBadGateway, nil)
}

func TestAFailedDigestShowsOnItsDayUntilItSucceeds(t *testing.T) {
	t.Parallel()
	summarizer := &fakeSummarizer{fail: true}
	tc := newLineTestClient(t, summarizer)
	tc.login()
	caseID := createLineCase(tc)
	casePath := fmt.Sprintf("/api/cases/%d", caseID)
	tc.do(http.MethodPost, casePath+"/line-imports", map[string]string{"text": crewExport}, http.StatusOK, nil)
	failedDays := func() []string {
		var raw json.RawMessage
		tc.do(http.MethodGet, casePath+"/line-days", nil, http.StatusOK, &raw)
		if strings.Contains(string(raw), "upstream") {
			t.Fatalf("the provider's error reaches the page: %s", raw)
		}
		var days []store.LineDay
		if err := json.Unmarshal(raw, &days); err != nil {
			t.Fatal(err)
		}
		failed := []string{}
		for _, day := range days {
			if day.DigestFailed {
				failed = append(failed, day.Date)
			}
		}
		return failed
	}
	if failed := failedDays(); len(failed) != 0 {
		t.Fatalf("before the job: %v", failed)
	}
	for range 2 {
		if response := tc.runDailyJob(testJobToken, http.StatusOK); response.Failed != 2 {
			t.Fatalf("job = %+v", response)
		}
	}
	if failed := failedDays(); !slices.Equal(failed, []string{"2026-11-30", "2026-11-29"}) {
		t.Fatalf("after the job: %v", failed)
	}
	summarizer.fail = false
	tc.do(http.MethodPost, casePath+"/line-days/2026-11-30/digest", nil, http.StatusOK, nil)
	if failed := failedDays(); !slices.Equal(failed, []string{"2026-11-29"}) {
		t.Fatalf("after trying again: %v", failed)
	}
	if response := tc.runDailyJob(testJobToken, http.StatusOK); response.Generated != 1 {
		t.Fatalf("the next night = %+v", response)
	}
	if failed := failedDays(); len(failed) != 0 {
		t.Fatalf("after the next night: %v", failed)
	}
	summarizer.fail = true
	tc.do(http.MethodPost, casePath+"/line-days/2026-11-29/digest", nil, http.StatusBadGateway, nil)
	if failed := failedDays(); !slices.Equal(failed, []string{"2026-11-29"}) {
		t.Fatalf("after a failed refresh: %v", failed)
	}
	tc.do(http.MethodPost, casePath+"/archive", nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, casePath, nil, http.StatusNoContent, nil)
}

func TestDailyDigestJobDisabledWithoutToken(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.runDailyJob("anything", http.StatusUnauthorized)
}

func TestArchivedCaseSkipsDailyDigestAndDeletesLineData(t *testing.T) {
	t.Parallel()
	summarizer := &fakeSummarizer{}
	tc := newLineTestClient(t, summarizer)
	tc.login()
	caseID := createLineCase(tc)
	casePath := fmt.Sprintf("/api/cases/%d", caseID)
	tc.do(http.MethodPost, casePath+"/line-imports", map[string]string{"text": crewExport}, http.StatusOK, nil)
	var digest store.LineDigest
	tc.do(http.MethodPost, casePath+"/line-days/2026-11-30/digest", nil, http.StatusOK, &digest)

	tc.do(http.MethodPost, casePath+"/archive", nil, http.StatusOK, nil)
	if response := tc.runDailyJob(testJobToken, http.StatusOK); response.Generated != 0 {
		t.Fatalf("archived case should be skipped: %#v", response)
	}
	tc.do(http.MethodDelete, casePath, nil, http.StatusNoContent, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/line-digests/%d/site-log", digest.ID), map[string]any{"logDate": "2026-11-30", "summary": "x"}, http.StatusNotFound, nil)
}
