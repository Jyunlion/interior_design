package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestQuoteTermsCarryForwardAndLockOnConfirm(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var first store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "第一案"}, http.StatusCreated, &first)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", first.ID), nil, http.StatusCreated, &quote)
	if quote.Terms != domain.DefaultQuoteTerms {
		t.Fatalf("first quote terms = %q", quote.Terms)
	}
	items := []map[string]any{item("木作", "天花板", "坪", 1000, 3800)}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items, "terms": "  含稅價，有效 14 天  "}, http.StatusOK, &quote)
	if quote.Terms != "含稅價，有效 14 天" {
		t.Fatalf("saved terms = %q", quote.Terms)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusOK, &quote)
	if quote.Terms != "含稅價，有效 14 天" {
		t.Fatalf("omitting terms should keep them: %q", quote.Terms)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items, "terms": strings.Repeat("字", 2001)}, http.StatusBadRequest, nil)

	var second store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "第二案"}, http.StatusCreated, &second)
	var next store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", second.ID), nil, http.StatusCreated, &next)
	if next.Terms != "含稅價，有效 14 天" {
		t.Fatalf("new case should start from the latest terms: %q", next.Terms)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &view)
	if view.Quote == nil || view.Quote.Terms != "含稅價，有效 14 天" {
		t.Fatalf("client should see terms: %+v", view.Quote)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items, "terms": "改掉"}, http.StatusConflict, nil)
	var revision store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", first.ID), nil, http.StatusCreated, &revision)
	if revision.Terms != "含稅價，有效 14 天" {
		t.Fatalf("new version should copy terms: %q", revision.Terms)
	}
}
