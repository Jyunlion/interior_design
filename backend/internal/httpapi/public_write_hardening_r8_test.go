package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type roundEightLinks struct {
	caseID     int64
	assignment int64
	item       store.ClientItem
	document   store.CaseDocument
	crew       string
	progress   string
	drawing    string
}

func (tc *testClient) roundEightLinks() roundEightLinks {
	tc.t.Helper()
	var links roundEightLinks
	links.caseID = tc.newCase("第八輪檢查")
	links.assignment = tc.assign(links.caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-20", DayRate: agreedPay(2500)})
	links.crew = tc.assignmentLink(links.assignment)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", links.caseID), store.ClientItemInput{Name: "嵌燈", Quantity: 2}, http.StatusCreated, &links.item)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", links.caseID), nil, http.StatusOK, &progress)
	links.progress = progress.Token
	links.document = tc.uploadDocument(links.caseID, map[string]string{"title": "平面配置圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	links.drawing = tc.requestDrawingApproval(links.document.ID, http.StatusOK)
	return links
}

func TestRoundEightShareWritesOnlyAcceptTheirOwnLinkKind(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	links := tc.roundEightLinks()
	client := tc.anonymous()
	signature, _ := signaturePNG(t)
	labor := map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 2}
	itemPath := func(token string) string {
		return fmt.Sprintf("/api/share/%s/client-items/%d/status", token, links.item.ID)
	}
	for _, token := range []string{links.progress, links.drawing} {
		client.do(http.MethodPost, "/api/share/"+token+"/labor-days", labor, http.StatusBadRequest, nil)
	}
	for _, token := range []string{links.crew, links.drawing} {
		client.do(http.MethodPost, itemPath(token), store.ClientItemStatusInput{Status: store.ClientItemBought}, http.StatusBadRequest, nil)
	}
	client.do(http.MethodPost, "/api/share/"+links.progress+"/confirm", map[string]string{"name": "王小明", "signature": signature}, http.StatusBadRequest, nil)

	other := tc.roundEightLinks()
	client.do(http.MethodPost, itemPath(other.progress), store.ClientItemStatusInput{Status: store.ClientItemBought}, http.StatusNotFound, nil)
	if tc.caseDocument(other.caseID, other.document.ID).Approval.ConfirmedAt != nil || len(tc.caseScheduleEntry(other.caseID, other.assignment).LaborDays) != 0 {
		t.Fatal("another case's records changed")
	}
}

func TestRoundEightShareWritesRefuseRevokedLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	links := tc.roundEightLinks()
	for _, token := range []string{links.crew, links.progress} {
		tc.do(http.MethodDelete, "/api/share-links/"+token, nil, http.StatusNoContent, nil)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", links.document.ID), nil, http.StatusNoContent, nil)
	client := tc.anonymous()
	signature, _ := signaturePNG(t)
	client.do(http.MethodPost, "/api/share/"+links.crew+"/labor-days", map[string]any{"name": "阿土", "workOn": "2026-12-01", "workers": 2}, http.StatusNotFound, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/status", links.progress, links.item.ID), store.ClientItemStatusInput{Status: store.ClientItemBought}, http.StatusNotFound, nil)
	client.do(http.MethodPost, "/api/share/"+links.drawing+"/confirm", map[string]string{"name": "王小明", "signature": signature}, http.StatusNotFound, nil)
}

func TestRoundEightShareWritesAreRateLimited(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	for _, path := range []string{"/labor-days", "/client-items/1/status", "/confirm", "/insurance"} {
		token := "guess" + strings.ReplaceAll(path, "/", "-")
		for i := range shareWritesPerLink.burst {
			tc.postFrom(fmt.Sprintf("198.51.100.%d", i+1), "/api/share/"+token+path, http.StatusNotFound)
		}
		tc.postFrom("198.51.100.250", "/api/share/"+token+path, http.StatusTooManyRequests)
	}
}

func TestRoundEightShareRoutesAreRedactedInLogs(t *testing.T) {
	t.Parallel()
	for _, path := range []string{"/labor-days", "/client-items/7/status", "/confirm", "/insurance"} {
		if got := redactPath("/api/share/" + sampleToken + path); got != "/api/share/***"+path {
			t.Errorf("redactPath = %q", got)
		}
	}
}

func TestDrawingApprovalNeverStoresAShortenedSignerName(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	links := tc.roundEightLinks()
	signature, _ := signaturePNG(t)
	client := tc.anonymous()
	path := "/api/share/" + links.drawing
	client.do(http.MethodPost, path+"/confirm", map[string]string{"name": strings.Repeat("王", 500), "signature": signature}, http.StatusBadRequest, nil)
	if approval := client.shareView(links.drawing).DrawingApproval.Document.Approval; approval.ConfirmedAt != nil {
		t.Fatalf("a refused name still signed the drawing: %+v", approval)
	}
	longest := strings.Repeat("王", 40)
	client.do(http.MethodPost, path+"/confirm", map[string]string{"name": longest, "signature": signature}, http.StatusOK, nil)
	if got := client.shareView(links.drawing).DrawingApproval.Document.Approval.ConfirmedBy; got != longest {
		t.Fatalf("confirmedBy = %q", got)
	}
}

func TestClientItemStatusErrorsSpeakToTheClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	links := tc.roundEightLinks()
	client := tc.anonymous()
	path := fmt.Sprintf("/api/share/%s/client-items/%d/status", links.progress, links.item.ID)
	var failure errorResponse
	client.do(http.MethodPost, path, store.ClientItemStatusInput{Status: store.ClientItemPending}, http.StatusBadRequest, &failure)
	if failure.Message != "只能回報「已買」或「已送到工地」" {
		t.Fatalf("pending message = %q", failure.Message)
	}
	client.do(http.MethodPost, path, store.ClientItemStatusInput{Status: store.ClientItemDelivered}, http.StatusOK, nil)
	client.do(http.MethodPost, path, store.ClientItemStatusInput{Status: store.ClientItemBought}, http.StatusConflict, &failure)
	if failure.Message != "這項已經送到工地，要改請直接 LINE 設計師" {
		t.Fatalf("delivered message = %q", failure.Message)
	}
}

func TestCrewCannotOverwriteDesignerLaborDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	links := tc.roundEightLinks()
	client := tc.anonymous()
	report := func(workOn string, workers, want int) errorResponse {
		var failure errorResponse
		client.do(http.MethodPost, "/api/share/"+links.crew+"/labor-days", map[string]any{"name": "阿土", "workOn": workOn, "workers": workers}, want, &failure)
		return failure
	}
	path := func(date string) string { return fmt.Sprintf("/api/schedule/%d/labor-days/%s", links.assignment, date) }

	report("2026-11-30", 3, http.StatusOK)
	report("2026-11-30", 4, http.StatusOK)
	tc.do(http.MethodPut, path("2026-11-30"), store.CrewLaborDayInput{Workers: 2}, http.StatusOK, nil)
	if failure := report("2026-11-30", 5, http.StatusConflict); failure.Message != "設計師已經改過這天的出工人數，有問題請直接 LINE 設計師" {
		t.Fatalf("corrected day message = %q", failure.Message)
	}
	tc.do(http.MethodPut, path("2026-11-29"), store.CrewLaborDayInput{Workers: 1}, http.StatusOK, nil)
	report("2026-11-29", 6, http.StatusConflict)

	days := tc.caseScheduleEntry(links.caseID, links.assignment).LaborDays
	if len(days) != 2 || days[0].Workers != 2 || days[0].CorrectedAt == nil || days[1].Workers != 1 || days[1].ReportedBy != "" {
		t.Fatalf("designer values must stay: %+v", days)
	}
	tc.do(http.MethodDelete, path("2026-11-30"), nil, http.StatusOK, nil)
	report("2026-11-30", 3, http.StatusOK)
}

func TestDesignerCannotRecordFutureLaborDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	links := tc.roundEightLinks()
	path := func(date string) string { return fmt.Sprintf("/api/schedule/%d/labor-days/%s", links.assignment, date) }
	var failure errorResponse
	tc.do(http.MethodPut, path("2026-12-02"), store.CrewLaborDayInput{Workers: 1}, http.StatusBadRequest, &failure)
	if failure.Message != "出工日期不能是未來的日子" {
		t.Fatalf("future message = %q", failure.Message)
	}
	tc.do(http.MethodPut, path("2026-12-01"), store.CrewLaborDayInput{Workers: 1}, http.StatusOK, nil)
}
