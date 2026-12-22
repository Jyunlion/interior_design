package httpapi

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func compressedRequest(t *testing.T, acceptEncoding string, handler http.HandlerFunc) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/api/cases", nil)
	request.Header.Set("Accept-Encoding", acceptEncoding)
	recorder := httptest.NewRecorder()
	withRequestLog(withCompressedAPI(handler), time.Now).ServeHTTP(recorder, request)
	return recorder
}

func TestLargeJSONResponsesAreCompressed(t *testing.T) {
	t.Parallel()
	want := strings.Repeat("住宅翻修", 5000)
	answer := func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, http.StatusOK, want) }
	compressed := compressedRequest(t, "gzip, br", answer)
	if compressed.Header().Get("Content-Encoding") != "gzip" || compressed.Header().Get("Vary") != "Accept-Encoding" {
		t.Fatalf("headers = %v", compressed.Header())
	}
	if compressed.Body.Len() > len(want)/20 {
		t.Fatalf("sent %d bytes for %d", compressed.Body.Len(), len(want))
	}
	reader, err := gzip.NewReader(compressed.Body)
	if err != nil {
		t.Fatal(err)
	}
	var got string
	if err := json.NewDecoder(reader).Decode(&got); err != nil || got != want {
		t.Fatalf("decoded %d bytes, error %v", len(got), err)
	}
	plain := compressedRequest(t, "", answer)
	if plain.Header().Get("Content-Encoding") != "" || !bytes.Contains(plain.Body.Bytes(), []byte(want)) {
		t.Fatalf("client without gzip got %v", plain.Header())
	}
}

func TestSmallErrorAndBinaryResponsesStayPlain(t *testing.T) {
	t.Parallel()
	large := strings.Repeat("x", 4096)
	for name, handler := range map[string]http.HandlerFunc{
		"small": func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, http.StatusOK, "ok") },
		"image": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "image/png")
			_, _ = io.WriteString(w, large)
		},
		"error": func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, http.StatusConflict, large) },
		"empty": func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) },
	} {
		recorder := compressedRequest(t, "gzip", handler)
		wantStatus := map[string]int{"small": 200, "image": 200, "error": 409, "empty": 204}[name]
		if recorder.Code != wantStatus || recorder.Header().Get("Content-Encoding") != "" {
			t.Errorf("%s: status %d, headers %v", name, recorder.Code, recorder.Header())
		}
	}
}

func TestCompressionKeepsErrorReporting(t *testing.T) {
	t.Parallel()
	recorder := compressedRequest(t, "gzip", func(w http.ResponseWriter, _ *http.Request) { writeStoreError(w, errors.New("boom")) })
	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d", recorder.Code)
	}
	recorder = compressedRequest(t, "gzip", func(http.ResponseWriter, *http.Request) { panic("boom") })
	if recorder.Code != http.StatusInternalServerError || recorder.Header().Get("Content-Encoding") != "" {
		t.Fatalf("panic answered %d %v", recorder.Code, recorder.Header())
	}
}
