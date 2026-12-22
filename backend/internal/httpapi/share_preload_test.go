package httpapi

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const shareFixtureIndex = `<!doctype html><html><head><script type="module" crossorigin src="/assets/index-a1.js"></script></head><body></body></html>`

const shareFixtureManifest = `{
  "index.html": {"file": "assets/index-a1.js", "isEntry": true, "css": ["assets/index-c1.css"]},
  "src/pages/SharePage.tsx": {"file": "assets/SharePage-b2.js", "isDynamicEntry": true, "imports": ["index.html", "_ItemsTable-d3.js", "_peer-e4.js"], "css": ["assets/SharePage-f5.css"]},
  "_ItemsTable-d3.js": {"file": "assets/ItemsTable-d3.js", "imports": ["index.html", "_peer-e4.js"]},
  "_peer-e4.js": {"file": "assets/peer-e4.js"},
  "src/pages/CatalogPage.tsx": {"file": "assets/CatalogPage-g6.js", "isDynamicEntry": true}
}`

func fetchStatic(t *testing.T, handler http.Handler, path, acceptEncoding string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, path, nil)
	request.Header.Set("Accept-Encoding", acceptEncoding)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func TestSPAHandlerPreloadsSharePageChunksOnShareLinks(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{
		"index.html":          shareFixtureIndex,
		".vite/manifest.json": shareFixtureManifest,
	})
	handler := NewRouter(Config{StaticDir: dir})

	share := fetchStatic(t, handler, "/s/token123", "")
	body := share.Body.String()
	want := `<link rel="modulepreload" crossorigin href="/assets/SharePage-b2.js">
<link rel="stylesheet" crossorigin href="/assets/SharePage-f5.css">
<link rel="modulepreload" crossorigin href="/assets/ItemsTable-d3.js">
<link rel="modulepreload" crossorigin href="/assets/peer-e4.js">
</head>`
	if share.Code != http.StatusOK || !strings.Contains(body, want) {
		t.Fatalf("status %d body %s", share.Code, body)
	}
	if strings.Contains(body, "CatalogPage") || strings.Count(body, "index-a1.js") != 1 {
		t.Fatalf("share index preloads unrelated or entry chunks: %s", body)
	}
	if got := share.Header().Get("Cache-Control"); got != "no-cache" {
		t.Fatalf("cache-control %q", got)
	}

	gzipped := fetchStatic(t, handler, "/s/token123", "gzip")
	if gzipped.Header().Get("Content-Encoding") != "gzip" || gunzipString(t, gzipped.Body.Bytes()) != body {
		t.Fatalf("gzip share index differs, encoding %q", gzipped.Header().Get("Content-Encoding"))
	}
	if gzipped.Header().Get("Vary") != "Accept-Encoding" || gzipped.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("headers %v", gzipped.Header())
	}

	for _, path := range []string{"/", "/cases/1", "/s", "/share/x"} {
		if got := fetchStatic(t, handler, path, "").Body.String(); got != shareFixtureIndex {
			t.Fatalf("%s: designer index changed: %s", path, got)
		}
	}
}

func TestSPAHandlerShareIndexFollowsNewBuild(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{
		"index.html":          shareFixtureIndex,
		".vite/manifest.json": shareFixtureManifest,
	})
	handler := NewRouter(Config{StaticDir: dir})
	if body := fetchStatic(t, handler, "/s/a", "").Body.String(); !strings.Contains(body, "SharePage-b2.js") {
		t.Fatalf("first build body %s", body)
	}
	rebuilt := map[string]string{
		"index.html":          strings.ReplaceAll(shareFixtureIndex, "index-a1", "index-z9"),
		".vite/manifest.json": `{"src/pages/SharePage.tsx": {"file": "assets/SharePage-new.js"}}`,
	}
	later := time.Now().Add(time.Minute)
	for name, content := range rebuilt {
		full := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.WriteFile(full, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(full, later, later); err != nil {
			t.Fatal(err)
		}
	}
	body := fetchStatic(t, handler, "/s/a", "").Body.String()
	if !strings.Contains(body, "SharePage-new.js") || strings.Contains(body, "SharePage-b2.js") || !strings.Contains(body, "index-z9") {
		t.Fatalf("stale share index after rebuild: %s", body)
	}
}

func TestSPAHandlerServesPlainShareIndexWithoutManifest(t *testing.T) {
	t.Parallel()
	for name, manifest := range map[string]string{"missing": "", "broken": "{not json", "no share page": `{"index.html": {"file": "assets/index-a1.js", "isEntry": true}}`} {
		files := map[string]string{"index.html": shareFixtureIndex}
		if manifest != "" {
			files[".vite/manifest.json"] = manifest
		}
		handler := NewRouter(Config{StaticDir: writeStaticFixture(t, files)})
		share := fetchStatic(t, handler, "/s/token", "gzip")
		if share.Code != http.StatusOK || gunzipOrPlain(t, share) != string(withShareMeta([]byte(shareFixtureIndex), unknownShareMeta.tags("http://example.com/share-preview.png"))) {
			t.Fatalf("%s: status %d body %q", name, share.Code, gunzipOrPlain(t, share))
		}
	}
}

func gunzipOrPlain(t *testing.T, recorder *httptest.ResponseRecorder) string {
	t.Helper()
	if recorder.Header().Get("Content-Encoding") == "gzip" {
		return gunzipString(t, recorder.Body.Bytes())
	}
	return recorder.Body.String()
}

func TestSharePageSourceExistsInFrontend(t *testing.T) {
	t.Parallel()
	if _, err := os.Stat(filepath.Join("..", "..", "..", "frontend", filepath.FromSlash(sharePageSource))); err != nil {
		t.Fatalf("share page source moved, update sharePageSource: %v", err)
	}
}
