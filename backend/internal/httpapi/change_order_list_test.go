package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestChangeOrderListMatchesDetail(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	photo := tc.uploadPhoto(caseID)
	var sent store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "改地板", "photoIds": []int64{photo.ID},
		"items": []map[string]any{item("地板", "超耐磨", "坪", 10000, 3000), item("拆除", "舊地板", "坪", 10000, 500)},
	}, http.StatusCreated, &sent)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", sent.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "草稿", "items": []map[string]any{item("油漆", "補漆", "式", 1000, 2000)},
	}, http.StatusCreated, nil)

	var list []store.ChangeOrder
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-orders", caseID), nil, http.StatusOK, &list)
	if len(list) != 3 {
		t.Fatalf("list = %+v", list)
	}
	for _, listed := range list {
		var detail store.ChangeOrder
		tc.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", listed.ID), nil, http.StatusOK, &detail)
		if !reflect.DeepEqual(listed, detail) {
			t.Errorf("listed %+v\nwant   %+v", listed, detail)
		}
	}
	if len(list[1].Items) != 2 || len(list[1].PhotoIDs) != 1 || list[1].ShareToken == "" || list[0].ShareToken != "" {
		t.Fatalf("list details = %+v", list)
	}
}
