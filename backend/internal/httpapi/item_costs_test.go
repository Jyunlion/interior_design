package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestItemCostsStayWithTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "成本測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	withCost := item("木作", "系統櫃", "尺", 10000, 6500)
	withCost["unitCost"] = 4800
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{withCost}}, http.StatusOK, &quote)
	if quote.Items[0].UnitCost != 4800 {
		t.Fatalf("designer quote lost cost: %+v", quote.Items)
	}
	negative := item("木作", "層板", "片", 1000, 800)
	negative["unitCost"] = -1
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{negative}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)

	response, err := http.Get(tc.server.URL + "/api/share/" + quote.ShareToken)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	var raw json.RawMessage
	if err := json.NewDecoder(response.Body).Decode(&raw); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "unitCost") || strings.Contains(string(raw), "4800") {
		t.Fatalf("share view leaks cost: %s", raw)
	}

	var catalog []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?q=系統櫃", nil, http.StatusOK, &catalog)
	if len(catalog) != 1 || catalog[0].UnitCost != 4800 {
		t.Fatalf("catalog did not learn cost: %+v", catalog)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/catalog/%d", catalog[0].ID), map[string]any{
		"trade": "木作", "name": "系統櫃", "unit": "尺", "unitPrice": 6800, "brandModel": "", "unitCost": 5000,
	}, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/catalog?q=系統櫃", nil, http.StatusOK, &catalog)
	if catalog[0].UnitCost != 5000 {
		t.Fatalf("catalog cost edit: %+v", catalog)
	}
}
