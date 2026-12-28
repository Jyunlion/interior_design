package httpapi

import (
	"io"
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

func TestACalendarOpenedInABrowserSaysToWaitWhileCalendarAppsGetTheStatus(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	feed := calendarPath(tc.calendarFeedToken(http.MethodPost))
	crew := "/api/share/" + tc.crewLink(tc.newCase("王宅"), "水電")
	visitor := tc.anonymous()
	read := func(path, ip string, headers map[string]string) (int, http.Header, string) {
		request, err := http.NewRequest(http.MethodGet, tc.server.URL+path, nil)
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("X-Forwarded-For", ip)
		for name, value := range headers {
			request.Header.Set(name, value)
		}
		response, err := visitor.client.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = response.Body.Close() }()
		body, _ := io.ReadAll(response.Body)
		return response.StatusCode, response.Header, string(body)
	}
	for ip, path := range map[string]string{"198.51.100.1": feed, "198.51.100.2": crew + "/calendar.ics", "198.51.100.3": crew + "/schedule.ics", "198.51.100.4": crew + "/appointments/1/calendar.ics"} {
		for range calendarReadsPerIP.burst {
			read(path, ip, nil)
		}
		for name, refused := range map[string]struct {
			headers map[string]string
			html    bool
		}{
			"a browser tab":  {map[string]string{"Accept": "text/html,*/*;q=0.8", "Sec-Fetch-Dest": "document"}, true},
			"an old Safari":  {map[string]string{"Accept": "text/html,application/xhtml+xml,*/*;q=0.8"}, true},
			"a calendar app": {map[string]string{"Accept": "text/calendar, */*"}, false},
			"a bare client":  {nil, false},
		} {
			status, header, body := read(path, ip, refused.headers)
			if status != http.StatusTooManyRequests || header.Get("Retry-After") == "" || header.Get("Cache-Control") != "no-store" {
				t.Errorf("%s, %s: %d %v", path, name, status, header)
			}
			if html := strings.HasPrefix(header.Get("Content-Type"), "text/html"); html != refused.html || html != strings.Contains(body, "再試一次") {
				t.Errorf("%s, %s: %s", path, name, body)
			}
		}
	}
}
