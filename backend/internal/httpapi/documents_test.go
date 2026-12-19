package httpapi

import (
	"bytes"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) uploadDocument(caseID int64, fields map[string]string, contentType, body string, wantStatus int) store.CaseDocument {
	tc.t.Helper()
	var document store.CaseDocument
	tc.send(tc.documentRequest(caseID, fields, contentType, body), wantStatus, &document)
	return document
}

func (tc *testClient) documentRequest(caseID int64, fields map[string]string, contentType, body string) *http.Request {
	tc.t.Helper()
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	for key, value := range fields {
		_ = writer.WriteField(key, value)
	}
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="file"; filename="plan.pdf"`)
	header.Set("Content-Type", contentType)
	part, err := writer.CreatePart(header)
	if err != nil {
		tc.t.Fatal(err)
	}
	_, _ = part.Write([]byte(body))
	_ = writer.Close()
	request, err := http.NewRequest(http.MethodPost, fmt.Sprintf("%s/api/cases/%d/documents", tc.server.URL, caseID), &buffer)
	if err != nil {
		tc.t.Fatal(err)
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	return request
}

func TestCaseDocumentsKeepVersionsAndShareLatest(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "圖面測試"}, http.StatusCreated, &c)
	var other store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "別的案子"}, http.StatusCreated, &other)

	tc.uploadDocument(c.ID, map[string]string{"title": "平面圖"}, "text/html", "<script>", http.StatusBadRequest)
	tc.uploadDocument(c.ID, map[string]string{"title": " "}, "application/pdf", "%PDF-1", http.StatusBadRequest)
	tc.uploadDocument(c.ID, map[string]string{"title": "平面圖", "category": "secret"}, "application/pdf", "%PDF-1", http.StatusBadRequest)

	first := tc.uploadDocument(c.ID, map[string]string{"title": "平面配置圖", "category": "drawing"}, "application/pdf", "%PDF-1 v1", http.StatusCreated)
	if first.Version != 1 || first.GroupID != first.ID || !first.Latest || !first.ClientVisible {
		t.Fatalf("first version: %+v", first)
	}
	tc.uploadDocument(other.ID, map[string]string{"groupId": fmt.Sprint(first.GroupID)}, "application/pdf", "%PDF-1", http.StatusBadRequest)
	second := tc.uploadDocument(c.ID, map[string]string{"groupId": fmt.Sprint(first.GroupID), "note": "主臥衣櫃改位置"}, "application/pdf", "%PDF-1 v2", http.StatusCreated)
	if second.Version != 2 || second.GroupID != first.GroupID || second.Title != "平面配置圖" || second.Note != "主臥衣櫃改位置" {
		t.Fatalf("second version: %+v", second)
	}
	internal := tc.uploadDocument(c.ID, map[string]string{"title": "廠商報價", "category": "other", "clientVisible": "false"}, "image/png", "\x89PNG\r\n\x1a\n", http.StatusCreated)

	var documents []store.CaseDocument
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/documents", c.ID), nil, http.StatusOK, &documents)
	if len(documents) != 3 {
		t.Fatalf("documents: %+v", documents)
	}
	latest := map[int64]bool{}
	for _, document := range documents {
		latest[document.ID] = document.Latest
	}
	if latest[first.ID] || !latest[second.ID] || !latest[internal.ID] {
		t.Fatalf("latest flags: %+v", latest)
	}
	if _, body := tc.fetch(fmt.Sprintf("/api/documents/%d/file", first.ID)); string(body) != "%PDF-1 v1" {
		t.Fatalf("old version body: %q", body)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if len(view.Progress.Documents) != 1 || view.Progress.Documents[0].ID != second.ID {
		t.Fatalf("client documents: %+v", view.Progress.Documents)
	}
	contentType, body := client.fetch(fmt.Sprintf("/api/share/%s/documents/%d", progress.Token, second.ID))
	if contentType != "application/pdf" || string(body) != "%PDF-1 v2" {
		t.Fatalf("client file: %s %q", contentType, body)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/documents/%d", progress.Token, first.ID), nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/documents/%d", progress.Token, internal.ID), nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/documents/%d/file", second.ID), nil, http.StatusUnauthorized, nil)

	var crew shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/link", first.ID), nil, http.StatusOK, &crew)
	client.do(http.MethodGet, "/api/share/"+crew.Token, nil, http.StatusOK, &view)
	if view.Kind != store.ShareDocument || view.Document == nil || view.Document.Version != 2 {
		t.Fatalf("crew view: %+v", view.Document)
	}
	third := tc.uploadDocument(c.ID, map[string]string{"groupId": fmt.Sprint(first.GroupID)}, "application/pdf", "%PDF-1 v3", http.StatusCreated)
	response, err := client.client.Get(client.server.URL + "/api/share/" + crew.Token + "/document")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	var crewBody bytes.Buffer
	_, _ = crewBody.ReadFrom(response.Body)
	if crewBody.String() != "%PDF-1 v3" || response.Header.Get("Content-Security-Policy") != "" ||
		!strings.Contains(response.Header.Get("Content-Disposition"), "v3.pdf") {
		t.Fatalf("crew file after new version: %q %v", crewBody.String(), response.Header)
	}
	client.do(http.MethodPost, "/api/share/"+crew.Token+"/confirm", map[string]string{"name": "師傅"}, http.StatusBadRequest, nil)

	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", third.ID), nil, http.StatusNoContent, nil)
	client.do(http.MethodGet, "/api/share/"+crew.Token, nil, http.StatusOK, &view)
	if view.Document.Version != 2 {
		t.Fatalf("after deleting v3: %+v", view.Document)
	}

	var backup fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &backup)
	for _, exported := range backup.Cases {
		if exported.Case.ID == c.ID && len(exported.Documents) != 3 {
			t.Fatalf("exported documents: %+v", exported.Documents)
		}
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusNoContent, nil)
}
