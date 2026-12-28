package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestAPhotoOpenedOnItsOwnSaysToWaitInsteadOfShowingJSON(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	a := &api{store: tc.store, shareWrites: newWriteLimiter(tc.store.Now)}
	served := func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }
	file, page := a.limitShareFile(served), a.limitSharePage(served)
	read := func(handler http.HandlerFunc, path string, headers map[string]string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodGet, path, nil)
		for name, value := range headers {
			request.Header.Set(name, value)
		}
		recorder := httptest.NewRecorder()
		handler(recorder, request)
		return recorder
	}
	const browser = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
	photo, answer := "/api/share/abc/photos/1", "/api/share/abc"
	for range shareFilesPerIP.burst {
		read(file, photo, nil)
	}
	for range sharePagesPerIP.burst {
		read(page, answer, nil)
	}
	for _, refused := range []struct {
		name    string
		handler http.HandlerFunc
		path    string
		headers map[string]string
		html    bool
	}{
		{"a photo in its own tab", file, photo, map[string]string{"Accept": browser, "Sec-Fetch-Dest": "document"}, true},
		{"a photo in an old Safari", file, photo, map[string]string{"Accept": browser}, true},
		{"a photo inside a page", file, photo, map[string]string{"Accept": "image/avif,image/webp,*/*;q=0.8", "Sec-Fetch-Dest": "image"}, false},
		{"a photo inside a page in an old browser", file, photo, map[string]string{"Accept": "image/webp,*/*"}, false},
		{"the data opened as a page", page, answer, map[string]string{"Accept": browser, "Sec-Fetch-Dest": "document"}, true},
		{"the data read by the share page", page, answer, map[string]string{"Accept": "*/*", "Sec-Fetch-Dest": "empty"}, false},
	} {
		response := read(refused.handler, refused.path, refused.headers)
		header, body := response.Header(), response.Body.String()
		if response.Code != http.StatusTooManyRequests || header.Get("Retry-After") == "" || header.Get("Cache-Control") != "no-store" || !strings.Contains(body, "請等一分鐘再試") {
			t.Errorf("%s: %d %v %s", refused.name, response.Code, header, body)
		}
		if html := strings.HasPrefix(header.Get("Content-Type"), "text/html"); html != refused.html || html != strings.Contains(body, `<a href="">再試一次</a>`) || html == strings.Contains(body, "too_many_requests") {
			t.Errorf("%s: %s %s", refused.name, header.Get("Content-Type"), body)
		}
	}
	*tc.clock = tc.clock.Add(time.Minute)
	if response := read(file, photo, map[string]string{"Accept": browser}); response.Code != http.StatusNoContent {
		t.Errorf("after waiting a minute: %d", response.Code)
	}
}
