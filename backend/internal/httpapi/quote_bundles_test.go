package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func bathroomItems() []domain.LineItem {
	return []domain.LineItem{
		{Trade: "拆除", Name: "浴室拆除", Unit: "式", QuantityMilli: 1000, UnitPrice: 18000, UnitCost: 12000},
		{Trade: "泥作", Name: "壁磚", Unit: "坪", QuantityMilli: 8500, UnitPrice: 4200, BrandModel: "冠軍 30x60", Note: "含磁磚"},
		{Trade: "水電", Name: "馬桶安裝", Unit: "組", QuantityMilli: 1000, UnitPrice: 2500},
	}
}

func TestQuoteBundlesCreateRenameDelete(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/quote-bundles", nil, http.StatusUnauthorized, nil)
	tc.login()

	var bundles []store.QuoteBundle
	tc.do(http.MethodGet, "/api/quote-bundles", nil, http.StatusOK, &bundles)
	if len(bundles) != 0 {
		t.Fatalf("bundles = %+v", bundles)
	}

	var bundle store.QuoteBundle
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "  浴室  翻新 ", Items: bathroomItems()}, http.StatusCreated, &bundle)
	if bundle.ID == 0 || bundle.Name != "浴室 翻新" || len(bundle.Items) != 3 || bundle.Items[1].Name != "壁磚" || bundle.Items[1].QuantityMilli != 8500 {
		t.Fatalf("bundle = %+v", bundle)
	}
	if bundle.Total != 18000+35700+2500 || bundle.Items[0].UnitCost != 12000 || bundle.Items[1].BrandModel != "冠軍 30x60" || bundle.Items[1].Note != "含磁磚" {
		t.Fatalf("bundle snapshot = %+v", bundle)
	}

	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "浴室 翻新", Items: bathroomItems()}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: " ", Items: bathroomItems()}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "空的"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: strings.Repeat("長", 31), Items: bathroomItems()}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "減項", Items: []domain.LineItem{{Name: "拆除", Unit: "式", QuantityMilli: -1000}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/quote-bundles", map[string]any{"name": "x", "items": bathroomItems(), "extra": 1}, http.StatusBadRequest, nil)
	tooMany := make([]domain.LineItem, 61)
	for i := range tooMany {
		tooMany[i] = domain.LineItem{Name: fmt.Sprintf("項目 %d", i), Unit: "式", QuantityMilli: 1000}
	}
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "太多", Items: tooMany}, http.StatusBadRequest, nil)

	var other store.QuoteBundle
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "廚房", Items: bathroomItems()[:1]}, http.StatusCreated, &other)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quote-bundles/%d", other.ID), store.QuoteBundleNameInput{Name: "浴室 翻新"}, http.StatusBadRequest, nil)
	var renamed store.QuoteBundle
	tc.do(http.MethodPut, fmt.Sprintf("/api/quote-bundles/%d", bundle.ID), store.QuoteBundleNameInput{Name: "浴室翻新"}, http.StatusOK, &renamed)
	if renamed.Name != "浴室翻新" || len(renamed.Items) != 3 {
		t.Fatalf("renamed = %+v", renamed)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quote-bundles/%d", bundle.ID), store.QuoteBundleNameInput{Name: "浴室翻新"}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/quote-bundles/9999", store.QuoteBundleNameInput{Name: "不存在"}, http.StatusNotFound, nil)

	tc.do(http.MethodGet, "/api/quote-bundles", nil, http.StatusOK, &bundles)
	if len(bundles) != 2 || bundles[0].ID != bundle.ID || bundles[1].ID != other.ID {
		t.Fatalf("bundles = %+v", bundles)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/quote-bundles/%d", other.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quote-bundles/%d", other.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, "/api/quote-bundles", nil, http.StatusOK, &bundles)
	if len(bundles) != 1 {
		t.Fatalf("after delete = %+v", bundles)
	}
}

func TestQuoteBundlesLimitCount(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for i := range 50 {
		tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: fmt.Sprintf("套組 %d", i), Items: bathroomItems()[:1]}, http.StatusCreated, nil)
	}
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "第 51 組", Items: bathroomItems()[:1]}, http.StatusBadRequest, nil)
}

func TestQuoteBundleItemsUseLatestCatalogPrice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var bundle store.QuoteBundle
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "浴室翻新", Items: bathroomItems()}, http.StatusCreated, &bundle)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "泥作", Name: "壁磚", Unit: "坪", UnitPrice: 4500, BrandModel: "冠軍 30x60", UnitCost: 3000}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "水電", Name: "馬桶安裝", Unit: "組", UnitPrice: 2500}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "拆除", Name: "浴室拆除", Unit: "式", UnitPrice: 30000, BrandModel: "大坪數"}, http.StatusCreated, nil)

	var expanded store.QuoteBundleItems
	tc.do(http.MethodGet, fmt.Sprintf("/api/quote-bundles/%d/items", bundle.ID), nil, http.StatusOK, &expanded)
	if expanded.Refreshed != 1 || len(expanded.Items) != 3 {
		t.Fatalf("expanded = %+v", expanded)
	}
	if expanded.Items[0].UnitPrice != 18000 || expanded.Items[0].UnitCost != 12000 {
		t.Fatalf("different brand/model must keep snapshot price: %+v", expanded.Items[0])
	}
	if expanded.Items[1].UnitPrice != 4500 || expanded.Items[1].UnitCost != 3000 || expanded.Items[1].QuantityMilli != 8500 || expanded.Items[1].Note != "含磁磚" {
		t.Fatalf("catalog price should win: %+v", expanded.Items[1])
	}
	if expanded.Items[2].UnitPrice != 2500 {
		t.Fatalf("unchanged price = %+v", expanded.Items[2])
	}

	var stored []store.QuoteBundle
	tc.do(http.MethodGet, "/api/quote-bundles", nil, http.StatusOK, &stored)
	if stored[0].Items[1].UnitPrice != 4200 {
		t.Fatalf("snapshot must not change: %+v", stored[0].Items[1])
	}
	tc.do(http.MethodGet, "/api/quote-bundles/9999/items", nil, http.StatusNotFound, nil)
}

func TestExportAllIncludesQuoteBundles(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "浴室翻新", Items: bathroomItems()}, http.StatusCreated, nil)
	response, err := tc.client.Get(tc.server.URL + "/api/export")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	var export fullExport
	if err := json.NewDecoder(response.Body).Decode(&export); err != nil {
		t.Fatal(err)
	}
	if len(export.QuoteBundles) != 1 || export.QuoteBundles[0].Name != "浴室翻新" || len(export.QuoteBundles[0].Items) != 3 {
		t.Fatalf("export bundles = %+v", export.QuoteBundles)
	}
}
