package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSendRecordsDocumentDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "日期測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{item("木作", "天花板", "坪", 1000, 3800)}}, http.StatusOK, &quote)
	if quote.SentAt != nil {
		t.Fatalf("draft sentAt = %v, want nil", quote.SentAt)
	}

	*tc.clock = tc.clock.Add(48 * time.Hour)
	firstSend := *tc.clock
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	if quote.SentAt == nil || !quote.SentAt.Equal(firstSend) {
		t.Fatalf("sentAt = %v, want %v", quote.SentAt, firstSend)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	if !quote.SentAt.Equal(firstSend) {
		t.Errorf("sending again changed sentAt to %v", quote.SentAt)
	}
	tc.do(http.MethodPost, path+"/withdraw", nil, http.StatusOK, &quote)
	*tc.clock = tc.clock.Add(24 * time.Hour)
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	if !quote.SentAt.Equal(*tc.clock) {
		t.Errorf("resend after withdraw sentAt = %v, want %v", quote.SentAt, *tc.clock)
	}

	order := tc.approvedChangeOrder(c.ID, "加做書櫃", 1000, 12000)
	if order.SentAt == nil {
		t.Errorf("change order sentAt missing: %+v", order)
	}
}

func TestCaseSummaryCountsDaysAQuoteWaits(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "追蹤報價"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{item("木作", "天花板", "坪", 1000, 3800)}}, http.StatusOK, &quote)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &c)
	if c.Summary.QuoteWaitingDays != nil {
		t.Fatalf("draft quote waiting days = %d, want nil", *c.Summary.QuoteWaitingDays)
	}
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	*tc.clock = tc.clock.Add(3*24*time.Hour + time.Hour)
	tc.login()
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &c)
	if c.Summary.QuoteWaitingDays == nil || *c.Summary.QuoteWaitingDays != 3 {
		t.Fatalf("waiting days = %v, want 3", c.Summary.QuoteWaitingDays)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &c)
	if c.Summary.QuoteWaitingDays != nil {
		t.Errorf("confirmed quote waiting days = %d, want nil", *c.Summary.QuoteWaitingDays)
	}
}

func TestCaseSummaryCountsDaysAChangeOrderWaits(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "加做書櫃", "items": []map[string]any{item("木作", "書櫃", "式", 1000, 12000)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	*tc.clock = tc.clock.Add(4 * 24 * time.Hour)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.Summary.ChangeWaitingDays == nil || *c.Summary.ChangeWaitingDays != 4 {
		t.Fatalf("change waiting days = %v, want 4", c.Summary.ChangeWaitingDays)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.Summary.ChangeWaitingDays != nil {
		t.Errorf("approved change waiting days = %d, want nil", *c.Summary.ChangeWaitingDays)
	}
}
