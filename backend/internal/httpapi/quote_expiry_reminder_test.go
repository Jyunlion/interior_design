package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestStudioQuoteValidDaysSetting(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var studio store.Studio
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &studio)
	if studio.QuoteValidDays != 30 {
		t.Fatalf("default quote valid days = %d, want 30", studio.QuoteValidDays)
	}
	var failure errorResponse
	for _, days := range []int{6, 91, -1} {
		tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光", QuoteValidDays: days}, http.StatusBadRequest, &failure)
		if failure.Message != "報價有效天數請填 7 到 90 之間的整數" {
			t.Fatalf("days %d message = %q", days, failure.Message)
		}
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光"}, http.StatusOK, &studio)
	if studio.QuoteValidDays != 30 {
		t.Fatalf("missing quote valid days saved as %d, want 30", studio.QuoteValidDays)
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光", QuoteValidDays: 14}, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/studio", nil, http.StatusOK, &studio)
	if studio.QuoteValidDays != 14 {
		t.Fatalf("saved quote valid days = %d, want 14", studio.QuoteValidDays)
	}
}

func TestQuoteValidDaysDriveNewQuotesOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, before := tc.sentQuote("設定前")
	if !strings.Contains(before.Terms, "報價有效期限 30 天") || before.ValidUntil != "2026-12-31" {
		t.Fatalf("quote before setting = terms %q valid %q", before.Terms, before.ValidUntil)
	}

	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光", QuoteValidDays: 14}, http.StatusOK, nil)
	_, after := tc.sentQuote("設定後")
	if after.Terms != domain.WithQuoteValidDays(domain.DefaultQuoteTerms, 14) || !strings.Contains(after.Terms, "報價有效期限 14 天") {
		t.Fatalf("new quote terms = %q", after.Terms)
	}
	if after.ValidUntil != "2026-12-15" {
		t.Fatalf("new quote valid until = %q, want 2026-12-15", after.ValidUntil)
	}

	var unchanged store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", before.ID), nil, http.StatusOK, &unchanged)
	if unchanged.Terms != before.Terms || unchanged.ValidUntil != "2026-12-31" {
		t.Fatalf("existing quote changed: terms %q valid %q", unchanged.Terms, unchanged.ValidUntil)
	}
}

func TestWithQuoteValidDaysKeepsOtherTerms(t *testing.T) {
	t.Parallel()
	custom := "1. 報價有效期限 45 天。\n2. 訂金 30 天內付清。"
	if got := domain.WithQuoteValidDays(custom, 20); got != "1. 報價有效期限 20 天。\n2. 訂金 30 天內付清。" {
		t.Fatalf("rewritten terms = %q", got)
	}
	if got := domain.WithQuoteValidDays("自訂條款", 20); got != "自訂條款" {
		t.Fatalf("terms without the validity line changed to %q", got)
	}
}

func TestCaseSummaryFlagsQuoteExpiringSoon(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.sentQuote("快到期")
	if days := tc.caseSummary(caseID).QuoteExpiresInDays; days != nil {
		t.Fatalf("a quote valid for 30 days is not expiring: %d", *days)
	}
	path := fmt.Sprintf("/api/quotes/%d/valid-until", quote.ID)
	cases := []struct {
		validUntil string
		want       *int
	}{
		{"2026-12-05", nil},
		{"2026-12-04", intPointer(3)},
		{"2026-12-01", intPointer(0)},
	}
	for _, c := range cases {
		tc.do(http.MethodPut, path, map[string]string{"validUntil": c.validUntil}, http.StatusOK, nil)
		got := tc.listedCases()[caseID].QuoteExpiresInDays
		if (got == nil) != (c.want == nil) || (got != nil && *got != *c.want) {
			t.Fatalf("valid until %s: expires in %v, want %v", c.validUntil, got, c.want)
		}
	}

	*tc.clock = time.Date(2026, 12, 1, 16, 0, 0, 0, time.UTC)
	tc.login()
	summary := tc.caseSummary(caseID)
	if summary.QuoteExpiresInDays != nil || summary.OverdueClientTodos != 1 {
		t.Fatalf("an expired quote is overdue, not expiring: %+v", summary)
	}

	tc.do(http.MethodPut, path, map[string]string{"validUntil": "2026-12-03"}, http.StatusOK, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	if days := tc.caseSummary(caseID).QuoteExpiresInDays; days != nil {
		t.Fatalf("a confirmed quote is not expiring: %d", *days)
	}
}

func intPointer(value int) *int {
	return &value
}
