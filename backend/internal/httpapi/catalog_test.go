package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDesignerEditsCatalog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()

	ceiling := store.CatalogInput{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 3800}
	var created store.CatalogItem
	tc.do(http.MethodPost, "/api/catalog", ceiling, http.StatusCreated, &created)
	if created.Name != "平釘天花板" || created.UnitPrice != 3800 || created.UseCount != 0 {
		t.Fatalf("created = %+v", created)
	}
	tc.do(http.MethodPost, "/api/catalog", ceiling, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Name: "油漆", Unit: "坪", UnitPrice: -1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Name: "油漆"}, http.StatusBadRequest, nil)

	var paint store.CatalogItem
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "油漆", Name: "全室乳膠漆", Unit: "坪", UnitPrice: 1200}, http.StatusCreated, &paint)
	path := fmt.Sprintf("/api/catalog/%d", paint.ID)
	tc.do(http.MethodPut, path, ceiling, http.StatusBadRequest, nil)
	var updated store.CatalogItem
	tc.do(http.MethodPut, path, store.CatalogInput{Trade: "油漆", Name: "全室乳膠漆", Unit: "坪", UnitPrice: 1350, BrandModel: "得利"}, http.StatusOK, &updated)
	if updated.UnitPrice != 1350 || updated.BrandModel != "得利" {
		t.Fatalf("updated = %+v", updated)
	}
	tc.do(http.MethodPut, "/api/catalog/9999", ceiling, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPost, "/api/catalog", ceiling, http.StatusUnauthorized, nil)

	var found []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?q=得利", nil, http.StatusOK, &found)
	if len(found) != 1 || found[0].ID != paint.ID {
		t.Fatalf("search = %+v", found)
	}
}

func TestCatalogSearchPutsTheExactNameFirst(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for _, name := range []string{"LED 燈", "平釘天花板", "造型天花板"} {
		tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: name, Unit: "坪", UnitPrice: 100}, http.StatusCreated, nil)
	}
	for query, want := range map[string]int{"led 燈": 1, "平釘天花板": 1, "天花板": 2} {
		var found []store.CatalogItem
		tc.do(http.MethodGet, "/api/catalog?q="+url.QueryEscape(query), nil, http.StatusOK, &found)
		if len(found) != want {
			t.Errorf("%s found %d items, want %d", query, len(found), want)
		}
	}
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "天花板", Unit: "坪", UnitPrice: 100}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "弧形天花板", Unit: "坪", UnitPrice: 100}, http.StatusCreated, nil)
	var found []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?q="+url.QueryEscape("天花板"), nil, http.StatusOK, &found)
	if len(found) != 4 || found[0].Name != "天花板" {
		t.Fatalf("天花板 = %+v", found)
	}
}

func TestStarterCatalogFillsOnlyMissingItems(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()

	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 3800}, http.StatusCreated, nil)

	var first store.StarterCatalogResult
	tc.do(http.MethodPost, "/api/catalog/starter", nil, http.StatusOK, &first)
	if first.Added < 30 || first.Added > 50 {
		t.Fatalf("added = %d, want 30–50 starter items", first.Added)
	}

	var items []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?q=", nil, http.StatusOK, &items)
	if len(items) != first.Added+1 {
		t.Fatalf("catalog has %d items, want %d", len(items), first.Added+1)
	}
	trades := map[string]bool{}
	for _, item := range items {
		trades[item.Trade] = true
		if item.Name == "平釘天花板" && item.UnitPrice != 3800 {
			t.Fatalf("existing item price overwritten: %+v", item)
		}
		if item.Name != "平釘天花板" && item.UnitPrice != 0 {
			t.Fatalf("starter item has a price: %+v", item)
		}
		if item.Unit == "" || item.Trade == "" {
			t.Fatalf("starter item missing trade or unit: %+v", item)
		}
	}
	for _, trade := range []string{"拆除", "保護", "水電", "泥作", "防水", "木作", "油漆", "系統櫃", "燈具", "清潔"} {
		if !trades[trade] {
			t.Fatalf("starter catalog lacks trade %s", trade)
		}
	}
	if items[1].Trade != "保護" || items[4].Trade != "拆除" {
		t.Fatalf("starter items should list protection before demolition, got %+v then %+v", items[1], items[4])
	}

	var again store.StarterCatalogResult
	tc.do(http.MethodPost, "/api/catalog/starter", nil, http.StatusOK, &again)
	if again.Added != 0 {
		t.Fatalf("second run added %d, want 0", again.Added)
	}
	tc.anonymous().do(http.MethodPost, "/api/catalog/starter", nil, http.StatusUnauthorized, nil)
}

func TestDeleteUnpricedCatalogKeepsPricedAndUsedItems(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()

	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 3800}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "清潔", Name: "自建未定價", Unit: "式"}, http.StatusCreated, nil)
	var starter store.StarterCatalogResult
	tc.do(http.MethodPost, "/api/catalog/starter", nil, http.StatusOK, &starter)
	tc.caseWithConfirmedQuote(0)

	var result store.DeletedCatalogResult
	tc.do(http.MethodDelete, "/api/catalog/unpriced", nil, http.StatusOK, &result)
	if result.Deleted != starter.Added+1 {
		t.Fatalf("deleted = %d, want %d", result.Deleted, starter.Added+1)
	}
	var items []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?q=", nil, http.StatusOK, &items)
	names := map[string]bool{}
	for _, item := range items {
		names[item.Name] = true
	}
	if len(items) != 2 || !names["平釘天花板"] || !names["全室配線"] {
		t.Fatalf("remaining = %+v, want the priced item and the unpriced item used in a sent quote", items)
	}

	tc.do(http.MethodDelete, "/api/catalog/unpriced", nil, http.StatusOK, &result)
	if result.Deleted != 0 {
		t.Fatalf("second delete removed %d, want 0", result.Deleted)
	}
	tc.anonymous().do(http.MethodDelete, "/api/catalog/unpriced", nil, http.StatusUnauthorized, nil)
}

func TestWholeCatalogHasEveryItemAndWhenItWasLastUsed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for n := range 201 {
		input := store.CatalogInput{Trade: "油漆", Name: fmt.Sprintf("批土 %d", n), Unit: "坪", UnitPrice: 100}
		if _, err := tc.store.CreateCatalogItem(t.Context(), input); err != nil {
			t.Fatal(err)
		}
	}
	tc.caseWithConfirmedQuote(100000)

	var whole, suggested []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?all=true", nil, http.StatusOK, &whole)
	tc.do(http.MethodGet, "/api/catalog?q=", nil, http.StatusOK, &suggested)
	if len(whole) <= 201 || len(suggested) != 200 {
		t.Fatalf("whole = %d, suggested = %d, want every item and the first 200", len(whole), len(suggested))
	}
	for _, item := range whole {
		used := item.LastUsedAt != nil
		if used != (item.UseCount > 0) || used && !item.LastUsedAt.Equal(*tc.clock) {
			t.Fatalf("item = %+v, want the time of the quote only on items it used", item)
		}
	}

	var exported fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &exported)
	if len(exported.Catalog) != len(whole) {
		t.Fatalf("export has %d catalog items, want %d", len(exported.Catalog), len(whole))
	}

	used := whole[0]
	changed := used.CatalogInput
	changed.UnitPrice++
	*tc.clock = tc.clock.Add(time.Hour)
	var edited store.CatalogItem
	tc.do(http.MethodPut, fmt.Sprintf("/api/catalog/%d", used.ID), changed, http.StatusOK, &edited)
	if edited.LastUsedAt == nil || !edited.LastUsedAt.Equal(*used.LastUsedAt) {
		t.Fatalf("editing a price changed the last use: %+v", edited)
	}
}
