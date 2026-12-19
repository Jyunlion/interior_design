package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestProgressLinkShowsConfirmedQuoteWithoutCosts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	signature, _ := signaturePNG(t)
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)

	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	costly := item("水電", "全室配線", "式", 1000, 80000)
	costly["unitCost"] = 50000
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{costly}, "terms": "保固一年"}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)

	client := tc.anonymous()
	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.Quote != nil {
		t.Fatalf("unconfirmed quote shown: %+v", view.Progress.Quote)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/signatures/quote/%d", progress.Token, quote.ID), nil, http.StatusNotFound, nil)

	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "林先生", "signature": signature}, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	shown := view.Progress.Quote
	if shown == nil || shown.ID != quote.ID || shown.Total != 80000 || shown.Terms != "保固一年" || shown.ConfirmedBy != "林先生" || !shown.Signed {
		t.Fatalf("quote = %+v", shown)
	}
	if shown.ShareToken != "" || len(shown.Items) != 1 || shown.Items[0].UnitCost != 0 {
		t.Fatalf("quote leaks designer fields: token %q items %+v", shown.ShareToken, shown.Items)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/signatures/quote/%d", progress.Token, quote.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/signatures/acceptance/%d", progress.Token, c.ID), nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/signatures/quote/%d", quote.ShareToken, quote.ID), nil, http.StatusNotFound, nil)

	var other store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "別人家"}, http.StatusCreated, &other)
	var otherLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", other.ID), nil, http.StatusOK, &otherLink)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/signatures/quote/%d", otherLink.Token, quote.ID), nil, http.StatusNotFound, nil)
}

func TestProgressLinkServesChangeOrderPhotosAndSignatures(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	signature, _ := signaturePNG(t)
	caseID := tc.caseWithConfirmedQuote(500000)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	photo := tc.uploadPhoto(caseID)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "加做書櫃", "items": []map[string]any{item("木作", "書櫃", "式", 1000, 30000)}, "photoIds": []int64{photo.ID},
	}, http.StatusCreated, &order)

	client := tc.anonymous()
	photoPath := fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, photo.ID)
	signaturePath := fmt.Sprintf("/api/share/%s/signatures/change_order/%d", progress.Token, order.ID)
	client.do(http.MethodGet, photoPath, nil, http.StatusNotFound, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	client.do(http.MethodGet, photoPath, nil, http.StatusOK, nil)
	client.do(http.MethodGet, signaturePath, nil, http.StatusNotFound, nil)

	client.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主", "signature": signature}, http.StatusOK, nil)
	client.do(http.MethodGet, signaturePath, nil, http.StatusOK, nil)

	var other store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "別人家"}, http.StatusCreated, &other)
	var otherLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", other.ID), nil, http.StatusOK, &otherLink)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", otherLink.Token, photo.ID), nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/signatures/change_order/%d", otherLink.Token, order.ID), nil, http.StatusNotFound, nil)
}
