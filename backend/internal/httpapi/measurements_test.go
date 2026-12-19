package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestMeasurementsReplaceAndValidate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("丈量")
	path := fmt.Sprintf("/api/cases/%d/measurements", caseID)

	var items []store.Measurement
	tc.do(http.MethodGet, path, nil, http.StatusOK, &items)
	if items == nil || len(items) != 0 {
		t.Fatalf("new case measurements: %+v", items)
	}

	body := map[string]any{"items": []map[string]any{
		{"name": " 客廳 ", "lengthCm": 520, "widthCm": 410, "heightCm": 280, "note": " 含走道 "},
		{"name": "客廳", "lengthCm": 120, "widthCm": 90, "heightCm": 0, "note": ""},
		{"name": "陽台", "lengthCm": 300, "widthCm": 150, "heightCm": 0, "note": ""},
	}}
	tc.do(http.MethodPut, path, body, http.StatusOK, &items)
	want := []store.Measurement{
		{Name: "客廳", LengthCm: 520, WidthCm: 410, HeightCm: 280, Note: "含走道"},
		{Name: "客廳", LengthCm: 120, WidthCm: 90},
		{Name: "陽台", LengthCm: 300, WidthCm: 150},
	}
	if fmt.Sprint(items) != fmt.Sprint(want) {
		t.Fatalf("saved measurements: %+v", items)
	}

	invalid := []map[string]any{
		{"name": "", "lengthCm": 100, "widthCm": 100},
		{"name": strings.Repeat("房", 21), "lengthCm": 100, "widthCm": 100},
		{"name": "客廳", "lengthCm": 0, "widthCm": 100},
		{"name": "客廳", "lengthCm": 100, "widthCm": 10001},
		{"name": "客廳", "lengthCm": 100, "widthCm": 100, "heightCm": -1},
		{"name": "客廳", "lengthCm": 100, "widthCm": 100, "heightCm": 1001},
		{"name": "客廳", "lengthCm": 100, "widthCm": 100, "note": strings.Repeat("字", 101)},
		{"name": "客廳", "lengthCm": 100.5, "widthCm": 100},
		{"name": "客廳", "lengthCm": 100, "widthCm": 100, "areaPing": 3},
	}
	for _, item := range invalid {
		tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{item}}, http.StatusBadRequest, nil)
	}
	tooMany := make([]map[string]any, 51)
	for i := range tooMany {
		tooMany[i] = map[string]any{"name": "房間", "lengthCm": 100, "widthCm": 100}
	}
	tc.do(http.MethodPut, path, map[string]any{"items": tooMany}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/cases/999999/measurements", map[string]any{"items": []map[string]any{}}, http.StatusNotFound, nil)
	tc.do(http.MethodGet, "/api/cases/999999/measurements", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)

	tc.do(http.MethodGet, path, nil, http.StatusOK, &items)
	if len(items) != 3 {
		t.Fatalf("invalid writes changed measurements: %+v", items)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{}}, http.StatusOK, &items)
	if len(items) != 0 {
		t.Fatalf("cleared measurements: %+v", items)
	}
}

func TestMeasurementsInCaseExportButNotShareLinksOrQuoteCopies(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	source := tc.caseWithArea("舊案", 30)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", source), map[string]any{"items": []map[string]any{
		{"name": "書房丈量專用", "lengthCm": 330, "widthCm": 300, "heightCm": 260, "note": "窗台內縮"},
	}}, http.StatusOK, nil)

	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", source), nil, http.StatusOK, &export)
	if len(export.Measurements) != 1 || export.Measurements[0].Name != "書房丈量專用" || export.Measurements[0].HeightCm != 260 {
		t.Fatalf("export measurements: %+v", export.Measurements)
	}

	quote := tc.confirmedQuoteVersion(source, item("木作", "平釘天花板", "坪", 30000, 3800))
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", source), nil, http.StatusOK, &progress)
	for _, token := range []string{progress.Token, quote.ShareToken} {
		var raw json.RawMessage
		tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &raw)
		if strings.Contains(string(raw), "書房丈量專用") || strings.Contains(string(raw), "lengthCm") {
			t.Fatalf("share link leaks measurements: %s", raw)
		}
	}

	target := tc.caseWithArea("新案", 20)
	tc.copiedQuote(target, quote.ID)
	var copied []store.Measurement
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/measurements", target), nil, http.StatusOK, &copied)
	if len(copied) != 0 {
		t.Fatalf("quote copy copied measurements: %+v", copied)
	}
}
