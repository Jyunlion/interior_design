package httpapi

import (
	"bufio"
	"bytes"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) usePaces(paces bodyPaces) {
	tc.server.Config.Handler = NewRouter(Config{Store: tc.store, Password: testPassword, JobToken: "job", bodyPaces: &paces})
}

func shortPace(silence, anySize time.Duration) bodyPace {
	return bodyPace{anySize: anySize, silence: silence, bytesPerSec: 1 << 20}
}

func (tc *testClient) stall(head, sent string) (int, string, time.Duration) {
	tc.t.Helper()
	connection, err := net.Dial("tcp", strings.TrimPrefix(tc.server.URL, "http://"))
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = connection.Close() }()
	_ = connection.SetDeadline(time.Now().Add(20 * time.Second))
	started := time.Now()
	_, _ = fmt.Fprintf(connection, "%s HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n%s", head, sent)
	response, err := http.ReadResponse(bufio.NewReader(connection), nil)
	if err != nil {
		tc.t.Fatalf("%s: still held after %s: %v", head, time.Since(started), err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	return response.StatusCode, string(body), time.Since(started)
}

func TestARequestWhoseBodyNeverArrivesIsLetGo(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.usePaces(bodyPaces{any: shortPace(300*time.Millisecond, time.Minute), json: shortPace(300*time.Millisecond, time.Minute)})
	for head, want := range map[string]int{
		"POST /api/auth/login":                      http.StatusRequestTimeout,
		"POST /api/client-errors":                   http.StatusRequestTimeout,
		"POST /api/auth/logout":                     http.StatusOK,
		"GET /api/health":                           http.StatusOK,
		"POST /api/cases":                           http.StatusUnauthorized,
		"POST /api/cases/1/photos":                  http.StatusUnauthorized,
		"POST /api/problem-reports":                 http.StatusUnauthorized,
		"POST /api/jobs/daily-backup":               http.StatusUnauthorized,
		"POST /api/no-such-route":                   http.StatusNotFound,
		"POST /api/share/guessed/confirm":           http.StatusNotFound,
		"POST /api/share/guessed/transfer-photos":   http.StatusNotFound,
		"POST /api/share/guessed/punch-items/1/fix": http.StatusNotFound,
	} {
		status, body, took := tc.stall(head, "{")
		if status != want || took > 10*time.Second {
			t.Errorf("%s: %d after %s, want %d: %s", head, status, took, want, body)
		}
		if want == http.StatusRequestTimeout && !strings.Contains(body, "網路太慢，資料沒有傳完，請再試一次") {
			t.Errorf("%s: %s", head, body)
		}
	}
}

func TestASlowButSteadyJSONBodyIsSavedAndTheConnectionStaysUsable(t *testing.T) {
	t.Parallel()
	const silence = 400 * time.Millisecond
	tc := newTestClient(t)
	tc.usePaces(bodyPaces{any: shortPace(silence, time.Minute), json: shortPace(silence, time.Minute)})
	tc.login()
	for i := range 3 {
		payload := []byte(fmt.Sprintf(`{"name":"林宅 %d","address":%q}`, i, strings.Repeat("長", 60)))
		request, err := http.NewRequest(http.MethodPost, tc.server.URL+"/api/cases", &trickle{left: payload, chunk: 8, every: 25 * time.Millisecond})
		if err != nil {
			t.Fatal(err)
		}
		request.ContentLength = int64(len(payload))
		response, err := tc.client.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.Copy(io.Discard, response.Body)
		_ = response.Body.Close()
		if response.StatusCode != http.StatusCreated {
			t.Fatalf("request %d: %d", i, response.StatusCode)
		}
		if response.Close {
			t.Errorf("request %d closed its connection", i)
		}
		time.Sleep(2 * silence)
	}
}

func TestADesignerUploadThatStallsIsToldToSendItAgain(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.usePaces(bodyPaces{any: shortPace(300*time.Millisecond, time.Minute), json: shortPace(time.Minute, time.Minute)})
	tc.login()
	caseID := tc.newCase("林宅")
	for _, path := range []string{
		fmt.Sprintf("/api/cases/%d/photos", caseID), fmt.Sprintf("/api/cases/%d/documents", caseID), "/api/studio/logo", "/api/problem-reports",
		"/api/inspiration-photos", "/api/portfolio/photos", "/api/material-photos", "/api/borrowed-sample-photos",
	} {
		form, contentType := photoForm(t, 4<<10)
		method := http.MethodPost
		if path == "/api/studio/logo" {
			method = http.MethodPut
		}
		request, err := http.NewRequest(method, tc.server.URL+path, io.MultiReader(bytes.NewReader(form[:1<<10]), &trickle{left: form[1<<10:], chunk: 1, every: 2 * time.Second}))
		if err != nil {
			t.Fatal(err)
		}
		request.ContentLength = int64(len(form))
		request.Header.Set("Content-Type", contentType)
		var failure errorResponse
		tc.send(request, http.StatusRequestTimeout, &failure)
		if failure.Error != "upload_too_slow" {
			t.Errorf("%s: %+v", path, failure)
		}
	}
}

func TestAHandlerThatWorksLongAfterReadingItsBodyIsNotCancelled(t *testing.T) {
	t.Parallel()
	const silence = 100 * time.Millisecond
	paces := bodyPaces{any: shortPace(silence, time.Minute), json: shortPace(silence, 2*silence)}
	server := httptest.NewServer(withPacedBodies(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var input map[string]string
		if !decodeJSON(w, r, &input) {
			return
		}
		time.Sleep(5 * silence)
		if r.Context().Err() != nil {
			w.WriteHeader(http.StatusInternalServerError)
		}
	}), paces))
	t.Cleanup(server.Close)
	for range 2 {
		response, err := http.Post(server.URL, "application/json", bytes.NewReader([]byte(`{"a":"b"}`)))
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close()
		if response.StatusCode != http.StatusOK {
			t.Fatalf("the request was cancelled: %d", response.StatusCode)
		}
	}
}

func TestBodyPacesSuitWeakSignalAndStayWithinTheRequestLimit(t *testing.T) {
	t.Parallel()
	const weakSignal, cloudRunLimit = 17 << 10, 15 * time.Minute
	for size, pace := range map[int64]bodyPace{maxLoginBytes: defaultBodyPaces.json, maxJSONBytes: defaultBodyPaces.json, maxLineImportBytes: defaultBodyPaces.json, store.MaxPhotoBytes / 8: defaultBodyPaces.any} {
		if needs := time.Duration(size/weakSignal) * time.Second; needs > pace.longest(size) || pace.longest(size) > cloudRunLimit {
			t.Errorf("%d bytes at 17 KB/s need %s and get %s", size, needs, pace.longest(size))
		}
	}
	if longest := defaultBodyPaces.json.longest(maxLoginBytes); longest > 31*time.Second {
		t.Errorf("a login may be held for %s", longest)
	}
	if longest := defaultBodyPaces.any.longest(maxAnyBody); longest > cloudRunLimit {
		t.Errorf("the largest file may take %s", longest)
	}
}
