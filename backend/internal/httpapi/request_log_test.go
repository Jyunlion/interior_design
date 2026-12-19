package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

var sampleToken = strings.Repeat("aB3_dE6-gH9i", 4)

func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()
	var out bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&out, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return &out
}

func logLines(t *testing.T, out *bytes.Buffer) []map[string]any {
	t.Helper()
	lines := []map[string]any{}
	for _, raw := range strings.Split(strings.TrimSpace(out.String()), "\n") {
		if raw == "" {
			continue
		}
		var line map[string]any
		if err := json.Unmarshal([]byte(raw), &line); err != nil {
			t.Fatalf("log line is not JSON: %q", raw)
		}
		lines = append(lines, line)
	}
	return lines
}

func TestRedactPath(t *testing.T) {
	t.Parallel()
	cases := map[string]string{
		"/s/" + sampleToken:                       "/s/***",
		"/api/share/" + sampleToken + "/photos/3": "/api/share/***/photos/3",
		"/api/share/short/confirm":                "/api/share/***/confirm",
		"/api/share-links/" + sampleToken:         "/api/share-links/***",
		"/api/calendar/abc.ics":                   "/api/calendar/***.ics",
		"/api/feeds/" + sampleToken + ".ics":      "/api/feeds/***.ics",
		"/api/cases/12/quotes":                    "/api/cases/12/quotes",
		"/cases/12/edit":                          "/cases/12/edit",
		"/assets/index-BX8q2.js":                  "/assets/index-BX8q2.js",
	}
	for path, want := range cases {
		if got := redactPath(path); got != want {
			t.Errorf("redactPath(%q) = %q, want %q", path, got, want)
		}
	}
}

func serveLogged(handler http.HandlerFunc, now func() time.Time, path string) *httptest.ResponseRecorder {
	recorder := httptest.NewRecorder()
	withRequestLog(handler, now).ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, path, nil))
	return recorder
}

func TestRequestLogSkipsFastSuccessfulRequests(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	out := captureLogs(t)
	serveLogged(func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, http.StatusOK, nil) }, time.Now, "/api/cases")
	serveLogged(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusBadRequest, "invalid", "x")
	}, time.Now, "/api/cases")
	if out.Len() != 0 {
		t.Fatalf("unexpected log: %s", out)
	}
}

func TestRequestLogRecordsServerErrorsWithoutSecrets(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	out := captureLogs(t)
	serveLogged(func(w http.ResponseWriter, _ *http.Request) {
		writeStoreError(w, errors.New("database is down"))
	}, time.Now, "/api/share/"+sampleToken+"/confirm?name=王先生")
	lines := logLines(t, out)
	if len(lines) != 1 {
		t.Fatalf("want one log line, got %v", lines)
	}
	line := lines[0]
	request, _ := line["httpRequest"].(map[string]any)
	if line["level"] != "ERROR" || line["error"] != "database is down" {
		t.Fatalf("line = %v", line)
	}
	if request["requestMethod"] != "POST" || request["requestUrl"] != "/api/share/***/confirm" || request["status"] != float64(500) {
		t.Fatalf("httpRequest = %v", request)
	}
	if strings.Contains(out.String(), sampleToken) || strings.Contains(out.String(), "王先生") {
		t.Fatalf("secret leaked: %s", out)
	}
}

func TestRequestLogWarnsOnSlowRequests(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	out := captureLogs(t)
	clock := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	now := func() time.Time { return clock }
	serveLogged(func(w http.ResponseWriter, _ *http.Request) {
		clock = clock.Add(2500 * time.Millisecond)
		w.WriteHeader(http.StatusNoContent)
	}, now, "/api/cases/1/photos")
	lines := logLines(t, out)
	if len(lines) != 1 || lines[0]["level"] != "WARN" {
		t.Fatalf("lines = %v", lines)
	}
	request, _ := lines[0]["httpRequest"].(map[string]any)
	if request["latency"] != "2.500s" || request["status"] != float64(204) {
		t.Fatalf("httpRequest = %v", request)
	}
}

func TestPanicRecoveryReturnsJSONAndLogsStack(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	out := captureLogs(t)
	recorder := serveLogged(func(http.ResponseWriter, *http.Request) {
		panic("nil map")
	}, time.Now, "/api/cases/1")
	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d", recorder.Code)
	}
	var body errorResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil || body.Error != "internal" || body.Message == "" {
		t.Fatalf("body = %s", recorder.Body)
	}
	lines := logLines(t, out)
	if len(lines) != 2 {
		t.Fatalf("lines = %v", lines)
	}
	stack, _ := lines[0]["stack"].(string)
	if lines[0]["error"] != "panic: nil map" || !strings.Contains(stack, "request_log_test.go") {
		t.Fatalf("panic line = %v", lines[0])
	}
	if lines[1]["error"] != "panic: nil map" {
		t.Fatalf("request line = %v", lines[1])
	}
}

func TestPanicAfterHeadersKeepsStatus(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	captureLogs(t)
	recorder := serveLogged(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusAccepted)
		panic("late")
	}, time.Now, "/api/cases/1")
	if recorder.Code != http.StatusAccepted || recorder.Body.Len() != 0 {
		t.Fatalf("status = %d body = %q", recorder.Code, recorder.Body)
	}
}

func TestRouterDoesNotLogHealthyRequests(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	out := captureLogs(t)
	handler := NewRouter(Config{})
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if recorder.Code != http.StatusOK || out.Len() != 0 {
		t.Fatalf("health: %d %s", recorder.Code, out)
	}
}

func TestRequestLogWarnsOnManyQueries(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	dataStore := storetest.Open(t)
	out := captureLogs(t)
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/share/{token}/studio", func(w http.ResponseWriter, r *http.Request) {
		for range manyQueriesRequest + 1 {
			if _, err := dataStore.GetStudio(r.Context()); err != nil {
				t.Errorf("get studio: %v", err)
			}
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /api/few", func(w http.ResponseWriter, r *http.Request) {
		if _, err := dataStore.GetStudio(r.Context()); err != nil {
			t.Errorf("get studio: %v", err)
		}
		w.WriteHeader(http.StatusNoContent)
	})
	withRequestLog(mux, time.Now).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/api/few", nil))
	if out.Len() != 0 {
		t.Fatalf("few queries logged: %s", out)
	}
	withRequestLog(mux, time.Now).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/api/share/"+sampleToken+"/studio", nil))
	lines := logLines(t, out)
	if len(lines) != 1 || lines[0]["level"] != "WARN" || lines[0]["msg"] != "many queries" {
		t.Fatalf("lines = %v", lines)
	}
	request, _ := lines[0]["httpRequest"].(map[string]any)
	if lines[0]["queries"] != float64(manyQueriesRequest+1) || lines[0]["pattern"] != "POST /api/share/{token}/studio" ||
		request["requestUrl"] != "/api/share/***/studio" || request["status"] != float64(204) {
		t.Fatalf("line = %v", lines[0])
	}
	if strings.Contains(out.String(), sampleToken) {
		t.Fatalf("token leaked: %s", out)
	}
}
