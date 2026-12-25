package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func careGuideTrades(guides []store.CareGuide) string {
	trades := make([]string, 0, len(guides))
	for _, guide := range guides {
		trades = append(trades, guide.Trade)
	}
	return strings.Join(trades, ",")
}

func TestDesignerEditsAndResetsCareGuides(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodGet, "/api/care-guides", nil, http.StatusUnauthorized, nil)

	var guides []store.CareGuide
	tc.do(http.MethodGet, "/api/care-guides", nil, http.StatusOK, &guides)
	if careGuideTrades(guides) != careGuideTrades(store.DefaultCareGuides) {
		t.Fatalf("defaults: %s", careGuideTrades(guides))
	}

	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{{"trade": " 冷氣 ", "tips": []string{" 濾網每月清洗 ", "", "異音請報修"}}}}, http.StatusOK, &guides)
	if len(guides) != 1 || guides[0].Trade != "冷氣" || strings.Join(guides[0].Tips, "|") != "濾網每月清洗|異音請報修" {
		t.Fatalf("saved: %+v", guides)
	}
	tc.do(http.MethodGet, "/api/care-guides", nil, http.StatusOK, &guides)
	if careGuideTrades(guides) != "冷氣" {
		t.Fatalf("reloaded: %+v", guides)
	}

	var failure errorResponse
	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{{"trade": "冷氣", "tips": []string{" "}}}}, http.StatusBadRequest, &failure)
	if failure.Message != "每個工種至少寫一行保養須知" {
		t.Fatalf("empty tips message: %+v", failure)
	}
	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{{"trade": "冷氣", "tips": []string{"a"}}, {"trade": "冷氣", "tips": []string{"b"}}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{{"trade": "冷氣", "tips": []string{strings.Repeat("字", 81)}}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{{"trade": "冷氣", "tips": []string{"a", "b", "c", "d", "e", "f", "g", "h", "i"}}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{{"trade": "冷氣", "tips": []string{"a"}, "extra": true}}}, http.StatusBadRequest, nil)

	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{}}, http.StatusOK, &guides)
	tc.do(http.MethodGet, "/api/care-guides", nil, http.StatusOK, &guides)
	if len(guides) != 0 {
		t.Fatalf("cleared guides should stay empty: %+v", guides)
	}

	tc.do(http.MethodDelete, "/api/care-guides", nil, http.StatusOK, &guides)
	tc.do(http.MethodGet, "/api/care-guides", nil, http.StatusOK, &guides)
	if careGuideTrades(guides) != careGuideTrades(store.DefaultCareGuides) {
		t.Fatalf("reset: %s", careGuideTrades(guides))
	}

	var backup fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &backup)
	if careGuideTrades(backup.CareGuides) != careGuideTrades(store.DefaultCareGuides) {
		t.Fatalf("backup care guides: %+v", backup.CareGuides)
	}
}

func TestProgressLinkShowsCareGuidesForCaseTradesAfterAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "startsOn": "2026-11-30"}, http.StatusCreated, &assignment)
	tc.sayWorkIsDone(c.ID)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/warranty-items", c.ID), map[string]any{"items": []map[string]any{{"trade": "浴室防水", "months": 60, "note": ""}, {"trade": "超耐磨地板", "months": 12, "note": ""}}}, http.StatusOK, nil)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)

	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.CareGuides == nil || len(view.Progress.CareGuides) != 0 {
		t.Fatalf("care guides before acceptance: %+v", view.Progress.CareGuides)
	}

	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)

	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if got := careGuideTrades(view.Progress.CareGuides); got != "防水/浴室,水電,地板" {
		t.Fatalf("care guides after acceptance: %s", got)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	_, body := client.fetch("/api/share/" + link.Token)
	if strings.Contains(string(body), "careGuides") || strings.Contains(string(body), "濾網") || strings.Contains(string(body), "防水層") {
		t.Fatalf("crew link exposes care guides: %s", body)
	}
}
