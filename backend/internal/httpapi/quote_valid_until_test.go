package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) sentQuote(name string) (int64, store.Quote) {
	tc.t.Helper()
	caseID := tc.newCase(name)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	items := []map[string]any{item("木作", "系統櫃", "式", 1000, 50000)}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	return caseID, quote
}

func (tc *testClient) caseProgressTodos(caseID int64) []clientTodo {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return tc.progressTodos(link.Token)
}

func TestQuoteValidUntilBlocksLateSigning(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.sentQuote("有效期限")
	if quote.ValidUntil != "2026-12-31" || quote.Expired {
		t.Fatalf("sent quote validity = %q expired=%v, want 2026-12-31", quote.ValidUntil, quote.Expired)
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &view)
	if view.Quote.ValidUntil != "2026-12-31" {
		t.Fatalf("client view validity = %q", view.Quote.ValidUntil)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	if quote.ValidUntil != "2026-12-31" {
		t.Fatalf("re-sharing changed validity to %q", quote.ValidUntil)
	}

	*tc.clock = time.Date(2026, 12, 31, 15, 59, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quote.ID), nil, http.StatusOK, &quote)
	if quote.Expired || len(tc.caseProgressTodos(caseID)) != 1 {
		t.Fatalf("quote must stay valid through its last Taipei day: %+v", quote)
	}

	*tc.clock = time.Date(2026, 12, 31, 16, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quote.ID), nil, http.StatusOK, &quote)
	if !quote.Expired {
		t.Fatal("quote must expire the day after its valid-until date")
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &view)
	if !view.Quote.Expired {
		t.Fatal("client view must show the quote as expired")
	}
	var failure errorResponse
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusConflict, &failure)
	if failure.Message != "報價已過期，請聯絡設計師更新" {
		t.Fatalf("expired confirm message = %q", failure.Message)
	}
	if todos := tc.caseProgressTodos(caseID); len(todos) != 1 || todos[0].Kind != todoQuote || !todos[0].Overdue || todos[0].DueOn != "2026-12-31" || todos[0].Token != quote.ShareToken {
		t.Fatalf("progress link must keep the pending quote and mark it as past its date: %+v", todos)
	}
	todos := tc.designerTodos(caseID)
	if len(todos) != 1 || todos[0].Kind != todoQuote || !todos[0].Overdue || todos[0].DueOn != "2026-12-31" {
		t.Fatalf("designer todos must flag the expired quote: %+v", todos)
	}
	if summary := tc.listedCases()[caseID]; summary.OverdueClientTodos != 1 {
		t.Fatalf("home overdue count = %d", summary.OverdueClientTodos)
	}

	path := fmt.Sprintf("/api/quotes/%d/valid-until", quote.ID)
	tc.do(http.MethodPut, path, map[string]string{"validUntil": "2026-12-31"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]string{"validUntil": "2028-01-02"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]string{"validUntil": "明天"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"validUntil": "2027-01-31", "extra": 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]string{"validUntil": "2027-01-31"}, http.StatusOK, &quote)
	if quote.ValidUntil != "2027-01-31" || quote.Expired {
		t.Fatalf("extended quote = %q expired=%v", quote.ValidUntil, quote.Expired)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quote.ID), nil, http.StatusOK, &quote)
	if quote.Status != store.QuoteConfirmed {
		t.Fatalf("status = %s", quote.Status)
	}
	tc.do(http.MethodPut, path, map[string]string{"validUntil": "2027-02-01"}, http.StatusConflict, nil)

	*tc.clock = time.Date(2027, 3, 1, 9, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quote.ID), nil, http.StatusOK, &quote)
	if quote.Expired {
		t.Fatal("a confirmed quote never expires")
	}
}

func TestQuoteWithoutValidUntilNeverExpires(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	tc := env.testClient
	caseID, quote := tc.sentQuote("舊報價")
	if _, err := env.db.Exec(`UPDATE quotes SET valid_until = '' WHERE id = $1`, quote.ID); err != nil {
		t.Fatalf("clear valid until: %v", err)
	}
	*tc.clock = time.Date(2027, 6, 1, 9, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quote.ID), nil, http.StatusOK, &quote)
	if quote.Expired || quote.ValidUntil != "" {
		t.Fatalf("legacy quote = %+v", quote)
	}
	if todos := tc.caseProgressTodos(caseID); len(todos) != 1 {
		t.Fatalf("legacy quote must stay in the client todos: %+v", todos)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
}

func TestWithdrawnQuoteRestartsValidity(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, quote := tc.sentQuote("撤回重送")
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", quote.ID), nil, http.StatusOK, &quote)
	if quote.ValidUntil != "" {
		t.Fatalf("withdrawn quote validity = %q", quote.ValidUntil)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d/valid-until", quote.ID), map[string]string{"validUntil": "2026-12-20"}, http.StatusConflict, nil)
	*tc.clock = tc.clock.Add(10 * 24 * time.Hour)
	tc.login()
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	if quote.ValidUntil != "2027-01-10" {
		t.Fatalf("resent validity = %q, want 2027-01-10", quote.ValidUntil)
	}
}

func TestAcceptedCaseDropsAnExpiredQuoteFromTheProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, _ := tc.sentQuote("驗收後的舊報價")
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	*tc.clock = time.Date(2027, 1, 5, 1, 0, 0, 0, time.UTC)
	tc.login()
	if todos := tc.caseProgressTodos(caseID); len(todos) != 1 || todos[0].Kind == todoQuote {
		t.Fatalf("an accepted case must not ask about an expired quote: %+v", todos)
	}
}
