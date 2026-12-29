package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestAMissingFileOpenedInATabShowsAPageInsteadOfJSON(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("打不開案")
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "平面配置圖", "category": "drawing", "clientVisible": "true"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	files := "/api/share/" + progress.Token + "/documents/"
	open := func(path, destination string) (int, string, string) {
		request, err := http.NewRequest(http.MethodGet, tc.server.URL+path, nil)
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("Sec-Fetch-Dest", destination)
		response, err := tc.anonymous().client.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = response.Body.Close() }()
		body, _ := io.ReadAll(response.Body)
		return response.StatusCode, response.Header.Get("Content-Type"), string(body)
	}

	status, kind, body := open(files+"999999", "document")
	if status != http.StatusNotFound || !strings.HasPrefix(kind, "text/html") || strings.Contains(body, "not_found") ||
		!strings.Contains(body, "檔案打不開") || !strings.Contains(body, `href="/s/`+progress.Token+`"`) {
		t.Errorf("missing file in a tab: %d %s %s", status, kind, body)
	}
	if status, kind, body := open(files+"999999", "empty"); status != http.StatusNotFound || !strings.HasPrefix(kind, "application/json") || !strings.Contains(body, "not_found") {
		t.Errorf("missing file read by the page: %d %s %s", status, kind, body)
	}
	if status, kind, body := open(fmt.Sprintf("%s%d", files, drawing.ID), "document"); status != http.StatusOK || kind != "application/pdf" || body != "%PDF-1.4 v1" {
		t.Errorf("existing file in a tab: %d %s %s", status, kind, body)
	}
}
