package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestOfflineWorkerIsAlwaysRevalidatedByContent(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, "sw.js": "newer build"})
	handler := NewRouter(Config{StaticDir: dir})

	first := fetchStatic(t, handler, "/sw.js", "")
	if first.Code != http.StatusOK || first.Body.String() != "newer build" {
		t.Fatalf("status %d body %q", first.Code, first.Body.String())
	}
	header := first.Header()
	if got := header.Get("Content-Type"); got != "text/javascript; charset=utf-8" {
		t.Errorf("content type %q", got)
	}
	if header.Get("Cache-Control") != "no-cache" || header.Get("Last-Modified") != "" || header.Get("ETag") == "" {
		t.Errorf("an older build after a rollback must not answer 304: %v", header)
	}

	if got := header.Get("X-Offline-App"); got != "" {
		t.Errorf("pages would remove a worker that is on: %q", got)
	}

	worker := filepath.Join(dir, "sw.js")
	if err := os.WriteFile(worker, []byte("older build"), 0o600); err != nil {
		t.Fatal(err)
	}
	past := time.Now().Add(-48 * time.Hour)
	if err := os.Chtimes(worker, past, past); err != nil {
		t.Fatal(err)
	}
	for etag, want := range map[string]int{header.Get("ETag"): http.StatusOK, fetchStatic(t, handler, "/sw.js", "").Header().Get("ETag"): http.StatusNotModified} {
		request := httptest.NewRequest(http.MethodGet, "/sw.js", nil)
		request.Header.Set("If-None-Match", etag)
		request.Header.Set("If-Modified-Since", time.Now().UTC().Format(http.TimeFormat))
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		if recorder.Code != want {
			t.Errorf("etag %s: status %d, want %d", etag, recorder.Code, want)
		}
	}
}

func TestOfflineWorkerIsMissingRatherThanHTMLWithoutABuild(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex})
	missing := fetchStatic(t, NewRouter(Config{StaticDir: dir}), "/sw.js", "")
	if missing.Code != http.StatusNotFound {
		t.Fatalf("status %d body %q", missing.Code, missing.Body.String())
	}
}

func TestOfflineWorkerSwitchedOffRemovesItself(t *testing.T) {
	t.Parallel()
	for name, files := range map[string]map[string]string{
		"build with a worker":    {"index.html": shareFixtureIndex, "sw.js": "worker"},
		"build without a worker": {"index.html": shareFixtureIndex},
	} {
		dir := writeStaticFixture(t, files)
		handler := NewRouter(Config{StaticDir: dir, OfflineOff: true})
		body := fetchStatic(t, handler, "/sw.js", "").Body.String()
		if !strings.Contains(body, "registration.unregister()") || !strings.Contains(body, "caches.delete") || strings.Contains(body, "'fetch'") {
			t.Errorf("%s: %q", name, body)
		}
		asked := httptest.NewRecorder()
		handler.ServeHTTP(asked, httptest.NewRequest(http.MethodHead, "/sw.js?removal=1", nil))
		if asked.Code != http.StatusOK || asked.Header().Get("X-Offline-App") != "off" {
			t.Errorf("%s: an open page cannot tell it is switched off: %d %v", name, asked.Code, asked.Header())
		}
	}
}

func TestOnlyDesignerPagesOfferTheHomeScreenApp(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{"index.html": shareFixtureIndex, ".vite/manifest.json": shareFixtureManifest})
	handler := NewRouter(Config{StaticDir: dir})
	for path, want := range map[string]bool{"/": true, "/cases/3": true, "/s/token123": false} {
		if got := strings.Contains(fetchStatic(t, handler, path, "").Body.String(), `rel="manifest"`); got != want {
			t.Errorf("%s links the manifest: %v, want %v", path, got, want)
		}
	}
}

func TestHomeScreenFilesExist(t *testing.T) {
	t.Parallel()
	public := os.DirFS("../../../frontend/public")
	raw, err := os.ReadFile("../../../frontend/public/app.webmanifest")
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Icons []struct {
			Src string `json:"src"`
		} `json:"icons"`
	}
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatal(err)
	}
	files := []string{"app-icon-180.png"}
	for _, icon := range manifest.Icons {
		files = append(files, strings.TrimPrefix(icon.Src, "/"))
	}
	for _, file := range files {
		opened, err := public.Open(file)
		if err != nil {
			t.Errorf("%s: %v", file, err)
			continue
		}
		_ = opened.Close()
	}
}
