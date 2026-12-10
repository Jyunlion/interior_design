package httpapi

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestSPAHandlerServesFilesAndFallsBackToIndex(t *testing.T) {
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
	}
	for _, tc := range cases {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, tc.path, nil))
		if recorder.Code != tc.status || recorder.Body.String() != tc.body {
			t.Fatalf("%s: status %d body %q", tc.path, recorder.Code, recorder.Body.String())
		}
	}
}
