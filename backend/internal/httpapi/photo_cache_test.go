package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"testing"
)

func (tc *testClient) askAgain(path, etag string) (int, string, int) {
	tc.t.Helper()
	request, err := http.NewRequest(http.MethodGet, tc.server.URL+path, nil)
	if err != nil {
		tc.t.Fatal(err)
	}
	if etag != "" {
		request.Header.Set("If-None-Match", etag)
	}
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatal(err)
	}
	if response.StatusCode < http.StatusBadRequest && response.Header.Get("Cache-Control") != photoCacheControl {
		tc.t.Errorf("GET %s: cache control = %q", path, response.Header.Get("Cache-Control"))
	}
	return response.StatusCode, response.Header.Get("ETag"), len(body)
}

func TestAnUnchangedPhotoIsNotDownloadedAgain(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("再看一次照片")
	photo := tc.uploadPNG(caseID, 1600, 800)
	other := tc.uploadPNG(caseID, 1600, 800)
	path := fmt.Sprintf("/api/photos/%d", photo.ID)

	seen := map[string]bool{}
	for _, size := range []string{"", "?size=thumb", "?size=screen"} {
		status, etag, bytes := tc.askAgain(path+size, "")
		if status != http.StatusOK || etag == "" || bytes == 0 || seen[etag] {
			t.Fatalf("first GET %q = %d, etag %q, %d bytes; every size needs its own etag", size, status, etag, bytes)
		}
		seen[etag] = true
		if status, again, bytes := tc.askAgain(path+size, etag); status != http.StatusNotModified || again != etag || bytes != 0 {
			t.Errorf("second GET %q = %d, etag %q, %d bytes", size, status, again, bytes)
		}
		if status, _, bytes := tc.askAgain(fmt.Sprintf("/api/photos/%d%s", other.ID, size), etag); status != http.StatusOK || bytes == 0 {
			t.Errorf("another photo with the same pixels = %d, %d bytes", status, bytes)
		}
	}
}

func TestAKeptPhotoStillNeedsAWorkingLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("收回連結後的照片")
	photo := tc.uploadPNG(caseID, 1600, 800)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), map[string]any{"logDate": "2026-12-20", "summary": "泥作打底", "photoIds": []int64{photo.ID}}, http.StatusCreated, nil)
	token := tc.progressToken(caseID)
	client := tc.anonymous()
	path := fmt.Sprintf("/api/share/%s/photos/%d?size=thumb", token, photo.ID)

	_, etag, _ := client.askAgain(path, "")
	if status, _, _ := client.askAgain(path, etag); status != http.StatusNotModified {
		t.Fatalf("open link: status = %d", status)
	}
	tc.do(http.MethodDelete, "/api/share-links/"+token, nil, http.StatusNoContent, nil)
	if status, _, _ := client.askAgain(path, etag); status != http.StatusNotFound {
		t.Errorf("revoked link: status = %d", status)
	}
	if status, _, _ := client.askAgain(fmt.Sprintf("/api/photos/%d", photo.ID), etag); status != http.StatusUnauthorized {
		t.Errorf("not logged in: status = %d", status)
	}
}
