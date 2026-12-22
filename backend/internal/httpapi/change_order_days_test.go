package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestApprovedChangeOrderExtendsFinishDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "工期追加", "finishOn": "2027-01-31", "offWeekdays": []int{}, "workOnHolidays": true}, http.StatusCreated, &c)
	ordersPath := fmt.Sprintf("/api/cases/%d/change-orders", c.ID)
	newOrder := func(title string, days int) store.ChangeOrder {
		var order store.ChangeOrder
		tc.do(http.MethodPost, ordersPath, map[string]any{
			"title": title, "extraDays": days, "items": []map[string]any{item("泥作", "追加壁磚", "坪", 2000, 4500)},
		}, http.StatusCreated, &order)
		tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
		return order
	}
	tc.do(http.MethodPost, ordersPath, map[string]any{"title": "太久", "extraDays": 400, "items": []map[string]any{}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, ordersPath, map[string]any{"title": "負的", "extraDays": -1, "items": []map[string]any{}}, http.StatusBadRequest, nil)

	client := tc.anonymous()
	rejected := newOrder("不做的", 5)
	if rejected.ExtraDays != 5 {
		t.Fatalf("extra days not saved: %+v", rejected)
	}
	client.do(http.MethodPost, "/api/share/"+rejected.ShareToken+"/reject", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	approved := newOrder("衛浴追加壁磚", 7)
	client.do(http.MethodPost, "/api/share/"+approved.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)

	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &after)
	if after.FinishOn != "2027-02-07" {
		t.Fatalf("finish on = %q, want 2027-02-07", after.FinishOn)
	}
	var changes []store.FinishChange
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/finish-changes", c.ID), nil, http.StatusOK, &changes)
	if len(changes) != 1 || changes[0].FromOn != "2027-01-31" || changes[0].ToOn != "2027-02-07" || changes[0].Reason != "變更單 #2 衛浴追加壁磚：業主同意工期增加 7 天" {
		t.Fatalf("finish changes: %+v", changes)
	}
}

func TestChangeOrderDaysWithoutFinishDateChangeNothing(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "沒填完工日"}, http.StatusCreated, &c)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{"title": "追加", "extraDays": 3, "items": []map[string]any{item("木作", "層板", "片", 1000, 800)}}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &after)
	if after.FinishOn != "" {
		t.Fatalf("finish on = %q", after.FinishOn)
	}
}
