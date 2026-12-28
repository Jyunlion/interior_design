package httpapi

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type heldBody struct {
	opened  *atomic.Int64
	release <-chan struct{}
	once    sync.Once
}

func (b *heldBody) Read([]byte) (int, error) {
	b.once.Do(func() { b.opened.Add(1) })
	<-b.release
	return 0, io.EOF
}

func (tc *testClient) startUploads(path string, count int, bytesEach int64) (opened *atomic.Int64, finish func() []int) {
	opened = &atomic.Int64{}
	release := make(chan struct{})
	statuses := make([]int, count)
	var uploads sync.WaitGroup
	for i := range count {
		uploads.Go(func() {
			request := httptest.NewRequest(http.MethodPost, path, &heldBody{opened: opened, release: release})
			request.ContentLength = bytesEach
			request.Header.Set("Content-Type", "multipart/form-data; boundary=photo")
			recorder := httptest.NewRecorder()
			tc.server.Config.Handler.ServeHTTP(recorder, request)
			statuses[i] = recorder.Code
		})
	}
	return opened, func() []int {
		close(release)
		uploads.Wait()
		return statuses
	}
}

func openedWithin(opened *atomic.Int64, want int64, limit time.Duration) int64 {
	for deadline := time.Now().Add(limit); time.Now().Before(deadline) && opened.Load() < want; {
		time.Sleep(10 * time.Millisecond)
	}
	return opened.Load()
}

func TestLargeUploadsAtOnceWaitTheirTurn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for name, path := range publicUploadPaths(tc) {
		opened, finish := tc.startUploads(path, 12, store.MaxPhotoBytes)
		held := openedWithin(opened, 12, time.Second)
		statuses := finish()
		if held*store.MaxPhotoBytes > 64<<20 {
			t.Errorf("%s: %d full-size uploads were read at once, too many for a 256 MB server", name, held)
		}
		if held == 0 {
			t.Errorf("%s: no upload started", name)
		}
		for _, status := range statuses {
			if status != http.StatusBadRequest {
				t.Errorf("%s: an empty upload that waited its turn answered %d, want 400", name, status)
			}
		}
	}
}

func TestSlowPhonesUploadCompressedPhotosTogether(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	path := publicUploadPaths(tc)["client site"]
	opened, finish := tc.startUploads(path, 20, 1<<20)
	if got := openedWithin(opened, 20, 5*time.Second); got != 20 {
		t.Errorf("%d of 20 compressed photos were being received, want all", got)
	}
	finish()
}

func TestUnknownIntakeLinkIsRefusedBeforeReadingThePhoto(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	for _, token := range []string{"unknown", intake.Token} {
		if token == intake.Token {
			tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", intake.ID), nil, http.StatusOK, nil)
		}
		body := bytes.NewReader(make([]byte, 1<<20))
		request := httptest.NewRequest(http.MethodPost, "/api/share/"+token+"/intake-photos", body)
		request.Header.Set("Content-Type", "multipart/form-data; boundary=photo")
		recorder := httptest.NewRecorder()
		tc.server.Config.Handler.ServeHTTP(recorder, request)
		if recorder.Code != http.StatusNotFound || body.Len() != 1<<20 {
			t.Errorf("upload to %q answered %d after reading %d bytes, want 404 after none", token, recorder.Code, 1<<20-body.Len())
		}
	}
}

func TestLongInventedLinksDoNotFillTheLimiter(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	limiter := newWriteLimiter(time.Now)
	limited := (&api{store: tc.store, shareWrites: limiter}).limitShareWrite(func(http.ResponseWriter, *http.Request) {})
	request := httptest.NewRequest(http.MethodPost, "/", nil)
	request.SetPathValue("token", strings.Repeat("a", 500_000))
	limited(httptest.NewRecorder(), request)
	if len(limiter.arrival) == 0 {
		t.Fatal("the write was not counted")
	}
	for name := range limiter.arrival {
		if len(name) > 200 {
			t.Errorf("the limiter remembers a %d-byte key", len(name))
		}
	}
}

func TestLoginLockCoversTheWholeIPv6Household(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	for i := range store.LoginFailureLimit {
		tc.loginFrom(fmt.Sprintf("2001:db8:1:2:%x::1", i+1), "wrong", http.StatusUnauthorized)
	}
	tc.loginFrom("2001:db8:1:2:ffff::9", testPassword, http.StatusTooManyRequests)
	tc.loginFrom("2001:db8:1:3::1", testPassword, http.StatusOK)
}

func TestWrongPasswordsSentTogetherStillLock(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	var checked atomic.Int64
	var guesses sync.WaitGroup
	for range 20 {
		guesses.Go(func() {
			request := httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(`{"password":"wrong"}`))
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("X-Forwarded-For", "203.0.113.77")
			recorder := httptest.NewRecorder()
			tc.server.Config.Handler.ServeHTTP(recorder, request)
			if recorder.Code == http.StatusUnauthorized {
				checked.Add(1)
			}
		})
	}
	guesses.Wait()
	if got := checked.Load(); got != store.LoginFailureLimit {
		t.Errorf("%d of 20 passwords sent together were checked, want %d", got, store.LoginFailureLimit)
	}
}

func TestPhotosLeftOutOfAPunchFixAreDeleted(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	crack := tc.punchItem(caseID, store.PunchItemInput{Description: "牆面裂縫", Trade: "油漆"})
	base := fmt.Sprintf("/api/share/%s/punch-items/%d", tc.dispatchPunch(caseID, "油漆").Token, crack.ID)
	crew := tc.anonymous()
	kept, left := uploadedPhotoID(crew, base+"/photos"), uploadedPhotoID(crew, base+"/photos")
	crew.do(http.MethodPost, base+"/fix", store.PunchFixInput{Name: "阿華", PhotoIDs: []int64{kept}}, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", kept), nil, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", left), nil, http.StatusNotFound, nil)
}

func TestAnUploadThatWaitsTooLongIsToldToTryAgain(t *testing.T) {
	t.Parallel()
	room := newUploadRoom()
	room.wait = 20 * time.Millisecond
	leaves := []func(){}
	for range 3 {
		leave, ok := room.enter(t.Context(), -1)
		if !ok {
			t.Fatal("three full-size uploads should fit")
		}
		leaves = append(leaves, leave)
	}
	busy := &api{uploadRoom: room}
	recorder := httptest.NewRecorder()
	busy.receiveSharedPhoto(recorder, httptest.NewRequest(http.MethodPost, "/", strings.NewReader("x")), choosePhotoPrompt, nil)
	if recorder.Code != http.StatusServiceUnavailable || recorder.Header().Get("Retry-After") == "" {
		t.Errorf("a fourth upload got %d %q, want 503 with Retry-After", recorder.Code, recorder.Header().Get("Retry-After"))
	}
	leaves[0]()
	if _, ok := room.enter(t.Context(), 1<<20); !ok {
		t.Error("room freed by a finished upload was not given to the next one")
	}
}
