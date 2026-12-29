package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientRequestBecomesChangeOrderDraft(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "調整測試"}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	requestsPath := "/api/share/" + progress.Token + "/requests"

	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if !view.Progress.CanRequest || view.Progress.CanRepair || len(view.Progress.Requests) != 0 {
		t.Fatalf("before construction ends: canRequest=%v canRepair=%v", view.Progress.CanRequest, view.Progress.CanRepair)
	}
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/repairs", map[string]any{"description": "漏水", "name": "王先生"}, http.StatusConflict, nil)

	var uploaded struct{ ID int64 }
	client.uploadPhotoTo("/api/share/"+progress.Token+"/photos", http.StatusCreated, &uploaded)
	designerPhoto := tc.uploadPhoto(c.ID)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": " ", "name": "王太太"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": strings.Repeat("長", 501), "name": "王太太"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "加插座", "name": "王太太", "photoIds": []int64{designerPhoto.ID}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "加插座", "name": "王太太", "photoIds": []int64{1, 2, 3, 4, 5, 6}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "加插座", "name": "王太太", "cost": 1}, http.StatusBadRequest, nil)

	client.do(http.MethodPost, requestsPath, map[string]any{
		"location": "主臥", "description": "床頭兩側各加一組插座", "name": "王太太", "photoIds": []int64{uploaded.ID},
	}, http.StatusCreated, &view)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "玄關鞋櫃想改成到頂", "name": "王太太"}, http.StatusCreated, &view)
	if len(view.Progress.Requests) != 2 || view.Progress.Requests[0].Status != store.ClientRequestReceived {
		t.Fatalf("progress requests: %+v", view.Progress.Requests)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, uploaded.ID), nil, http.StatusOK, nil)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "再用一次", "name": "王太太", "photoIds": []int64{uploaded.ID}}, http.StatusBadRequest, nil)

	var summary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &summary)
	if summary.Summary.OpenClientRequests != 2 {
		t.Fatalf("open client requests = %d", summary.Summary.OpenClientRequests)
	}
	if view.Progress.Summary.OpenClientRequests != 0 {
		t.Fatal("share summary leaks designer counters")
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	found := false
	for _, entry := range activity {
		found = found || (entry.Kind == store.ActivityClientRequest && entry.Title == "提問或調整：主臥" && entry.By == "王太太")
	}
	if !found {
		t.Fatalf("activity: %+v", activity)
	}

	var requests []store.ClientRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", c.ID), nil, http.StatusOK, &requests)
	if len(requests) != 2 {
		t.Fatalf("designer requests: %+v", requests)
	}
	socket, shoe := requests[1], requests[0]
	if socket.Location != "主臥" || len(socket.PhotoIDs) != 1 {
		t.Fatalf("socket request: %+v", socket)
	}
	client.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", socket.ID), nil, http.StatusUnauthorized, nil)

	var converted store.ClientRequest
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", socket.ID), nil, http.StatusOK, &converted)
	if converted.Status != store.ClientRequestConverted || converted.ChangeOrderID == nil || converted.ResolvedAt == nil {
		t.Fatalf("converted: %+v", converted)
	}
	var order store.ChangeOrder
	tc.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID), nil, http.StatusOK, &order)
	if order.Status != store.ChangeOrderDraft || order.Title != "主臥" || !strings.Contains(order.Reason, "床頭兩側各加一組插座") ||
		!strings.Contains(order.Reason, "王太太") || len(order.PhotoIDs) != 1 || order.PhotoIDs[0] != uploaded.ID || len(order.Items) != 0 {
		t.Fatalf("draft change order: %+v", order)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", socket.ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", socket.ID), map[string]string{"reply": "不做"}, http.StatusConflict, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", shoe.ID), map[string]string{"reply": " "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", shoe.ID), map[string]string{"reply": strings.Repeat("長", 201)}, http.StatusBadRequest, nil)
	var declined store.ClientRequest
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", shoe.ID), map[string]string{"reply": "樑下高度不夠，見面再討論"}, http.StatusOK, &declined)
	if declined.Status != store.ClientRequestDeclined || declined.Reply != "樑下高度不夠，見面再討論" || declined.ChangeOrderID != nil {
		t.Fatalf("declined: %+v", declined)
	}
	tc.do(http.MethodPost, "/api/client-requests/999999/convert", nil, http.StatusNotFound, nil)

	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if len(view.Progress.ChangeOrders) != 0 {
		t.Fatal("draft change order shown to client")
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusBadRequest, nil)
	order.Items = nil
	tc.do(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", order.ID), map[string]any{
		"title": order.Title, "reason": order.Reason, "items": []map[string]any{item("水電", "插座", "組", 2000, 1500)}, "photoIds": order.PhotoIDs,
	}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if len(view.Progress.ChangeOrders) != 1 || view.Progress.ChangeOrders[0].ShareToken == "" || len(view.Progress.Requests) != 2 {
		t.Fatalf("after send: %+v", view.Progress)
	}
	var handled store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &handled)
	if handled.Summary.OpenClientRequests != 0 {
		t.Fatalf("open client requests after handling = %d", handled.Summary.OpenClientRequests)
	}

	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.CanRequest || !view.Progress.CanRepair {
		t.Fatal("requests still allowed after acceptance")
	}
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "加插座", "name": "王太太"}, http.StatusConflict, nil)

	var backup fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &backup)
	if len(backup.Cases[0].ClientRequests) != 2 {
		t.Fatalf("exported client requests: %+v", backup.Cases[0].ClientRequests)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusNoContent, nil)
}

func TestDeclinedClientRequestCanBeReopened(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "改回測試"}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	requestsPath := "/api/share/" + progress.Token + "/requests"
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "加插座", "name": "王太太"}, http.StatusCreated, nil)
	client.do(http.MethodPost, requestsPath, map[string]any{"description": "改櫃子", "name": "王太太"}, http.StatusCreated, nil)
	var requests []store.ClientRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", c.ID), nil, http.StatusOK, &requests)
	cabinet, socket := requests[0], requests[1]

	reopenPath := fmt.Sprintf("/api/client-requests/%d/reopen", socket.ID)
	tc.do(http.MethodPost, reopenPath, nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", socket.ID), map[string]string{"reply": "不做"}, http.StatusOK, nil)
	handled := func() map[string]bool {
		t.Helper()
		var activities []store.Activity
		tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
		byDetail := map[string]bool{}
		for _, activity := range activities {
			byDetail[activity.Detail] = activity.Handled
		}
		return byDetail
	}
	if got := handled(); !got["加插座"] || got["改櫃子"] || len(got) != 2 {
		t.Fatalf("handled after declining the socket: %v", got)
	}
	client.do(http.MethodPost, reopenPath, nil, http.StatusUnauthorized, nil)
	var reopened store.ClientRequest
	tc.do(http.MethodPost, reopenPath, nil, http.StatusOK, &reopened)
	if reopened.Status != store.ClientRequestReceived || reopened.Reply != "" || reopened.ResolvedAt != nil {
		t.Fatalf("reopened: %+v", reopened)
	}
	if handled()["加插座"] {
		t.Fatal("a reopened request still counts as handled")
	}
	var summary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &summary)
	if summary.Summary.OpenClientRequests != 2 {
		t.Fatalf("open client requests = %d", summary.Summary.OpenClientRequests)
	}
	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	for _, request := range view.Progress.Requests {
		if request.Status != store.ClientRequestReceived || request.Reply != "" {
			t.Fatalf("client still sees reply: %+v", request)
		}
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", cabinet.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/reopen", cabinet.ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/client-requests/999999/reopen", nil, http.StatusNotFound, nil)
}
