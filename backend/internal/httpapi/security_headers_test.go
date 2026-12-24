package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSecurityHeadersOnEveryResponse(t *testing.T) {
	t.Parallel()
	handler := NewRouter(Config{StaticDir: t.TempDir()})
	for _, path := range []string{"/api/health", "/cases/1", "/api/missing"} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		header := recorder.Header()
		if !strings.Contains(header.Get("Content-Security-Policy"), "frame-ancestors 'none'") {
			t.Errorf("%s: CSP = %q", path, header.Get("Content-Security-Policy"))
		}
		if header.Get("X-Content-Type-Options") != "nosniff" || header.Get("X-Frame-Options") != "DENY" {
			t.Errorf("%s: missing nosniff or frame options: %v", path, header)
		}
		if header.Get("Strict-Transport-Security") != "" {
			t.Errorf("%s: HSTS set on plain HTTP", path)
		}
	}
}

func TestHSTSBehindHTTPSProxy(t *testing.T) {
	t.Parallel()
	handler := NewRouter(Config{})
	request := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	request.Header.Set("X-Forwarded-Proto", "https")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Header().Get("Strict-Transport-Security") == "" {
		t.Error("HSTS missing behind HTTPS proxy")
	}
}

func TestOnlyDesignerPagesMayUseTheCamera(t *testing.T) {
	t.Parallel()
	handler := NewRouter(Config{StaticDir: t.TempDir()})
	for path, want := range map[string]string{
		"/":                    "camera=(self)",
		"/cases/1/spots/shoot": "camera=(self)",
		"/s/some-token":        "camera=()",
		"/api/health":          "camera=()",
	} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if policy := recorder.Header().Get("Permissions-Policy"); !strings.HasPrefix(policy, want+",") {
			t.Errorf("%s: Permissions-Policy = %q, want %s", path, policy, want)
		}
	}
}
