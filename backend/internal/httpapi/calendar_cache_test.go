package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type calendarProbe struct {
	tc      *testClient
	counter *queryCounter
}

type calendarResult struct {
	status  int
	header  http.Header
	body    string
	queries int64
}

func (p calendarProbe) get(token, ifNoneMatch string) calendarResult {
	p.tc.t.Helper()
	request, err := http.NewRequest(http.MethodGet, p.tc.server.URL+calendarPath(token), nil)
	if err != nil {
		p.tc.t.Fatal(err)
	}
	if ifNoneMatch != "" {
		request.Header.Set("If-None-Match", ifNoneMatch)
	}
	before := p.counter.count.Load()
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		p.tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	return calendarResult{status: response.StatusCode, header: response.Header, body: string(body), queries: p.counter.count.Load() - before}
}

func newCalendarProbe(t *testing.T) (calendarProbe, string) {
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	return calendarProbe{tc: tc, counter: counter}, tc.calendarFeedToken(http.MethodPost)
}

func TestCalendarFeedCacheHitRunsNoQueries(t *testing.T) {
	t.Parallel()
	probe, token := newCalendarProbe(t)
	first := probe.get(token, "")
	if first.status != http.StatusOK || first.queries == 0 {
		t.Fatalf("first request: status %d, %d queries", first.status, first.queries)
	}
	t.Logf("uncached feed request runs %d queries", first.queries)
	etag := first.header.Get("ETag")
	if !strings.HasPrefix(etag, `"`) || len(etag) < 10 || first.header.Get("Cache-Control") != "private, max-age=900" {
		t.Fatalf("headers: %v", first.header)
	}

	second := probe.get(token, "")
	if second.status != http.StatusOK || second.queries != 0 || second.body != first.body || second.header.Get("ETag") != etag {
		t.Fatalf("cache hit: status %d, %d queries, same body %v", second.status, second.queries, second.body == first.body)
	}

	notModified := probe.get(token, `"other", `+etag)
	if notModified.status != http.StatusNotModified || notModified.body != "" || notModified.queries != 0 || notModified.header.Get("ETag") != etag {
		t.Fatalf("conditional request: %+v", notModified)
	}
	if weak := probe.get(token, "W/"+etag); weak.status != http.StatusNotModified {
		t.Fatalf("weak validator: status %d", weak.status)
	}
	if stale := probe.get(token, `"stale"`); stale.status != http.StatusOK || stale.body != first.body {
		t.Fatalf("mismatched validator: status %d", stale.status)
	}

	wrong := probe.get("wrong-token", "")
	if wrong.status != http.StatusNotFound || wrong.queries != 0 || wrong.header.Get("Cache-Control") != "no-store" {
		t.Fatalf("wrong token while cached: status %d, %d queries, %v", wrong.status, wrong.queries, wrong.header)
	}
	if wrong := probe.get("wrong-token", etag); wrong.status != http.StatusNotFound {
		t.Fatalf("wrong token with etag: status %d", wrong.status)
	}

	*probe.tc.clock = probe.tc.clock.Add(calendarCacheTTL)
	if expired := probe.get(token, ""); expired.status != http.StatusOK || expired.queries == 0 {
		t.Fatalf("cache should expire after the TTL: status %d, %d queries", expired.status, expired.queries)
	}
}

func TestCalendarFeedCacheIsDroppedOnDesignerWrites(t *testing.T) {
	t.Parallel()
	probe, token := newCalendarProbe(t)
	tc := probe.tc
	caseID := tc.newCase("林宅")
	cached := probe.get(token, "")
	probe.get(token, "")

	var todo store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "確認磁磚色號", DueOn: "2026-12-20"}, http.StatusCreated, &todo)
	afterWrite := probe.get(token, cached.header.Get("ETag"))
	if afterWrite.status != http.StatusOK || afterWrite.queries == 0 || !strings.Contains(afterWrite.body, "確認磁磚色號") {
		t.Fatalf("after designer write: status %d, %d queries", afterWrite.status, afterWrite.queries)
	}

	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, nil)
	if hit := probe.get(token, ""); hit.queries != 0 {
		t.Fatalf("designer reads should keep the cache, ran %d queries", hit.queries)
	}
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": ""}, http.StatusBadRequest, nil)
	if rebuilt := probe.get(token, ""); rebuilt.queries == 0 {
		t.Fatal("any non-GET request should drop the cache")
	}
}

func TestCalendarFeedCacheIsDroppedOnCrewLinkWrites(t *testing.T) {
	t.Parallel()
	probe, token := newCalendarProbe(t)
	tc := probe.tc
	caseID := tc.newCase("林宅")
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-14", EndsOn: "2026-12-16"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	if before := probe.get(token, ""); !strings.Contains(before.body, "師傅尚未確認進場") {
		t.Fatalf("feed before confirm: %s", before.body)
	}
	probe.get(token, "")

	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "阿明"}, http.StatusOK, nil)
	after := probe.get(token, "")
	if after.queries == 0 || !strings.Contains(after.body, "師傅已確認進場") {
		t.Fatalf("after crew confirm: %d queries, body %s", after.queries, after.body)
	}
}

func TestCalendarFeedRotateAndDisableInvalidateCachedToken(t *testing.T) {
	t.Parallel()
	probe, first := newCalendarProbe(t)
	tc := probe.tc
	probe.get(first, "")
	probe.get(first, "")

	second := tc.calendarFeedToken(http.MethodPost)
	if old := probe.get(first, ""); old.status != http.StatusNotFound {
		t.Fatalf("old token after rotate: status %d", old.status)
	}
	probe.get(second, "")
	if hit := probe.get(second, ""); hit.status != http.StatusOK || hit.queries != 0 {
		t.Fatalf("new token cache hit: status %d, %d queries", hit.status, hit.queries)
	}
	if old := probe.get(first, ""); old.status != http.StatusNotFound || old.queries != 0 {
		t.Fatalf("old token against cached new token: status %d, %d queries", old.status, old.queries)
	}

	tc.do(http.MethodDelete, "/api/calendar-feed", nil, http.StatusNoContent, nil)
	if disabled := probe.get(second, ""); disabled.status != http.StatusNotFound {
		t.Fatalf("token after disable: status %d", disabled.status)
	}
}

func TestCalendarFeedCacheIgnoresBuildsThatRaceAWrite(t *testing.T) {
	t.Parallel()
	version := &dataVersion{}
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	cache := newCalendarFeedCache(version, func() time.Time { return now })
	started := version.current()
	version.bump()
	if entry := cache.store("token", []byte("old"), started); entry == nil || string(entry.body) != "old" {
		t.Fatal("the build result should still be served to its own request")
	}
	if cache.fresh() != nil {
		t.Fatal("a build that started before a write must not be cached")
	}
	cache.store("token", []byte("new"), version.current())
	if entry := cache.fresh(); entry == nil || !entry.matches("token") || entry.matches("") || entry.matches("other") {
		t.Fatalf("fresh entry: %+v", entry)
	}
}

func TestETagMatches(t *testing.T) {
	t.Parallel()
	cases := map[string]bool{`"a"`: true, `W/"a"`: true, `"b", "a"`: true, `*`: true, `"b"`: false, ``: false, `a`: false}
	for header, want := range cases {
		if got := etagMatches(header, `"a"`); got != want {
			t.Errorf("etagMatches(%q) = %v, want %v", header, got, want)
		}
	}
}
