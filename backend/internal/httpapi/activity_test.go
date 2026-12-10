package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestRecentClientActivity(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	*tc.clock = tc.clock.Add(time.Hour)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	*tc.clock = tc.clock.Add(time.Hour)
	var rejected store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "全熱交換器", "items": []map[string]any{item("空調", "全熱交換器", "台", 1000, 50000)},
	}, http.StatusCreated, &rejected)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", rejected.ID), nil, http.StatusOK, &rejected)
	tc.anonymous().do(http.MethodPost, "/api/share/"+rejected.ShareToken+"/reject", map[string]string{"name": "業主", "reason": "預算不足"}, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Hour)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	got := []string{}
	for _, activity := range activities {
		got = append(got, string(activity.Kind)+":"+activity.Title+":"+activity.Detail)
	}
	want := "[case_accepted:驗收: change_order_rejected:#2 全熱交換器:預算不足 change_order_approved:#1 加做書櫃: quote_confirmed:第 1 版報價:]"
	if fmt.Sprint(got) != want {
		t.Fatalf("activity = %v", got)
	}

	*tc.clock = tc.clock.Add(15 * 24 * time.Hour)
	tc.login()
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 0 {
		t.Fatalf("old activity should drop off: %+v", activities)
	}
}
