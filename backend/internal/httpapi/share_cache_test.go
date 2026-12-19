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

type shareProbe struct {
	tc      *testClient
	counter *queryCounter
}

type shareResult struct {
	status  int
	body    string
	queries int64
}

func (p shareProbe) get(client *testClient, token string) shareResult {
	p.tc.t.Helper()
	before := p.counter.count.Load()
	response, err := client.client.Get(p.tc.server.URL + "/api/share/" + token)
	if err != nil {
		p.tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	if response.StatusCode == http.StatusOK && (response.Header.Get("Cache-Control") != "no-store" || response.Header.Get("Referrer-Policy") != "no-referrer") {
		p.tc.t.Fatalf("share headers: %v", response.Header)
	}
	return shareResult{status: response.StatusCode, body: string(body), queries: p.counter.count.Load() - before}
}

func (p shareProbe) progressLink(name string) (int64, string) {
	caseID := p.tc.newCase(name)
	p.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "拆除完成"}, http.StatusCreated, nil)
	var link shareLinkResponse
	p.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return caseID, link.Token
}

func newShareProbe(t *testing.T) shareProbe {
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	return shareProbe{tc: tc, counter: counter}
}

func TestShareViewCacheHitRunsNoQueries(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	_, token := probe.progressLink("林宅")
	client := probe.tc.anonymous()

	first := probe.get(client, token)
	if first.status != http.StatusOK || first.queries == 0 || !strings.Contains(first.body, "拆除完成") {
		t.Fatalf("first open: status %d, %d queries", first.status, first.queries)
	}
	t.Logf("uncached progress link open runs %d queries", first.queries)

	second := probe.get(client, token)
	if second.status != http.StatusOK || second.queries != 0 || second.body != first.body {
		t.Fatalf("cache hit: status %d, %d queries, same body %v", second.status, second.queries, second.body == first.body)
	}
	if preview := probe.get(probe.tc, token); preview.queries != 0 || preview.body != first.body {
		t.Fatalf("designer preview while cached: %d queries", preview.queries)
	}

	*probe.tc.clock = probe.tc.clock.Add(shareCacheTTL)
	if expired := probe.get(client, token); expired.status != http.StatusOK || expired.queries == 0 {
		t.Fatalf("cache should expire after the TTL: %d queries", expired.queries)
	}
}

func TestShareViewCacheStillRecordsClientOpensAfterPreview(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	caseID, token := probe.progressLink("林宅")
	client := probe.tc.anonymous()
	opens := func() []store.LinkOpen {
		var result []store.LinkOpen
		probe.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", caseID), nil, http.StatusOK, &result)
		return result
	}

	probe.get(probe.tc, token)
	if recorded := opens(); len(recorded) != 0 {
		t.Fatalf("designer preview counted as an open: %+v", recorded)
	}
	open := probe.get(client, token)
	if open.queries != 1 {
		t.Fatalf("client open on a cached preview should only record the open, ran %d queries", open.queries)
	}
	if recorded := opens(); len(recorded) != 1 || recorded[0].OpenCount != 1 {
		t.Fatalf("client open after preview: %+v", recorded)
	}
	*probe.tc.clock = probe.tc.clock.Add(time.Minute)
	if again := probe.get(client, token); again.queries != 0 {
		t.Fatalf("repeat open within the visit window ran %d queries", again.queries)
	}
}

func TestShareViewCacheIsDroppedOnWritesButNotOnLoginOrErrorReports(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	caseID, token := probe.progressLink("林宅")
	client := probe.tc.anonymous()
	probe.get(client, token)

	probe.tc.login()
	probe.tc.do(http.MethodPost, "/api/auth/logout", nil, http.StatusOK, nil)
	probe.tc.login()
	client.do(http.MethodPost, "/api/client-errors", ClientErrorInput{Kind: "error", Message: "boom", URL: "/s/x"}, http.StatusNoContent, nil)
	if hit := probe.get(client, token); hit.queries != 0 {
		t.Fatalf("login, logout and error reports should keep the cache, ran %d queries", hit.queries)
	}

	probe.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "水電配管"}, http.StatusCreated, nil)
	after := probe.get(client, token)
	if after.queries == 0 || !strings.Contains(after.body, "水電配管") {
		t.Fatalf("after designer write: %d queries, body %s", after.queries, after.body)
	}
}

func TestShareViewCacheKeysOnTaipeiDate(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	_, token := probe.progressLink("林宅")
	client := probe.tc.anonymous()
	*probe.tc.clock = time.Date(2026, 12, 1, 15, 55, 0, 0, time.UTC)
	probe.get(client, token)
	if hit := probe.get(client, token); hit.queries != 0 {
		t.Fatalf("same Taipei day should hit, ran %d queries", hit.queries)
	}
	*probe.tc.clock = probe.tc.clock.Add(6 * time.Minute)
	if next := probe.get(client, token); next.status != http.StatusOK || next.queries == 0 {
		t.Fatalf("a new Taipei day must rebuild the view, ran %d queries", next.queries)
	}
}

func TestShareViewCacheRevokeAndTokenIsolation(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	_, first := probe.progressLink("林宅")
	_, second := probe.progressLink("陳宅")
	client := probe.tc.anonymous()
	probe.get(client, first)
	probe.get(client, second)

	firstView, secondView := probe.get(client, first), probe.get(client, second)
	if firstView.queries != 0 || secondView.queries != 0 || !strings.Contains(firstView.body, "林宅") || !strings.Contains(secondView.body, "陳宅") || strings.Contains(firstView.body, "陳宅") {
		t.Fatalf("cached views mixed up: %s / %s", firstView.body, secondView.body)
	}
	if unknown := probe.get(client, first+"x"); unknown.status != http.StatusNotFound {
		t.Fatalf("unknown token: status %d", unknown.status)
	}

	probe.tc.do(http.MethodDelete, "/api/share-links/"+first, nil, http.StatusNoContent, nil)
	if revoked := probe.get(client, first); revoked.status != http.StatusNotFound {
		t.Fatalf("revoked link: status %d", revoked.status)
	}
	if kept := probe.get(client, second); kept.status != http.StatusOK || !strings.Contains(kept.body, "陳宅") {
		t.Fatalf("other link after revoke: status %d", kept.status)
	}
}

func TestShareViewCacheEvictsLeastRecentlyUsed(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	version := &dataVersion{}
	cache := newShareViewCache(version, func() time.Time { return now }, 2)
	for _, token := range []string{"a", "b"} {
		cache.store(token, []byte(token), cache.stamp(), time.Time{})
	}
	cache.lookup("a")
	cache.store("c", []byte("c"), cache.stamp(), time.Time{})
	if _, ok := cache.lookup("b"); ok {
		t.Fatal("least recently used entry should be evicted")
	}
	for _, token := range []string{"a", "c"} {
		if hit, ok := cache.lookup(token); !ok || string(hit.body) != token {
			t.Fatalf("entry %q missing or wrong", token)
		}
	}
	if cache.size() != 2 {
		t.Fatalf("size = %d", cache.size())
	}

	stale := cache.stamp()
	version.bump()
	cache.store("d", []byte("d"), stale, time.Time{})
	if _, ok := cache.lookup("d"); ok {
		t.Fatal("a view built before a write must not be cached")
	}
}
