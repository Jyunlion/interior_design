package httpapi

import (
	"bytes"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) readFrom(ip, path string) *httptest.ResponseRecorder {
	tc.t.Helper()
	request := httptest.NewRequest(http.MethodGet, path, nil)
	request.Header.Set("X-Forwarded-For", ip)
	recorder := httptest.NewRecorder()
	tc.server.Config.Handler.ServeHTTP(recorder, request)
	return recorder
}

func TestAWholeOfficeOpeningAndReloadingLinksIsNeverRefused(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	const people, reloads, readsPerOpen, photosPerPage = 30, 6, 3, 500
	a := &api{store: tc.store, shareWrites: newWriteLimiter(tc.store.Now)}
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	for range people * reloads * readsPerOpen {
		if allowed, _ := a.sharePageAllowed(request); !allowed {
			t.Fatal("an office reloading its links was refused")
		}
	}
	for range 6 * photosPerPage {
		if allowed, _ := a.shareFileAllowed(request); !allowed {
			t.Fatal("a family opening a page full of photos was refused")
		}
	}
}

func TestReadingLinksTooFastIsRefusedKindlyAndRecovers(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<html><head><title>x</title></head><body></body></html>"), 0o600); err != nil {
		t.Fatal(err)
	}
	probe := newShareProbe(t)
	_, token := probe.progressLink("林宅")
	tc := probe.tc
	tc.server.Config.Handler = NewRouter(Config{Store: tc.store, Password: testPassword, StaticDir: dir})
	const robot = "203.0.113.50"
	link := "/api/share/" + token
	for i := range sharePagesPerIP.burst {
		if response := tc.readFrom(robot, link); response.Code != http.StatusOK {
			t.Fatalf("read %d answered %d", i+1, response.Code)
		}
	}
	for _, path := range []string{link, link + "/todos", "/api/share/guessed"} {
		before := probe.counter.count.Load()
		response := tc.readFrom(robot, path)
		body := response.Body.String()
		if response.Code != http.StatusTooManyRequests || response.Header().Get("Retry-After") == "" || !strings.Contains(body, "短時間內開啟太多次，請等一分鐘再試") {
			t.Errorf("%s: %d, Retry-After %q, %s", path, response.Code, response.Header().Get("Retry-After"), body)
		}
		if queries := probe.counter.count.Load() - before; queries != 0 {
			t.Errorf("a refused read of %s ran %d queries", path, queries)
		}
	}
	before := probe.counter.count.Load()
	page := tc.readFrom(robot, "/s/"+token)
	html := page.Body.String()
	if page.Code != http.StatusOK || !strings.Contains(html, unknownShareMeta.title) || probe.counter.count.Load() != before {
		t.Errorf("the page that shows the message answered %d: %s", page.Code, html)
	}
	if html := tc.readFrom("203.0.113.51", "/s/"+token).Body.String(); !strings.Contains(html, "案件進度") {
		t.Errorf("someone else's preview: %s", html)
	}
	if response := tc.readFrom("203.0.113.51", link); response.Code != http.StatusOK {
		t.Errorf("someone else on the same link was answered %d", response.Code)
	}
	if response := tc.readFrom(robot, link+"/photos/1"); response.Code != http.StatusNotFound {
		t.Errorf("photos share the page limit: %d", response.Code)
	}
	*tc.clock = tc.clock.Add(time.Minute)
	for range 200 {
		if response := tc.readFrom(robot, link); response.Code != http.StatusOK {
			t.Fatalf("after waiting a minute: %d", response.Code)
		}
	}
}

func TestRefusedPublicWritesKeepTheCachedPages(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	tc := probe.tc
	caseID, token := probe.progressLink("林宅")
	crewLink := "/api/share/" + tc.crewLink(caseID, "水電")
	var peer shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", caseID), nil, http.StatusOK, &peer)
	client := tc.anonymous()
	probe.get(client, token)
	refused := []struct {
		name, path string
		body       any
		status     int
	}{
		{"unknown link", "/api/share/guessed/confirm", map[string]any{"name": "路人"}, http.StatusNotFound},
		{"unknown field", crewLink + "/confirm", map[string]any{"nome": "阿明"}, http.StatusBadRequest},
		{"missing name", crewLink + "/confirm", map[string]any{"name": ""}, http.StatusBadRequest},
		{"bad date", crewLink + "/reschedule", map[string]any{"name": "阿明", "startsOn": "x", "reason": "下雨"}, http.StatusBadRequest},
		{"unknown visit", crewLink + "/visits/999/confirm", map[string]any{"name": "阿明"}, http.StatusNotFound},
		{"wrong kind of link", "/api/share/" + token + "/confirm", map[string]any{"name": "王先生"}, http.StatusBadRequest},
		{"read-only link", "/api/share/" + peer.Token + "/confirm", map[string]any{"name": "同業"}, http.StatusForbidden},
	}
	for _, write := range refused {
		client.do(http.MethodPost, write.path, write.body, write.status, nil)
		if again := probe.get(client, token); again.queries != 0 {
			t.Errorf("%s: a refused write cleared the cached page, %d queries", write.name, again.queries)
		}
	}
	for range shareWritesPerIP.burst + 5 {
		request := httptest.NewRequest(http.MethodPost, "/api/share/guessed/confirm", strings.NewReader("{}"))
		request.Header.Set("X-Forwarded-For", "203.0.113.60")
		tc.server.Config.Handler.ServeHTTP(httptest.NewRecorder(), request)
	}
	if again := probe.get(client, token); again.queries != 0 {
		t.Errorf("a flood of refused writes cleared the cached page, %d queries", again.queries)
	}
	client.do(http.MethodPost, crewLink+"/confirm", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	if after := probe.get(client, token); after.queries == 0 {
		t.Error("a saved write must clear the cached page")
	}
}

func TestAPublicWriteThatSavedBeforeFailingClearsTheCache(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	for name, saves := range map[string]bool{"saved": true, "saved nothing": false} {
		version := &dataVersion{}
		handler := withDataVersion(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if saves {
				if _, err := tc.store.CreateCase(r.Context(), store.NewCaseInput{CaseInput: store.CaseInput{Name: "林宅"}}); err != nil {
					t.Error(err)
				}
			}
			http.Error(w, "failed", http.StatusInternalServerError)
		}), version)
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/api/share/abc/confirm", nil))
		if cleared := version.current() > 0; cleared != saves {
			t.Errorf("%s: cleared %v", name, cleared)
		}
	}
}

func photoForm(t *testing.T, size int) ([]byte, string) {
	t.Helper()
	var form bytes.Buffer
	writer := multipart.NewWriter(&form)
	part, err := writer.CreateFormFile("photo", "site.jpg")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write(make([]byte, size))
	_ = writer.Close()
	return form.Bytes(), writer.FormDataContentType()
}

type trickle struct {
	left  []byte
	chunk int
	every time.Duration
}

func (s *trickle) Read(into []byte) (int, error) {
	if len(s.left) == 0 {
		return 0, io.EOF
	}
	time.Sleep(s.every)
	count := copy(into, s.left[:min(s.chunk, len(s.left))])
	s.left = s.left[count:]
	return count, nil
}

func slowUploadServer(t *testing.T, pace bodyPace, saving time.Duration) (*httptest.Server, *api) {
	t.Helper()
	a := &api{uploadRoom: newUploadRoom()}
	a.uploadRoom.pace = pace
	server := httptest.NewServer(withRequestLog(withDataVersion(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a.receiveSharedPhoto(w, r, choosePhotoPrompt, func(_ string, file io.Reader) (int64, error) {
			count, _ := io.Copy(io.Discard, file)
			time.Sleep(saving)
			return count, r.Context().Err()
		})
	}), &dataVersion{}), time.Now))
	t.Cleanup(server.Close)
	return server, a
}

func sendSlowly(t *testing.T, url string, size, chunk int, every time.Duration) (int, string) {
	t.Helper()
	form, contentType := photoForm(t, size)
	request, err := http.NewRequest(http.MethodPost, url, &trickle{left: form, chunk: chunk, every: every})
	if err != nil {
		t.Fatal(err)
	}
	request.ContentLength = int64(len(form))
	request.Header.Set("Content-Type", contentType)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	return response.StatusCode, string(body)
}

func TestAnUploadThatStopsOrDragsOnGivesTheRoomBack(t *testing.T) {
	t.Parallel()
	paces := map[string]struct {
		pace  bodyPace
		every time.Duration
	}{
		"silent":   {bodyPace{anySize: time.Minute, silence: 100 * time.Millisecond, bytesPerSec: uploadBytesPerSec}, time.Second},
		"drags on": {bodyPace{anySize: 300 * time.Millisecond, silence: time.Minute, bytesPerSec: uploadBytesPerSec}, 20 * time.Millisecond},
	}
	for name, slow := range paces {
		server, a := slowUploadServer(t, slow.pace, 0)
		started := time.Now()
		status, body := sendSlowly(t, server.URL, 64<<10, 1<<10, slow.every)
		if status != http.StatusRequestTimeout || !strings.Contains(body, "網路太慢，照片沒有傳完") {
			t.Errorf("%s: %d %s", name, status, body)
		}
		if took := time.Since(started); took > 10*time.Second {
			t.Errorf("%s: held the room for %s", name, took)
		}
		if !a.uploadRoom.bytes.TryAcquire(uploadBytesAtOnce) {
			t.Errorf("%s: the room was not given back", name)
		}
	}
}

func TestASlowButSteadyUploadIsSaved(t *testing.T) {
	t.Parallel()
	const silence = 400 * time.Millisecond
	server, _ := slowUploadServer(t, bodyPace{anySize: time.Minute, silence: silence, bytesPerSec: uploadBytesPerSec}, 2*silence)
	for range 2 {
		if status, body := sendSlowly(t, server.URL, 32<<10, 1<<10, 20*time.Millisecond); status != http.StatusCreated || !strings.Contains(body, "32768") {
			t.Errorf("steady upload: %d %s", status, body)
		}
	}
}

func TestUploadPaceSuitsWeakSignalAndFreesTheRoomSoon(t *testing.T) {
	t.Parallel()
	pace := newUploadRoom().pace
	const compressedPhoto, weakSignal = 1 << 20, 9 << 10
	if needs := compressedPhoto / weakSignal * time.Second; needs > pace.longest(compressedPhoto) {
		t.Errorf("a compressed photo at 9 KB/s needs %s but gets %s", needs, pace.longest(compressedPhoto))
	}
	if longest := pace.longest(maxUploadBody); longest > 5*time.Minute {
		t.Errorf("the largest photo may hold the room for %s", longest)
	}
}

func TestCrewCannotAskForADateYearsAway(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	crew := tc.anonymous()
	today := tc.clock.In(taipei)
	day := func(offset int) string { return today.AddDate(0, 0, offset).Format(time.DateOnly) }
	link := func(startsOn string) string {
		var assignment store.CrewAssignment
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{"trade": "水電", "startsOn": startsOn, "endsOn": startsOn}, http.StatusCreated, &assignment)
		var shared shareLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &shared)
		return "/api/share/" + shared.Token + "/reschedule"
	}
	soon, later := link(day(3)), link(day(500))
	ask := func(path, startsOn, endsOn string, want int) string {
		var failure errorResponse
		crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "startsOn": startsOn, "endsOn": endsOn, "reason": "前一場延誤"}, want, &failure)
		return failure.Message
	}
	for _, far := range [][2]string{{"9999-12-31", ""}, {"9999-12-30", "9999-12-31"}, {day(5), "9999-12-31"}, {day(369), day(369)}} {
		if message := ask(soon, far[0], far[1], http.StatusBadRequest); message != "日期最晚只能選到一年內，請再確認年份" {
			t.Errorf("%v: %q", far, message)
		}
	}
	ask(soon, day(360), day(368), http.StatusOK)
	ask(later, day(520), day(520), http.StatusOK)
}
