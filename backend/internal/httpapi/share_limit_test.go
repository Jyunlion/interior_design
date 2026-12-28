package httpapi

import (
	"bytes"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestWriteLimiterAllowsBurstThenRefills(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	limiter := newWriteLimiter(func() time.Time { return now })
	rule := limitRule{burst: 3, every: 10 * time.Second}
	key := limitKey{name: "link:a", rule: rule}
	for i := range 3 {
		if allowed, _ := limiter.allow(key); !allowed {
			t.Fatalf("request %d blocked inside burst", i+1)
		}
	}
	allowed, wait := limiter.allow(key)
	if allowed || wait != 10*time.Second {
		t.Fatalf("over burst: allowed=%v wait=%v", allowed, wait)
	}
	if allowed, _ := limiter.allow(limitKey{name: "link:b", rule: rule}); !allowed {
		t.Fatal("other key should have its own bucket")
	}
	now = now.Add(10 * time.Second)
	if allowed, _ := limiter.allow(key); !allowed {
		t.Fatal("refilled request blocked")
	}
	if allowed, _ := limiter.allow(key); allowed {
		t.Fatal("only one request should refill after one interval")
	}
}

func TestWriteLimiterDoesNotSpendWhenAnyKeyIsFull(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	limiter := newWriteLimiter(func() time.Time { return now })
	tight := limitKey{name: "link:a", rule: limitRule{burst: 1, every: time.Minute}}
	loose := limitKey{name: "ip:1", rule: limitRule{burst: 2, every: time.Minute}}
	if allowed, _ := limiter.allow(loose, tight); !allowed {
		t.Fatal("first request blocked")
	}
	if allowed, _ := limiter.allow(loose, tight); allowed {
		t.Fatal("full link bucket should block")
	}
	if allowed, _ := limiter.allow(loose, limitKey{name: "link:b", rule: tight.rule}); !allowed {
		t.Fatal("blocked request should not have spent the IP bucket")
	}
}

func TestWriteLimiterStartsAgainWhenTheClockGoesBack(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 21, 9, 0, 0, 0, time.UTC)
	limiter := newWriteLimiter(func() time.Time { return now })
	key := limitKey{name: "link:a", rule: limitRule{burst: 2, every: time.Minute}}
	limiter.allow(key)
	now = now.AddDate(0, 0, -20)
	for i, want := range []bool{true, true, false} {
		if allowed, _ := limiter.allow(key); allowed != want {
			t.Errorf("request %d after the clock went back: allowed %v", i+1, allowed)
		}
	}
}

func TestWriteLimiterSweepsIdleKeys(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	limiter := newWriteLimiter(func() time.Time { return now })
	rule := limitRule{burst: 1, every: time.Second}
	for i := range limiterSweepSize {
		limiter.allow(limitKey{name: fmt.Sprint(i), rule: rule})
	}
	now = now.Add(time.Minute)
	limiter.allow(limitKey{name: "fresh", rule: rule})
	if len(limiter.arrival) != 1 {
		t.Fatalf("idle keys kept: %d", len(limiter.arrival))
	}
}

func (tc *testClient) postFrom(ip, path string, wantStatus int) http.Header {
	tc.t.Helper()
	request, err := http.NewRequest(http.MethodPost, tc.server.URL+path, bytes.NewBufferString(`{"name":"王先生"}`))
	if err != nil {
		tc.t.Fatal(err)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Forwarded-For", ip)
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Fatal(err)
	}
	_ = response.Body.Close()
	if response.StatusCode != wantStatus {
		tc.t.Fatalf("POST %s from %s: status %d, want %d", path, ip, response.StatusCode, wantStatus)
	}
	return response.Header
}

func TestShareWritesAreLimitedPerLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "限流測試"}, http.StatusCreated, &c)
	var progress, other shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "startsOn": "2026-12-14"}, http.StatusCreated, &assignment)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &other)
	confirm := "/api/share/" + progress.Token + "/confirm"

	for range shareWritesPerLink.burst {
		client.postFrom("198.51.100.1", confirm, http.StatusBadRequest)
	}
	var failure errorResponse
	client.do(http.MethodPost, confirm, map[string]string{"name": "王先生"}, http.StatusTooManyRequests, &failure)
	if failure.Message != "操作太頻繁，請稍後再試" {
		t.Fatalf("message: %q", failure.Message)
	}
	header := client.postFrom("198.51.100.2", confirm, http.StatusTooManyRequests)
	if header.Get("Retry-After") != "21" {
		t.Fatalf("Retry-After = %q", header.Get("Retry-After"))
	}
	client.postFrom("198.51.100.1", "/api/share/"+other.Token+"/confirm", http.StatusOK)

	*tc.clock = tc.clock.Add(shareWritesPerLink.every)
	client.postFrom("198.51.100.1", confirm, http.StatusBadRequest)
}

func TestShareWritesAreLimitedPerIP(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	for i := range shareWritesPerIP.burst {
		tc.postFrom("203.0.113.7", fmt.Sprintf("/api/share/guess-%d/confirm", i), http.StatusNotFound)
	}
	tc.postFrom("203.0.113.7", "/api/share/guess-next/confirm", http.StatusTooManyRequests)
	tc.postFrom("203.0.113.8", "/api/share/guess-next/confirm", http.StatusNotFound)
	tc.do(http.MethodGet, "/api/share/guess-next", nil, http.StatusNotFound, nil)
}

func TestCrewCanUploadAFullSetOfPhotosInARow(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "連續上傳"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "木作", "startsOn": "2026-12-14"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "阿明"}, http.StatusOK, nil)
	ids := []int64{}
	for range store.MaxCrewUploads {
		var photo map[string]int64
		client.uploadPhotoTo("/api/share/"+link.Token+"/crew-photos", http.StatusCreated, &photo)
		ids = append(ids, photo["id"])
	}
	client.uploadPhotoTo("/api/share/"+link.Token+"/crew-photos", http.StatusConflict, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": "阿明", "photoIds": ids}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": "阿明", "photoIds": ids[:store.MaxCrewPhotos], "handoffPhotoIds": ids[store.MaxCrewPhotos:]}, http.StatusOK, nil)
}

func TestClientPhotoUploadsAreCapped(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "報修上限"}, http.StatusCreated, &c)
	var progress, acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	photos := "/api/share/" + progress.Token + "/photos"

	var first map[string]int64
	client.uploadPhotoTo(photos, http.StatusCreated, &first)
	for range store.MaxPendingClientPhotos - 1 {
		client.uploadPhotoTo(photos, http.StatusCreated, nil)
	}
	var failure errorResponse
	client.uploadPhotoTo(photos, http.StatusConflict, &failure)
	if failure.Message != messages["too many pending client photos"] {
		t.Fatalf("pending cap message: %q", failure.Message)
	}
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/repairs", map[string]any{"description": "漏水", "name": "王先生", "photoIds": []int64{first["id"]}}, http.StatusCreated, nil)
	client.uploadPhotoTo(photos, http.StatusCreated, nil)

	uploaded := store.MaxPendingClientPhotos + 1
	for uploaded < store.MaxClientPhotosPerCase {
		*tc.clock = tc.clock.Add(25 * time.Hour)
		for i := 0; i < store.MaxPendingClientPhotos && uploaded < store.MaxClientPhotosPerCase; i++ {
			client.uploadPhotoTo(photos, http.StatusCreated, nil)
			uploaded++
		}
	}
	*tc.clock = tc.clock.Add(25 * time.Hour)
	client.uploadPhotoTo(photos, http.StatusConflict, &failure)
	if failure.Message != messages["too many client photos"] {
		t.Fatalf("total cap message: %q", failure.Message)
	}
}
