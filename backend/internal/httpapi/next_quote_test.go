package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestNextQuoteTermsAreWhatANewCaseStartsWith(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	next := func() store.NextQuoteTerms {
		t.Helper()
		var terms store.NextQuoteTerms
		tc.do(http.MethodGet, "/api/studio/next-quote", nil, http.StatusOK, &terms)
		return terms
	}
	firstQuote := func(name string) store.Quote {
		t.Helper()
		var quote store.Quote
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", tc.newCase(name)), nil, http.StatusCreated, &quote)
		return quote
	}

	if got := next(); got.Terms != domain.DefaultQuoteTerms || got.From != nil {
		t.Fatalf("before any quote = %+v", got)
	}

	tc.createSample()
	if got := next(); got.From != nil {
		t.Fatalf("the sample case became the source: %+v", got.From)
	}

	written := firstQuote("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", written.ID), map[string]any{"items": []any{}, "terms": "報價有效期限 30 天，保固一年", "discount": 0, "taxRate": 0}, http.StatusOK, nil)
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"quoteValidDays": 14}, http.StatusOK, nil)

	got := next()
	if got.Terms != "報價有效期限 14 天，保固一年" || got.From == nil || got.From.QuoteID != written.ID || got.From.CaseName != "林宅" || got.From.Status != store.QuoteDraft {
		t.Fatalf("after writing terms = %+v from %+v", got, got.From)
	}
	if started := firstQuote("陳宅"); started.Terms != got.Terms {
		t.Fatalf("the new quote started with %q, the studio page promised %q", started.Terms, got.Terms)
	}
}
