package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestChangeOrderReplyDeadline(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "回覆期限"}, http.StatusCreated, &c)
	ordersPath := fmt.Sprintf("/api/cases/%d/change-orders", c.ID)
	items := []map[string]any{item("水電", "追加插座", "組", 2000, 1500)}
	tc.do(http.MethodPost, ordersPath, map[string]any{"title": "太久", "replyDays": 31, "items": items}, http.StatusBadRequest, nil)

	var order store.ChangeOrder
	tc.do(http.MethodPost, ordersPath, map[string]any{"title": "追加插座", "replyDays": 3, "items": items}, http.StatusCreated, &order)
	if order.ReplyDays != 3 || order.ReplyBy != "" {
		t.Fatalf("draft: %+v", order)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	if order.ReplyBy != "2026-12-04" {
		t.Fatalf("reply by = %q, want 2026-12-04", order.ReplyBy)
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+order.ShareToken, nil, http.StatusOK, &view)
	if view.ChangeOrder.ReplyBy != "2026-12-04" {
		t.Fatalf("client view reply by: %+v", view.ChangeOrder)
	}

	summary := func() store.CaseSummary {
		var got store.CaseWithSummary
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &got)
		return got.Summary
	}
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	if got := summary().ChangeReplyOverdue; got != 0 {
		t.Fatalf("overdue on the deadline day = %d", got)
	}
	*tc.clock = tc.clock.Add(24 * time.Hour)
	if got := summary().ChangeReplyOverdue; got != 1 {
		t.Fatalf("overdue after the deadline = %d", got)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	if got := summary().ChangeReplyOverdue; got != 0 {
		t.Fatalf("overdue after approval = %d", got)
	}
}
