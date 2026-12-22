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
	var before store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &before)
	if before.Summary.QuoteOpened {
		t.Fatal("quote marked opened before the client opened it")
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
	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &after)
	if !after.Summary.QuoteOpened || after.Summary.ChangeOpened {
		t.Fatalf("summary: %+v", after.Summary)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.Summary.QuoteOpened {
		t.Fatal("progress link exposes read tracking")
	}

	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	var confirmed store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &confirmed)
	if confirmed.Summary.QuoteOpened {
		t.Fatal("confirmed quote still counted as opened and waiting")
	}
}
