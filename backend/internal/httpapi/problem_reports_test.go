package httpapi

import (
	"bytes"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) reportProblem(fields map[string]string, wantStatus int) store.ProblemReport {
	tc.t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	for name, value := range fields {
		_ = form.WriteField(name, value)
	}
	_ = form.Close()
	request, err := http.NewRequest(http.MethodPost, tc.server.URL+"/api/problem-reports", &body)
	if err != nil {
		tc.t.Fatal(err)
	}
	request.Header.Set("Content-Type", form.FormDataContentType())
	request.Header.Set("User-Agent", "Test iPhone")
	var report store.ProblemReport
	tc.send(request, wantStatus, &report)
	return report
}

func (tc *testClient) problemReports() []store.ProblemReport {
	tc.t.Helper()
	var reports []store.ProblemReport
	tc.do(http.MethodGet, "/api/problem-reports", nil, http.StatusOK, &reports)
	return reports
}

func TestProblemReportSaysWhereTheDesignerGotStuck(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	written := tc.reportProblem(map[string]string{"page": "/cases/3?tab=quotes", "title": "信義林宅", "note": " 找不到怎麼改單價 ", "screen": "390x844"}, http.StatusCreated)
	if written.Page != "/cases/3?tab=quotes" || written.Title != "信義林宅" || written.Note != "找不到怎麼改單價" || written.Screen != "390x844" || written.Device != "Test iPhone" || written.HasPhoto || written.CreatedAt == nil {
		t.Fatalf("report = %+v", written)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/problem-reports/%d/photo", written.ID), nil, http.StatusNotFound, nil)

	var pictured store.ProblemReport
	tc.uploadPhotoTo("/api/problem-reports?page="+url.QueryEscape("/money"), http.StatusCreated, &pictured)
	picture := fmt.Sprintf("/api/problem-reports/%d/photo", pictured.ID)
	if !pictured.HasPhoto || tc.read(picture) == "" {
		t.Fatalf("report with a picture = %+v", pictured)
	}
	if reports := tc.problemReports(); len(reports) != 2 || reports[0].ID != pictured.ID {
		t.Fatalf("reports are not newest first: %+v", reports)
	}

	var resolved store.ProblemReport
	path := fmt.Sprintf("/api/problem-reports/%d", pictured.ID)
	tc.do(http.MethodPut, path, store.ProblemResolvedInput{Resolved: true}, http.StatusOK, &resolved)
	if resolved.ResolvedAt == nil {
		t.Fatal("the report is not resolved")
	}
	tc.do(http.MethodPut, path, store.ProblemResolvedInput{}, http.StatusOK, &resolved)
	if resolved.ResolvedAt != nil {
		t.Fatal("the report is still resolved")
	}
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, picture, nil, http.StatusNotFound, nil)
	if reports := tc.problemReports(); len(reports) != 1 || reports[0].ID != written.ID {
		t.Fatalf("reports after deleting = %+v", reports)
	}
}

func TestProblemReportRefusesWhatHelpsNobody(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.reportProblem(map[string]string{"page": "/", "note": "看不懂"}, http.StatusUnauthorized)
	tc.login()
	for name, fields := range map[string]map[string]string{
		"nothing said":   {"page": "/", "note": "  "},
		"another site":   {"page": "https://example.com", "note": "看不懂"},
		"protocol-less":  {"page": "//example.com", "note": "看不懂"},
		"a script":       {"page": "javascript:alert(1)", "note": "看不懂"},
		"a whole letter": {"page": "/", "note": strings.Repeat("字", 1001)},
	} {
		t.Run(name, func(t *testing.T) {
			tc.reportProblem(fields, http.StatusBadRequest)
		})
	}
	if reports := tc.problemReports(); len(reports) != 0 {
		t.Fatalf("refused reports were kept: %+v", reports)
	}
}
