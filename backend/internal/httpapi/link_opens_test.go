package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientOpensAreRecordedButDesignerPreviewsAreNot(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "已讀測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("木作", "櫃子", "尺", 1000, 5000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	linkOpensPath := fmt.Sprintf("/api/cases/%d/link-opens", c.ID)

	tc.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, nil)
	var opens []store.LinkOpen
	tc.do(http.MethodGet, linkOpensPath, nil, http.StatusOK, &opens)
	if len(opens) != 0 {
		t.Fatalf("designer preview recorded: %+v", opens)
	}

	client := tc.anonymous()
	client.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(store.LinkVisitWindow)
	client.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, nil)
	client.do(http.MethodGet, linkOpensPath, nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, linkOpensPath, nil, http.StatusOK, &opens)
	if len(opens) != 1 || opens[0].Kind != store.ShareQuote || opens[0].TargetID != quote.ID || opens[0].OpenCount != 2 || opens[0].FirstOpenedAt.IsZero() {
		t.Fatalf("opens: %+v", opens)
	}
}
