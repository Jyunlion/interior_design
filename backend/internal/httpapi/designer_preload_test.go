package httpapi

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

const firstReadsManifestLine = "{\n" + `  "_first-reads-r5.js": {"file": "assets/first-reads-r5.js", "name": "first-reads"},` + "\n"

func readFrontend(t *testing.T, parts ...string) string {
	t.Helper()
	source, err := os.ReadFile(filepath.Join(append([]string{"..", "..", "..", "frontend", "src"}, parts...)...))
	if err != nil {
		t.Fatalf("frontend source moved, update this test: %v", err)
	}
	return string(source)
}

func TestEveryDesignerRoutePreloadsItsPage(t *testing.T) {
	t.Parallel()
	source := readFrontend(t, "DesignerApp.tsx")
	files := map[string]string{}
	for _, match := range regexp.MustCompile(`const (\w+) = lazyPage\(\(\) => import\('\./(pages/\w+\.tsx)'\)\)`).FindAllStringSubmatch(source, -1) {
		files[match[1]] = "src/" + match[2]
	}
	routes := regexp.MustCompile(`<Route path="([^"]+)" element=\{<(\w+)`).FindAllStringSubmatch(source, -1)
	if len(files) < 60 || len(routes) < 70 {
		t.Fatalf("found %d lazy pages and %d routes in DesignerApp.tsx", len(files), len(routes))
	}
	parameter := regexp.MustCompile(`:\w+`)
	for _, route := range routes {
		pattern, page := route[1], files[route[2]]
		if page == "" {
			continue
		}
		paths := []string{strings.TrimSuffix(pattern, "?")}
		if optional := strings.LastIndex(pattern, "/"); strings.HasSuffix(pattern, "?") {
			paths = append(paths, pattern[:optional])
		}
		for _, path := range paths {
			path = strings.TrimSuffix(parameter.ReplaceAllString(path, "12"), "*")
			if _, got := designerPageTarget(httptest.NewRequest(http.MethodGet, path, nil)); got != page {
				t.Errorf("%s preloads %q, DesignerApp.tsx shows %s", path, got, page)
			}
		}
	}
}

func TestEveryLazyCaseTabIsPreloadedByItsLink(t *testing.T) {
	t.Parallel()
	preloaded := map[string]bool{}
	for _, source := range caseTabSources {
		preloaded[strings.TrimSuffix(filepath.Base(source), ".tsx")] = true
	}
	list := regexp.MustCompile(`lazyCaseTabs = \[([^\]]+)\]`).FindStringSubmatch(readFrontend(t, "components", "case", "lazyTabs.ts"))
	if list == nil {
		t.Fatal("lazyTabs.ts has no lazyCaseTabs list")
	}
	for tab := range strings.SplitSeq(list[1], ", ") {
		if tab != "SpotStrip" && !preloaded[tab] {
			t.Errorf("caseTabSources does not preload %s", tab)
		}
	}
	keys := readFrontend(t, "lib", "caseTabs.ts")
	for param := range caseTabSources {
		if !strings.Contains(keys, "key: '"+param+"'") {
			t.Errorf("caseTabs.ts has no tab %q", param)
		}
	}
}

func TestDesignerPagesAskForTheirDataBeforeTheAppIsLoaded(t *testing.T) {
	t.Parallel()
	manifest := strings.Replace(shareFixtureManifest, "{\n", firstReadsManifestLine, 1)
	handler := NewRouter(Config{StaticDir: writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": manifest})})
	const early = `<script type="module" async crossorigin src="/assets/first-reads-r5.js"></script>` + "\n" + `<script type="module" crossorigin src="/assets/index-a1.js">`
	for path, want := range map[string]int{"/": 1, "/cases/1?tab=schedule": 1, "/quotes/3": 1, "/s/token123": 0} {
		if got := strings.Count(fetchStatic(t, handler, path, "").Body.String(), early); got != want {
			t.Errorf("%s starts the first reads %d times, want %d", path, got, want)
		}
	}
}

func TestDesignerPagesPreloadTheirOwnCode(t *testing.T) {
	t.Parallel()
	handler := NewRouter(Config{StaticDir: writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": shareFixtureManifest})})
	for path, want := range map[string]int{"/catalog": 1, "/catalog/materials": 0, "/cases/1": 0} {
		if got := strings.Count(fetchStatic(t, handler, path, "").Body.String(), `href="/assets/CatalogPage-g6.js"`); got != want {
			t.Errorf("%s preloads the catalog page %d times, want %d", path, got, want)
		}
	}
}

func TestOnlyPagesOutsideHomeAndTheCasePreloadTheListOfOtherPages(t *testing.T) {
	t.Parallel()
	manifest := strings.Replace(shareFixtureManifest, "{\n", "{\n"+`  "src/DesignerApp.tsx": {"file": "assets/DesignerApp-o7.js", "name": "DesignerApp", "isDynamicEntry": true},`+"\n", 1)
	handler := NewRouter(Config{StaticDir: writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": manifest})})
	for path, want := range map[string]int{"/": 0, "/login": 0, "/cases/1": 0, "/cases/1?tab=payments": 0, "/s/token123": 0, "/quotes/3": 1, "/catalog": 1} {
		if got := strings.Count(fetchStatic(t, handler, path, "").Body.String(), `href="/assets/DesignerApp-o7.js"`); got != want {
			t.Errorf("%s preloads the list of other pages %d times, want %d", path, got, want)
		}
	}
}

func TestFirstScreensPreloadWhenTheBuildListsThemByTheirSource(t *testing.T) {
	t.Parallel()
	manifest := strings.NewReplacer(`"_home-h1.js"`, `"src/pages/CaseListPage.tsx"`, `"_case-e1.js"`, `"src/pages/CaseDetailPage.tsx"`).Replace(shareFixtureManifest)
	handler := NewRouter(Config{StaticDir: writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": manifest})})
	for path, file := range map[string]string{"/": "home-h1.js", "/cases/1": "case-e1.js"} {
		if body := fetchStatic(t, handler, path, "").Body.String(); !strings.Contains(body, `href="/assets/`+file+`"`) {
			t.Errorf("%s does not preload %s: %s", path, file, body)
		}
	}
}

func TestStaticAssetsPreferTheBrotliCopyFromTheBuild(t *testing.T) {
	t.Parallel()
	handler := NewRouter(Config{StaticDir: writeStaticFixture(t, map[string]string{
		"index.html": shareFixtureIndex, "assets/core-k0.js": strings.Repeat("let a = 1;", 50), "assets/core-k0.js.br": "small", "assets/peer-e4.js": strings.Repeat("let b = 1;", 50),
	})})
	for _, tc := range []struct{ path, accept, encoding string }{
		{"/assets/core-k0.js", "gzip, deflate, br", "br"},
		{"/assets/core-k0.js", "gzip", "gzip"},
		{"/assets/core-k0.js", "gzip, br;q=0", "gzip"},
		{"/assets/core-k0.js", "", ""},
		{"/assets/peer-e4.js", "gzip, br", "gzip"},
	} {
		response := fetchStatic(t, handler, tc.path, tc.accept)
		header := response.Header()
		if response.Code != http.StatusOK || header.Get("Content-Encoding") != tc.encoding || header.Get("Vary") != "Accept-Encoding" ||
			!strings.HasPrefix(header.Get("Content-Type"), "text/javascript") || header.Get("Cache-Control") != hashedAssetCacheControl {
			t.Errorf("%s with %q: status %d headers %v, want encoding %q", tc.path, tc.accept, response.Code, header, tc.encoding)
		}
		if tc.encoding == "br" && response.Body.String() != "small" {
			t.Errorf("%s answers %q", tc.path, response.Body.String())
		}
	}
}
