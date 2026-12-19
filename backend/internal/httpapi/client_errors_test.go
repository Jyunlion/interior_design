package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func postClientError(handler http.Handler, ip, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/api/client-errors", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("User-Agent", "Mozilla/5.0 (iPhone)")
	request.Header.Set("X-Forwarded-For", ip)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func TestClientErrorIsLoggedWithRedactedURL(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	out := captureLogs(t)
	handler := NewRouter(Config{})
	stack := strings.Repeat("s", 6000)
	body := `{"kind":"render","message":"TypeError: x","stack":"` + stack + `","url":"https://app.example/s/` + sampleToken + `?a=b"}`
	recorder := postClientError(handler, "1.1.1.1", body)
	if recorder.Code != http.StatusNoContent {
		t.Fatalf("status = %d %s", recorder.Code, recorder.Body)
	}
	lines := logLines(t, out)
	if len(lines) != 1 {
		t.Fatalf("lines = %v", lines)
	}
	line := lines[0]
	if line["msg"] != "client error" || line["level"] != "ERROR" || line["kind"] != "render" || line["errorMessage"] != "TypeError: x" {
		t.Fatalf("line = %v", line)
	}
	if line["url"] != "/s/***" || line["userAgent"] != "Mozilla/5.0 (iPhone)" {
		t.Fatalf("line = %v", line)
	}
	if logged, _ := line["stack"].(string); len(logged) != maxClientErrorStack {
		t.Fatalf("stack length = %d", len(logged))
	}
	if strings.Contains(out.String(), sampleToken) {
		t.Fatal("token leaked")
	}
}

func TestClientErrorRejectsBadInput(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	out := captureLogs(t)
	handler := NewRouter(Config{})
	bodies := []string{
		`{"kind":"error","message":"x","stack":"","url":"/","extra":1}`,
		`{"kind":"other","message":"x","stack":"","url":"/"}`,
		`{"kind":"error","message":"  ","stack":"","url":"/"}`,
		`{"kind":"error","message":"x","stack":"` + strings.Repeat("a", maxClientErrorBytes) + `","url":"/"}`,
	}
	for i, body := range bodies {
		if recorder := postClientError(handler, "2.2.2."+string(rune('0'+i)), body); recorder.Code != http.StatusBadRequest {
			t.Errorf("body %d: status = %d", i, recorder.Code)
		}
	}
	if out.Len() != 0 {
		t.Fatalf("rejected input was logged: %s", out)
	}
}

func TestClientErrorIsRateLimitedPerIP(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	captureLogs(t)
	handler := NewRouter(Config{})
	body := `{"kind":"error","message":"x","stack":"","url":"/"}`
	for i := range clientErrorsPerIP.burst {
		if recorder := postClientError(handler, "3.3.3.3", body); recorder.Code != http.StatusNoContent {
			t.Fatalf("request %d: status = %d", i+1, recorder.Code)
		}
	}
	recorder := postClientError(handler, "3.3.3.3", body)
	if recorder.Code != http.StatusTooManyRequests || recorder.Header().Get("Retry-After") == "" {
		t.Fatalf("over limit: status = %d", recorder.Code)
	}
	if recorder := postClientError(handler, "4.4.4.4", body); recorder.Code != http.StatusNoContent {
		t.Fatalf("other IP: status = %d", recorder.Code)
	}
}

func TestTruncateKeepsWholeRunes(t *testing.T) {
	t.Parallel()
	if got := truncate("錯誤訊息", 4); got != "錯" {
		t.Fatalf("truncate = %q", got)
	}
	if got := truncate("ok", 10); got != "ok" {
		t.Fatalf("truncate = %q", got)
	}
}
