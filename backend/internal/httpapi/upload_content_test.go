package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) documentUploadError(caseID int64, contentType, body string) errorResponse {
	tc.t.Helper()
	var failure errorResponse
	tc.send(tc.documentRequest(caseID, map[string]string{"title": "平面圖"}, contentType, body), http.StatusBadRequest, &failure)
	return failure
}

func TestDocumentUploadsRejectFilesThatAreNotTheDeclaredType(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("檔頭檢查")
	disguised := map[string]string{
		"html as pdf":  "application/pdf|<html><script>alert(1)</script></html>",
		"svg as png":   `image/png|<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`,
		"pdf as jpeg":  "image/jpeg|%PDF-1.7 plan",
		"jpeg as pdf":  "application/pdf|\xff\xd8\xff fake jpeg",
		"empty pdf":    "application/pdf|",
		"riff as webp": "image/webp|RIFF0000WAVE",
	}
	for name, sample := range disguised {
		contentType, body := splitSample(sample)
		failure := tc.documentUploadError(caseID, contentType, body)
		if failure.Message != "這個檔案的內容和格式不符，請上傳 PDF 或圖片（JPG、PNG、WebP）" {
			t.Fatalf("%s: message %q", name, failure.Message)
		}
	}
	accepted := map[string]string{
		"application/pdf": "%PDF-1.7 plan",
		"image/jpeg":      "\xff\xd8\xff fake jpeg",
		"image/png":       "\x89PNG\r\n\x1a\n fake png",
		"image/webp":      "RIFF0000WEBP fake webp",
	}
	for contentType, body := range accepted {
		tc.uploadDocument(caseID, map[string]string{"title": "平面圖 " + contentType}, contentType, body, http.StatusCreated)
	}
	var documents []store.CaseDocument
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/documents", caseID), nil, http.StatusOK, &documents)
	if len(documents) != len(accepted) {
		t.Fatalf("stored documents: %+v", documents)
	}
}

func splitSample(sample string) (string, string) {
	for i := range sample {
		if sample[i] == '|' {
			return sample[:i], sample[i+1:]
		}
	}
	return sample, ""
}

func (tc *testClient) fileHeaders(path string) http.Header {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	_ = response.Body.Close()
	if response.StatusCode != http.StatusOK {
		tc.t.Fatalf("GET %s: status %d", path, response.StatusCode)
	}
	return response.Header
}

func assertInlineFile(t *testing.T, header http.Header, contentType, disposition string) {
	t.Helper()
	if header.Get("Content-Type") != contentType || header.Get("X-Content-Type-Options") != "nosniff" || header.Get("Content-Disposition") != disposition {
		t.Fatalf("file headers: want %s %q, got %v", contentType, disposition, header)
	}
}

func TestFileResponsesNameTheFileInline(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("檔名")
	photo := tc.uploadPhoto(caseID)
	assertInlineFile(t, tc.fileHeaders(fmt.Sprintf("/api/photos/%d", photo.ID)), "image/jpeg",
		fmt.Sprintf("inline; filename*=UTF-8''photo-%d.jpg", photo.ID))
	png := tc.uploadPNG(caseID, 1200, 600)
	assertInlineFile(t, tc.fileHeaders(fmt.Sprintf("/api/photos/%d", png.ID)), "image/png",
		fmt.Sprintf("inline; filename*=UTF-8''photo-%d.png", png.ID))
	assertInlineFile(t, tc.fileHeaders(fmt.Sprintf("/api/photos/%d?size=thumb", png.ID)), "image/jpeg",
		fmt.Sprintf("inline; filename*=UTF-8''photo-%d.jpg", png.ID))

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	var shared store.Photo
	client.uploadPhotoTo("/api/share/"+progress.Token+"/photos", http.StatusCreated, &shared)
	assertInlineFile(t, client.fileHeaders(fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, shared.ID)), "image/jpeg",
		fmt.Sprintf("inline; filename*=UTF-8''photo-%d.jpg", shared.ID))

	intake := tc.newIntake("", "")
	var intakePhoto map[string]int64
	client.uploadPhotoTo("/api/share/"+intake.Token+"/intake-photos", http.StatusCreated, &intakePhoto)
	want := fmt.Sprintf("inline; filename*=UTF-8''photo-%d.jpg", intakePhoto["id"])
	assertInlineFile(t, tc.fileHeaders(fmt.Sprintf("/api/client-intake-photos/%d", intakePhoto["id"])), "image/jpeg", want)
	assertInlineFile(t, client.fileHeaders(fmt.Sprintf("/api/share/%s/intake-photos/%d", intake.Token, intakePhoto["id"])), "image/jpeg", want)

	document := tc.uploadDocument(caseID, map[string]string{"title": "平面圖 (A'B)"}, "application/pdf", "%PDF-1.7", http.StatusCreated)
	assertInlineFile(t, tc.fileHeaders(fmt.Sprintf("/api/documents/%d/file", document.ID)), "application/pdf",
		"inline; filename*=UTF-8''%E5%B9%B3%E9%9D%A2%E5%9C%96%20%28A%27B%29-v1.pdf")
}

func TestLineImportRejectsUnreadableOrOversizedText(t *testing.T) {
	t.Parallel()
	tc := newLineTestClient(t, &fakeSummarizer{})
	tc.login()
	path := fmt.Sprintf("/api/cases/%d/line-imports", createLineCase(tc))
	var failure errorResponse
	text := "[LINE] 與王師傅的聊天\n2026/11/29（日）\n08:00\t王師傅\t拆除\x00開始\n"
	tc.do(http.MethodPost, path, map[string]string{"text": text}, http.StatusBadRequest, &failure)
	if failure.Error != "encoding" {
		t.Fatalf("null text: %+v", failure)
	}
	tc.do(http.MethodPost, path, map[string]string{"text": crewExport, "chatName": "王\x00師傅"}, http.StatusBadRequest, &failure)
	if failure.Error != "encoding" {
		t.Fatalf("null chat name: %+v", failure)
	}
	huge := crewExport + strings.Repeat("09:30\t王師傅\t進度回報\n", 600000)
	tc.do(http.MethodPost, path, map[string]string{"text": huge}, http.StatusBadRequest, &failure)
	if failure.Error != "too_large" || !strings.Contains(failure.Message, "10 MB") {
		t.Fatalf("huge text: %+v", failure)
	}
	var result store.LineImportResult
	tc.do(http.MethodPost, path, map[string]string{"text": crewExport}, http.StatusOK, &result)
	if result.Imported != 3 {
		t.Fatalf("clean import = %#v", result)
	}
}
