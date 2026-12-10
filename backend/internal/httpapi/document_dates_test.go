package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSendRecordsDocumentDate(t *testing.T) {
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
