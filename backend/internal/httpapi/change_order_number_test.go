package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestAChangeOrderNumberTheClientHasSeenIsNeverReused(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	remove := func(id int64) {
		tc.do(http.MethodDelete, fmt.Sprintf("/api/change-orders/%d", id), nil, http.StatusNoContent, nil)
	}
	step := func(id int64, action string) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/%s", id, action), nil, http.StatusOK, nil)
	}
	expectNumber := func(order store.ChangeOrder, want int64) {
		t.Helper()
		if order.Number != want {
			t.Fatalf("number = %d, want %d", order.Number, want)
		}
	}

	neverSent := tc.draftChangeOrder(caseID, "吊櫃", 1000, 12000)
	expectNumber(neverSent, 1)
	remove(neverSent.ID)

	seen := tc.draftChangeOrder(caseID, "插座", 1000, 3000)
	expectNumber(seen, 1)
	step(seen.ID, "send")
	step(seen.ID, "withdraw")
	remove(seen.ID)

	next := tc.draftChangeOrder(caseID, "地板", 1000, 5000)
	expectNumber(next, 2)
	remove(next.ID)

	milestones := tc.setMilestones(caseID, 100000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)
	if got := tc.billingPreview(caseID, url.Values{"amount": {"5000"}, "title": {"地板"}}); got != "merged=false new=true [{2 追加 #2 地板}]" {
		t.Fatalf("preview = %s", got)
	}
	expectNumber(tc.draftChangeOrder(caseID, "地板", 1000, 5000), 2)

	expectNumber(tc.draftChangeOrder(tc.caseWithConfirmedQuote(50000), "別案", 1000, 5000), 1)
}
