package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseWithArea(name string, areaPing float64) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name, "areaPing": areaPing}, http.StatusCreated, &c)
	return c.ID
}

func (tc *testClient) copiedQuote(caseID, fromQuoteID int64) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), createQuoteRequest{CopyFromQuoteID: fromQuoteID}, http.StatusCreated, &quote)
	return quote
}

func TestCopiedQuoteKeepsSourceAreaUntilDismissed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	past := tc.caseWithArea("林小姐 30 坪", 30)
	source := tc.confirmedQuoteVersion(past,
		item("木作", "平釘天花板", "坪", 30000, 3800),
		item("水電", "插座", "個", 4000, 1500),
	)
	fresh := tc.caseWithArea("陳先生 20 坪", 20)
	copied := tc.copiedQuote(fresh, source.ID)
	check := copied.AreaCheck
	if check == nil || check.SourcePing != 30 || len(check.Items) != 2 {
		t.Fatalf("area check = %+v", check)
	}
	if got := check.Items[0]; got != (store.AreaCheckItem{Trade: "木作", Name: "平釘天花板", Unit: "坪", QuantityMilli: 30000}) {
		t.Fatalf("first area check item = %+v", got)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", copied.ID), map[string]any{"items": []map[string]any{
		item("木作", "平釘天花板", "坪", 20000, 3800),
	}}, http.StatusOK, &copied)
	var reopened store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", copied.ID), nil, http.StatusOK, &reopened)
	if reopened.AreaCheck == nil || reopened.AreaCheck.Items[0].QuantityMilli != 30000 {
		t.Fatalf("area check after save = %+v", reopened.AreaCheck)
	}

	var dismissed store.Quote
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d/area-check", copied.ID), nil, http.StatusOK, &dismissed)
	if dismissed.AreaCheck != nil {
		t.Fatalf("dismissed area check = %+v", dismissed.AreaCheck)
	}
	var afterDismiss store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", copied.ID), nil, http.StatusOK, &afterDismiss)
	if afterDismiss.AreaCheck != nil {
		t.Fatalf("area check came back = %+v", afterDismiss.AreaCheck)
	}
	tc.do(http.MethodDelete, "/api/quotes/99999/area-check", nil, http.StatusNotFound, nil)
}

func TestQuoteWithoutPastCaseAreaHasNoAreaCheck(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	noArea := tc.newCase("沒填坪數的舊案")
	source := tc.confirmedQuoteVersion(noArea, item("木作", "平釘天花板", "坪", 30000, 3800))
	copied := tc.copiedQuote(tc.caseWithArea("新案", 20), source.ID)
	if copied.AreaCheck != nil {
		t.Fatalf("copy from a case without area = %+v", copied.AreaCheck)
	}
	next := tc.draftQuoteVersion(tc.caseWithArea("自己做的報價", 20), item("油漆", "乳膠漆", "坪", 20000, 1200))
	if next.AreaCheck != nil {
		t.Fatalf("own quote = %+v", next.AreaCheck)
	}
}

func TestShareLinksHideQuoteAreaCheck(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	source := tc.confirmedQuoteVersion(tc.caseWithArea("舊案", 30), item("木作", "平釘天花板", "坪", 30000, 3800))
	fresh := tc.caseWithArea("新案", 20)
	copied := tc.copiedQuote(fresh, source.ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", copied.ID), nil, http.StatusOK, &copied)
	var designerView store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", copied.ID), nil, http.StatusOK, &designerView)
	if designerView.AreaCheck == nil {
		t.Fatal("designer should still see the area check on the sent quote")
	}

	client := tc.anonymous()
	_, body := client.fetch("/api/share/" + copied.ShareToken)
	raw := string(body)
	if strings.Contains(raw, "areaCheck") || strings.Contains(raw, "sourcePing") {
		t.Fatalf("quote share link leaks the area check: %s", raw)
	}
	client.do(http.MethodPost, "/api/share/"+copied.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", fresh), nil, http.StatusOK, &progress)
	_, body = client.fetch("/api/share/" + progress.Token)
	raw = string(body)
	if !strings.Contains(raw, "平釘天花板") || strings.Contains(raw, "areaCheck") || strings.Contains(raw, "sourcePing") {
		t.Fatalf("progress link leaks the area check or misses the quote: %s", raw)
	}
}
