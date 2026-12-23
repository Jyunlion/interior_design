package httpapi

import (
	"fmt"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const titledShareIndex = `<!doctype html><html><head><title>室內設計工具</title>
<script type="module" crossorigin src="/assets/index-a1.js"></script></head><body></body></html>`

func shareSite(t *testing.T, dataStore *store.Store) http.Handler {
	t.Helper()
	dir := writeStaticFixture(t, map[string]string{"index.html": titledShareIndex, ".vite/manifest.json": shareFixtureManifest})
	return NewRouter(Config{Store: dataStore, Password: testPassword, StaticDir: dir})
}

func wantMeta(t *testing.T, body string, meta shareMeta) {
	t.Helper()
	tags := string(meta.tags("http://example.com/share-preview.png"))
	if strings.Count(body, "<title>") != 1 || !strings.Contains(body, tags) {
		t.Fatalf("want tags\n%s\ngot\n%s", tags, body)
	}
}

func TestEveryShareKindHasPreviewText(t *testing.T) {
	t.Parallel()
	declared := declaredShareKinds(t)
	for _, kind := range declared {
		meta := shareMetaByKind[kind]
		if meta.title == "" || meta.description == "" {
			t.Errorf("share kind %q has no title or description in shareMetaByKind", kind)
		}
	}
	for kind := range shareMetaByKind {
		if !slices.Contains(declared, kind) {
			t.Errorf("shareMetaByKind lists unknown share kind %q", kind)
		}
	}
}

func TestSharePreviewNamesOnlyTheDocumentAndStudio(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	seed := tc.seedLeakSweepCase()
	site := shareSite(t, tc.store)
	for _, kind := range declaredShareKinds(t) {
		token := seed.links[kind]
		if token == "" {
			t.Fatalf("sweep made no %q link", kind)
		}
		body := fetchStatic(t, site, "/s/"+token, "").Body.String()
		meta := shareMetaByKind[kind]
		meta.title += "｜林設計"
		wantMeta(t, body, meta)
		private := []string{"陳宅", "信義區", "甲師傅", "陳小姐", token}
		for _, value := range seed.canaries {
			private = append(private, value)
		}
		for _, value := range private {
			if strings.Contains(body, value) {
				t.Errorf("%s preview exposes %q", kind, value)
			}
		}
	}
	for page, meta := range progressPageMeta {
		meta.title += "｜林設計"
		wantMeta(t, fetchStatic(t, site, "/s/"+seed.links[store.ShareProgress]+page, "").Body.String(), meta)
		wantMeta(t, fetchStatic(t, site, "/s/"+seed.links[store.ShareQuote]+page, "").Body.String(), unknownShareMeta)
	}
	wantMeta(t, fetchStatic(t, site, "/s/"+seed.links[store.ShareProgress]+"/other", "").Body.String(), unknownShareMeta)
}

func TestSharePreviewEscapesStudioName(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, quote := tc.sentQuote("預覽")
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": `"><script>alert(1)</script></title>&'`}, http.StatusOK, nil)
	body := fetchStatic(t, shareSite(t, tc.store), "/s/"+quote.ShareToken, "").Body.String()
	escaped := `報價單｜&#34;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;/title&gt;&amp;&#39;`
	if strings.Contains(body, "<script>alert") || !strings.Contains(body, "<title>"+escaped+"</title>") || !strings.Contains(body, `<meta property="og:title" content="`+escaped+`">`) {
		t.Fatalf("studio name is not escaped: %s", body)
	}
}

func TestSharePreviewIsIdenticalForClosedUnknownAndMalformedTokens(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, quote := tc.sentQuote("預覽")
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "林設計"}, http.StatusOK, nil)
	site := shareSite(t, tc.store)
	open := fetchStatic(t, site, "/s/"+quote.ShareToken, "")
	tc.do(http.MethodDelete, "/api/share-links/"+quote.ShareToken, nil, http.StatusNoContent, nil)

	closed := fetchStatic(t, site, "/s/"+quote.ShareToken, "")
	wantMeta(t, closed.Body.String(), unknownShareMeta)
	if strings.Contains(closed.Body.String(), "林設計") {
		t.Fatal("closed link preview names the studio")
	}
	for _, path := range []string{"/s/" + strings.Repeat("A", 43), "/s/short", "/s/", "/s/" + quote.ShareToken + "/other", "/s/%00%ff"} {
		other := fetchStatic(t, site, path, "")
		if other.Code != http.StatusOK || other.Body.String() != closed.Body.String() || other.Header().Get("ETag") != closed.Header().Get("ETag") {
			t.Errorf("%s: status %d differs from a closed link: %s", path, other.Code, other.Body.String())
		}
	}

	revalidate := httptest.NewRequest(http.MethodGet, "/s/"+quote.ShareToken, nil)
	revalidate.Header.Set("If-None-Match", open.Header().Get("ETag"))
	stale := httptest.NewRecorder()
	site.ServeHTTP(stale, revalidate)
	if stale.Code != http.StatusOK {
		t.Fatalf("closing a link kept the cached preview: status %d", stale.Code)
	}
	revalidate.Header.Set("If-None-Match", closed.Header().Get("ETag"))
	fresh := httptest.NewRecorder()
	site.ServeHTTP(fresh, revalidate)
	if fresh.Code != http.StatusNotModified {
		t.Fatalf("unchanged page is sent again: status %d", fresh.Code)
	}
}

func TestSharePreviewCostsOneQueryAndIsNotAnOpen(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID, quote := tc.sentQuote("預覽")
	site := shareSite(t, tc.store)
	fetch := func(path string) int64 {
		before := counter.count.Load()
		response := fetchStatic(t, site, path, "gzip")
		if response.Code != http.StatusOK || response.Header().Get("X-Robots-Tag") != "noindex" {
			t.Fatalf("%s: status %d headers %v", path, response.Code, response.Header())
		}
		return counter.count.Load() - before
	}
	if got := fetch("/s/" + quote.ShareToken); got != 1 {
		t.Errorf("preview ran %d queries, want 1", got)
	}
	if got := fetch("/s/malformed"); got != 0 {
		t.Errorf("malformed token ran %d queries, want 0", got)
	}
	var opens []store.LinkOpen
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", caseID), nil, http.StatusOK, &opens)
	if len(opens) != 0 {
		t.Fatalf("fetching the HTML counted as an open: %+v", opens)
	}
}

func TestSharePreviewFallsBackWhenTheDatabaseFails(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	site := shareSite(t, tc.store)
	if err := tc.store.Close(); err != nil {
		t.Fatal(err)
	}
	response := fetchStatic(t, site, "/s/"+strings.Repeat("A", 43), "")
	if response.Code != http.StatusOK {
		t.Fatalf("status %d", response.Code)
	}
	wantMeta(t, response.Body.String(), unknownShareMeta)
}

func TestSharePreviewImageIsBuiltWithTheFrontend(t *testing.T) {
	t.Parallel()
	file, err := os.Open(filepath.Join("..", "..", "..", "frontend", "public", sharePreviewImage))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = file.Close() }()
	config, err := png.DecodeConfig(file)
	if err != nil || config.Width != 1200 || config.Height != 630 {
		t.Fatalf("preview image %dx%d: %v", config.Width, config.Height, err)
	}
}
