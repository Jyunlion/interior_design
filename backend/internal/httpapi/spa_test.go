package httpapi

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSPAHandlerServesFilesAndFallsBackToIndex(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("index"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, "assets"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "assets", "app.js"), []byte("app"), 0o600); err != nil {
		t.Fatal(err)
	}
	handler := NewRouter(Config{StaticDir: dir})

	cases := []struct {
		path   string
		status int
		body   string
	}{
		{"/assets/app.js", http.StatusOK, "app"},
		{"/cases/1", http.StatusOK, "index"},
		{"/assets", http.StatusOK, "index"},
		{"/missing.png", http.StatusOK, "index"},
		{"/assets/SharePage-old.js", http.StatusNotFound, "404 page not found\n"},
		{"/assets/nested/missing.css", http.StatusNotFound, "404 page not found\n"},
	}
	for _, tc := range cases {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, tc.path, nil))
		if recorder.Code != tc.status || recorder.Body.String() != tc.body {
			t.Fatalf("%s: status %d body %q", tc.path, recorder.Code, recorder.Body.String())
		}
	}
}

func writeStaticFixture(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for name, body := range files {
		full := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func gunzipString(t *testing.T, body []byte) string {
	t.Helper()
	reader, err := gzip.NewReader(bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	raw, err := io.ReadAll(reader)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestSPAHandlerGzipsCompressibleFilesForGzipClients(t *testing.T) {
	t.Parallel()
	script := strings.Repeat("console.log('share page');\n", 200)
	dir := writeStaticFixture(t, map[string]string{
		"index.html":       "<!doctype html>" + strings.Repeat("<div></div>", 100),
		"assets/app-1.js":  script,
		"assets/photo.png": strings.Repeat("p", 2000),
	})
	handler := NewRouter(Config{StaticDir: dir})

	request := httptest.NewRequest(http.MethodGet, "/assets/app-1.js", nil)
	request.Header.Set("Accept-Encoding", "br, gzip;q=0.8")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK || recorder.Header().Get("Content-Encoding") != "gzip" {
		t.Fatalf("status %d encoding %q", recorder.Code, recorder.Header().Get("Content-Encoding"))
	}
	if recorder.Body.Len() >= len(script) || gunzipString(t, recorder.Body.Bytes()) != script {
		t.Fatalf("gzip body of %d bytes does not round-trip", recorder.Body.Len())
	}
	if got := recorder.Header().Get("Content-Type"); !strings.Contains(got, "javascript") {
		t.Fatalf("content type %q", got)
	}
	if recorder.Header().Get("Vary") != "Accept-Encoding" {
		t.Fatalf("vary %q", recorder.Header().Get("Vary"))
	}

	fallback := httptest.NewRequest(http.MethodGet, "/s/token", nil)
	fallback.Header.Set("Accept-Encoding", "gzip")
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, fallback)
	if recorder.Header().Get("Content-Encoding") != "gzip" || !strings.HasPrefix(gunzipString(t, recorder.Body.Bytes()), "<!doctype html>") {
		t.Fatalf("index fallback not gzipped: %q", recorder.Header().Get("Content-Encoding"))
	}

	for _, tc := range []struct{ path, acceptEncoding string }{
		{"/assets/app-1.js", ""},
		{"/assets/app-1.js", "gzip;q=0, br"},
		{"/assets/photo.png", "gzip"},
	} {
		plain := httptest.NewRequest(http.MethodGet, tc.path, nil)
		plain.Header.Set("Accept-Encoding", tc.acceptEncoding)
		recorder = httptest.NewRecorder()
		handler.ServeHTTP(recorder, plain)
		if recorder.Header().Get("Content-Encoding") != "" || recorder.Code != http.StatusOK {
			t.Fatalf("%s with %q: status %d encoding %q", tc.path, tc.acceptEncoding, recorder.Code, recorder.Header().Get("Content-Encoding"))
		}
	}
}

func TestSPAHandlerSetsCacheHeaders(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{
		"index.html":      "index",
		"assets/app-1.js": "app",
		"favicon.svg":     "<svg/>",
	})
	handler := NewRouter(Config{StaticDir: dir})
	cases := map[string]string{
		"/assets/app-1.js":   "public, max-age=31536000, immutable",
		"/":                  "no-cache",
		"/s/token":           "no-cache",
		"/assets/missing.js": "no-cache",
		"/favicon.svg":       "no-cache",
	}
	for path, want := range cases {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if got := recorder.Header().Get("Cache-Control"); got != want {
			t.Fatalf("%s: cache-control %q, want %q", path, got, want)
		}
	}
}

func TestSPAHandlerRecompressesChangedFiles(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{"index.html": strings.Repeat("old ", 100)})
	handler := NewRouter(Config{StaticDir: dir})
	fetch := func() string {
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.Header.Set("Accept-Encoding", "gzip")
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		return gunzipString(t, recorder.Body.Bytes())
	}
	if got := fetch(); !strings.HasPrefix(got, "old ") {
		t.Fatalf("first body %q", got)
	}
	updated := strings.Repeat("new build ", 100)
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(updated), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := fetch(); got != updated {
		t.Fatalf("stale gzip body served: %q", got[:20])
	}
}

func TestSPAHandlerRevalidatesWithLastModified(t *testing.T) {
	t.Parallel()
	dir := writeStaticFixture(t, map[string]string{"assets/app-1.js": strings.Repeat("app ", 100)})
	handler := NewRouter(Config{StaticDir: dir})
	first := httptest.NewRecorder()
	handler.ServeHTTP(first, httptest.NewRequest(http.MethodGet, "/assets/app-1.js", nil))
	lastModified := first.Header().Get("Last-Modified")
	if lastModified == "" {
		t.Fatal("missing Last-Modified")
	}
	request := httptest.NewRequest(http.MethodGet, "/assets/app-1.js", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	request.Header.Set("If-Modified-Since", lastModified)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusNotModified {
		t.Fatalf("status %d", recorder.Code)
	}
}
