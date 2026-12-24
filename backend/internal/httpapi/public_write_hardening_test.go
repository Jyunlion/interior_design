package httpapi

import (
	"bytes"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) uploadFileTo(path, contentType string, content []byte, wantStatus int) int64 {
	tc.t.Helper()
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="photo"; filename="photo.jpg"`)
	header.Set("Content-Type", contentType)
	part, err := writer.CreatePart(header)
	if err != nil {
		tc.t.Fatalf("create part: %v", err)
	}
	_, _ = part.Write(content)
	_ = writer.Close()
	request, err := http.NewRequest(http.MethodPost, tc.server.URL+path, &buffer)
	if err != nil {
		tc.t.Fatalf("new request: %v", err)
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	var uploaded struct {
		ID int64 `json:"id"`
	}
	tc.send(request, wantStatus, &uploaded)
	return uploaded.ID
}

func publicUploadPaths(tc *testClient) map[string]string {
	intake := tc.newIntake("", "")
	caseID := tc.newCase("上傳安全")
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	crew := tc.crewLink(caseID, "水電")
	return map[string]string{
		"intake":      "/api/share/" + intake.Token + "/intake-photos",
		"crew claim":  "/api/share/" + crew + "/crew-claim-photos",
		"crew photo":  "/api/share/" + crew + "/crew-photos",
		"client site": "/api/share/" + progress.Token + "/photos",
	}
}

func TestPublicUploadsRejectFilesThatAreNotTheDeclaredImage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	for _, path := range publicUploadPaths(tc) {
		client.uploadFileTo(path, "image/jpeg", []byte("<html><script>alert(1)</script></html>"), http.StatusBadRequest)
		client.uploadFileTo(path, "image/png", []byte(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`), http.StatusBadRequest)
		client.uploadFileTo(path, "text/html", []byte("\xff\xd8\xff fake jpeg"), http.StatusBadRequest)
		client.uploadFileTo(path, "image/jpeg", photometatest.JPEG(4, 3), http.StatusCreated)
	}
}

func TestPublicUploadsRejectFilesOverTheSizeCap(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	oversize := append([]byte("\xff\xd8\xff"), make([]byte, store.MaxPhotoBytes)...)
	for _, path := range publicUploadPaths(tc) {
		client.uploadFileTo(path, "image/jpeg", oversize, http.StatusBadRequest)
	}
}

func TestIntakePhotosAreServedAsInertImages(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	client := tc.anonymous()
	var uploaded map[string]int64
	client.uploadPhotoTo("/api/share/"+intake.Token+"/intake-photos", http.StatusCreated, &uploaded)
	for _, path := range []string{
		fmt.Sprintf("/api/share/%s/intake-photos/%d", intake.Token, uploaded["id"]),
		fmt.Sprintf("/api/client-intake-photos/%d", uploaded["id"]),
	} {
		who := client
		if strings.HasPrefix(path, "/api/client-intake-photos") {
			who = tc
		}
		response, err := who.client.Get(tc.server.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close()
		if response.StatusCode != http.StatusOK || response.Header.Get("Content-Type") != "image/jpeg" ||
			response.Header.Get("X-Content-Type-Options") != "nosniff" || !strings.HasPrefix(response.Header.Get("Cache-Control"), "private") {
			t.Fatalf("GET %s: status %d headers %v", path, response.StatusCode, response.Header)
		}
	}
	response, err := client.client.Get(tc.server.URL + "/api/share/" + intake.Token)
	if err != nil {
		t.Fatal(err)
	}
	_ = response.Body.Close()
	if response.Header.Get("Cache-Control") != "no-store" || response.Header.Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("intake view headers: %v", response.Header)
	}
}

func TestIntakePhotoOfDisabledLinkIsGone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	client := tc.anonymous()
	var uploaded map[string]int64
	client.uploadPhotoTo("/api/share/"+intake.Token+"/intake-photos", http.StatusCreated, &uploaded)
	photo := fmt.Sprintf("/api/share/%s/intake-photos/%d", intake.Token, uploaded["id"])
	client.fetchStatus(photo, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", intake.ID), nil, http.StatusOK, nil)
	client.fetchStatus(photo, http.StatusNotFound)
	client.fetchStatus("/api/share/not-a-real-token/intake-photos/1", http.StatusNotFound)
}

func TestThisWeeksDesignerEndpointsRequireLogin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	routes := []struct{ method, path string }{
		{http.MethodGet, "/api/client-intakes"},
		{http.MethodPost, "/api/client-intakes"},
		{http.MethodGet, "/api/client-intakes/1"},
		{http.MethodPost, "/api/client-intakes/1/disable"},
		{http.MethodPost, "/api/client-intakes/1/enable"},
		{http.MethodPost, "/api/client-intakes/1/case"},
		{http.MethodGet, "/api/client-intake-photos/1"},
		{http.MethodGet, "/api/cases/1/crew-claims"},
		{http.MethodPost, "/api/crew-claims/1/record"},
		{http.MethodPost, "/api/crew-claims/1/return"},
		{http.MethodGet, "/api/crew-name-dismissals"},
		{http.MethodPost, "/api/crew-name-dismissals"},
		{http.MethodGet, "/api/task-snoozes"},
		{http.MethodPut, "/api/task-snoozes"},
		{http.MethodPost, "/api/task-snoozes/clear"},
		{http.MethodPost, "/api/catalog/starter"},
	}
	for _, route := range routes {
		request, err := http.NewRequest(route.method, tc.server.URL+route.path, strings.NewReader("{}"))
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("Content-Type", "application/json")
		tc.send(request, http.StatusUnauthorized, nil)
	}
}
