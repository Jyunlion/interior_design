package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCopyQuoteWithApprovedChangeOrders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var past store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王先生 浴室翻新"}, http.StatusCreated, &past)
	var confirmed store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", past.ID), nil, http.StatusCreated, &confirmed)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", confirmed.ID), map[string]any{
		"items":    []map[string]any{item("木作", "浴櫃", "組", 1000, 18000), item("油漆", "全室乳膠漆", "坪", 30000, 1200)},
		"terms":    "已確認版的條款",
		"discount": 1000,
	}, http.StatusOK, &confirmed)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", confirmed.ID), nil, http.StatusOK, &confirmed)
	tc.anonymous().do(http.MethodPost, "/api/share/"+confirmed.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	var approved store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", past.ID), map[string]any{
		"title": "加暖風機、取消浴櫃",
		"items": []map[string]any{item("水電", "暖風機", "台", 1000, 12000), item("木作", "浴櫃", "組", -1000, 18000), item("木作", "鞋櫃", "組", -1000, 9000)},
	}, http.StatusCreated, &approved)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", approved.ID), nil, http.StatusOK, &approved)
	tc.anonymous().do(http.MethodPost, "/api/share/"+approved.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	var pending store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", past.ID), map[string]any{
		"title": "還沒同意", "items": []map[string]any{item("木作", "吊櫃", "組", 1000, 9000)},
	}, http.StatusCreated, &pending)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", pending.ID), nil, http.StatusOK, nil)

	var draft store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", past.ID), nil, http.StatusCreated, &draft)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", draft.ID), map[string]any{
		"items": []map[string]any{item("木作", "浴櫃", "組", 1000, 18000), item("油漆", "全室乳膠漆", "坪", 30000, 1200), item("泥作", "草稿才有", "式", 1000, 5000)},
		"terms": "草稿條款",
	}, http.StatusOK, &draft)

	var fresh store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳小姐 新案"}, http.StatusCreated, &fresh)
	var sources []store.QuoteSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources", fresh.ID), nil, http.StatusOK, &sources)
	if len(sources) != 1 || sources[0].QuoteID != draft.ID || sources[0].ApprovedChangeOrders != 1 ||
		sources[0].FinalItemCount != 2 || sources[0].FinalTotal != 36000+12000 {
		t.Fatalf("sources = %+v", sources)
	}

	path := fmt.Sprintf("/api/cases/%d/quotes", fresh.ID)
	tc.do(http.MethodPost, path, map[string]any{"includeApprovedChanges": true}, http.StatusBadRequest, nil)
	var final store.Quote
	tc.do(http.MethodPost, path, map[string]any{"copyFromQuoteId": draft.ID, "includeApprovedChanges": true}, http.StatusCreated, &final)
	if len(final.Items) != 2 || final.Items[0].Name != "全室乳膠漆" || final.Items[1].Name != "暖風機" || final.Items[1].QuantityMilli != 1000 {
		t.Fatalf("final items = %+v", final.Items)
	}
	if final.Discount != 0 || final.Total != 48000 || final.Terms != "已確認版的條款" {
		t.Fatalf("final discount/total/terms = %d/%d/%q", final.Discount, final.Total, final.Terms)
	}

	var other store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林先生 新案"}, http.StatusCreated, &other)
	var original store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", other.ID), map[string]any{"copyFromQuoteId": draft.ID, "includeApprovedChanges": false}, http.StatusCreated, &original)
	if len(original.Items) != 3 || original.Terms != "草稿條款" {
		t.Fatalf("original copy = %+v", original)
	}
}
