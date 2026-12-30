package httpapi

import (
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const shareFixtureIndex = `<!doctype html><html><head><script type="module" crossorigin src="/assets/index-a1.js"></script><link rel="modulepreload" crossorigin href="/assets/core-k0.js"><link rel="stylesheet" crossorigin href="/assets/core-k0.css"></head><body></body></html>`

const shareFixtureManifest = `{
  "index.html": {"file": "assets/index-a1.js", "isEntry": true, "imports": ["_core-k0.js"]},
  "_core-k0.js": {"file": "assets/core-k0.js", "name": "core", "css": ["assets/core-k0.css"]},
  "_shared-s1.js": {"file": "assets/shared-s1.js", "name": "shared", "imports": ["_core-k0.js"]},
  "_designer-n1.js": {"file": "assets/designer-n1.js", "name": "designer", "imports": ["_core-k0.js", "_shared-s1.js"]},
  "_home-h1.js": {"file": "assets/home-h1.js", "name": "home", "imports": ["_core-k0.js", "_designer-n1.js", "_shared-s1.js"], "css": ["assets/home-h1.css"]},
  "_case-e1.js": {"file": "assets/case-e1.js", "name": "case", "imports": ["_designer-n1.js"]},
  "src/pages/other/case.tsx": {"file": "assets/case-trap.js", "name": "case", "isDynamicEntry": true},
  "src/pages/SharePage.tsx": {"file": "assets/SharePage-b2.js", "isDynamicEntry": true, "imports": ["_core-k0.js", "_ItemsTable-d3.js", "_peer-e4.js"], "css": ["assets/SharePage-f5.css"],
    "dynamicImports": ["_QuoteView-q7.js", "src/components/share/CrewView.tsx"]},
  "_QuoteView-q7.js": {"file": "assets/QuoteView-q7.js", "name": "QuoteView", "imports": ["index.html", "_ItemsTable-d3.js", "_SignaturePad-s8.js"]},
  "_SignaturePad-s8.js": {"file": "assets/SignaturePad-s8.js"},
  "src/components/share/CrewView.tsx": {"file": "assets/CrewView-w9.js", "name": "CrewView", "isDynamicEntry": true, "css": ["assets/CrewView-w9.css"]},
  "_ItemsTable-d3.js": {"file": "assets/ItemsTable-d3.js", "imports": ["index.html", "_peer-e4.js"]},
  "_peer-e4.js": {"file": "assets/peer-e4.js"},
  "src/components/case/PaymentsTab.tsx": {"file": "assets/PaymentsTab-p5.js", "isDynamicEntry": true, "imports": ["index.html", "_peer-e4.js"]},
  "src/pages/LoginPage.tsx": {"file": "assets/LoginPage-l9.js", "isDynamicEntry": true, "imports": ["index.html"]},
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

}

func TestDesignerPagesPreloadOnlyTheirFirstChunks(t *testing.T) {
	t.Parallel()
	handler := NewRouter(Config{StaticDir: writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": shareFixtureManifest})})
	const designer = `<link rel="modulepreload" crossorigin href="/assets/designer-n1.js">
<link rel="modulepreload" crossorigin href="/assets/shared-s1.js">
`
	home := `<link rel="modulepreload" crossorigin href="/assets/home-h1.js">
<link rel="stylesheet" crossorigin href="/assets/home-h1.css">
` + designer
	caseDetail := `<link rel="modulepreload" crossorigin href="/assets/case-e1.js">
` + designer
	for path, links := range map[string]string{
		"/": home, "/?archived=true": home,
		"/login":   strings.Replace(home, designer, designer+"<link rel=\"modulepreload\" crossorigin href=\"/assets/LoginPage-l9.js\">\n", 1),
		"/cases/1": caseDetail, "/cases/1/": caseDetail, "/cases/1?tab=quotes": caseDetail,
		"/cases/new": designer, "/cases/1/edit": designer, "/money?tab=payments": designer, "/quotes/3": designer, "/s": designer, "/share/x": designer,
	} {
		want := strings.Replace(shareFixtureIndex, "</head>", links+homeScreenLinks+"</head>", 1)
		if got := fetchStatic(t, handler, path, "").Body.String(); got != want {
			t.Errorf("%s:\ngot  %s\nwant %s", path, got, want)
		}
	}
}

func TestOnlyDesignerPagesPreloadTheDesignerRoutes(t *testing.T) {
	t.Parallel()
	manifest := strings.Replace(shareFixtureManifest, "{\n", `{
  "_routes-r1.js": {"file": "assets/routes-r1.js", "name": "routes", "imports": ["_core-k0.js"]},
`, 1)
	handler := NewRouter(Config{StaticDir: writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": manifest})})
	const link = `<link rel="modulepreload" crossorigin href="/assets/routes-r1.js">`
	for path, want := range map[string]int{"/": 1, "/login": 1, "/cases/1": 1, "/cases/1?tab=payments": 1, "/quotes/3": 1, "/s/token123": 0} {
		if got := strings.Count(fetchStatic(t, handler, path, "").Body.String(), link); got != want {
			t.Errorf("%s preloads the designer routes %d times, want %d", path, got, want)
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

func TestPreloadedSourcesExistInFrontend(t *testing.T) {
	t.Parallel()
	for _, source := range slices.Concat(slices.Collect(maps.Values(caseTabSources)), slices.Collect(maps.Values(designerPageSources)), []string{sharePageSource, loginPageSource}) {
		if _, err := os.Stat(filepath.Join("..", "..", "..", "frontend", filepath.FromSlash(source))); err != nil {
			t.Errorf("preloaded source moved, update its path: %v", err)
		}
	}
}

func TestDesignerChunkNamesMatchTheBuild(t *testing.T) {
	t.Parallel()
	source, err := os.ReadFile(filepath.Join("..", "..", "..", "frontend", "codeSplitting.ts"))
	if err != nil {
		t.Fatalf("chunk names moved, update routesChunk, homeChunk, caseChunk and designerChunk: %v", err)
	}
	if want := "const chunkNames = ['core', '" + routesChunk + "', 'shared', 'shared-later', '" + designerChunk + "', 'stage-marks', 'home-tools', 'case-tools', 'case-tabs', 'case-parts', '" + homeChunk + "', '" + caseChunk + "', '"; !strings.Contains(string(source), want) {
		t.Errorf("codeSplitting.ts has no %q", want)
	}
	if want := "? '" + firstReadsChunk + "' : null"; !strings.Contains(string(source), want) {
		t.Errorf("codeSplitting.ts has no %q", want)
	}
}

func TestCaseLinksToTheBillingTabPreloadItsChunk(t *testing.T) {
	t.Parallel()
	files := map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": shareFixtureManifest}
	page := fetchStatic(t, NewRouter(Config{StaticDir: writeStaticFixture(t, files)}), "/cases/7?tab=payments", "gzip")
	want := strings.Replace(shareFixtureIndex, "</head>", `<link rel="modulepreload" crossorigin href="/assets/case-e1.js">
<link rel="modulepreload" crossorigin href="/assets/designer-n1.js">
<link rel="modulepreload" crossorigin href="/assets/shared-s1.js">
<link rel="modulepreload" crossorigin href="/assets/PaymentsTab-p5.js">
<link rel="modulepreload" crossorigin href="/assets/peer-e4.js">
`+homeScreenLinks+`</head>`, 1)
	if page.Code != http.StatusOK || gunzipOrPlain(t, page) != want {
		t.Fatalf("status %d body %s", page.Code, gunzipOrPlain(t, page))
	}
	if page.Header().Get("X-Robots-Tag") != "" || page.Header().Get("Cache-Control") != "no-cache" || page.Header().Get("ETag") == "" {
		t.Fatalf("headers %v", page.Header())
	}

	delete(files, ".vite/manifest.json")
	plain := fetchStatic(t, NewRouter(Config{StaticDir: writeStaticFixture(t, files)}), "/cases/7?tab=payments", "")
	if plain.Code != http.StatusOK || plain.Body.String() != strings.Replace(shareFixtureIndex, "</head>", homeScreenLinks+"</head>", 1) {
		t.Fatalf("without a manifest: status %d body %s", plain.Code, plain.Body.String())
	}
}

func TestShareLinksPreloadOnlyTheViewOfTheirKind(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	seed := tc.seedLeakSweepCase()
	site := shareSite(t, tc.store)
	for kind, chunks := range map[store.ShareKind]struct{ want, reject []string }{
		store.ShareQuote:   {want: []string{"SharePage-b2.js", "QuoteView-q7.js", "SignaturePad-s8.js"}, reject: []string{"CrewView"}},
		store.ShareCrew:    {want: []string{"SharePage-b2.js", "CrewView-w9.js", "CrewView-w9.css"}, reject: []string{"QuoteView", "SignaturePad"}},
		store.ShareMeeting: {want: []string{"SharePage-b2.js"}, reject: []string{"QuoteView", "CrewView"}},
	} {
		body := fetchStatic(t, site, "/s/"+seed.links[kind], "").Body.String()
		for _, chunk := range chunks.want {
			if strings.Count(body, `href="/assets/`+chunk+`"`) != 1 {
				t.Errorf("%s link must preload %s once: %s", kind, chunk, body)
			}
		}
		for _, chunk := range chunks.reject {
			if strings.Contains(body, chunk) {
				t.Errorf("%s link preloads %s it never shows: %s", kind, chunk, body)
			}
		}
	}
}

func TestShareViewNamesMatchTheFrontend(t *testing.T) {
	t.Parallel()
	source, err := os.ReadFile(filepath.Join("..", "..", "..", "frontend", "src", "components", "share", "shareViews.ts"))
	if err != nil {
		t.Fatalf("share views moved, update shareViewNames: %v", err)
	}
	for _, kind := range declaredShareKinds(t) {
		view := shareViewNames[kind]
		if view == "" {
			t.Errorf("share kind %q has no view in shareViewNames", kind)
			continue
		}
		for _, line := range []string{
			"export const " + view + " = lazyPage(() => import('./" + view + ".tsx'))",
			"\n  " + string(kind) + ": " + view + ",",
		} {
			if !strings.Contains(string(source), line) {
				t.Errorf("shareViews.ts has no %q for share kind %q", line, kind)
			}
		}
	}
}
