package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestEditAndDeleteSiteLog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	kept := tc.uploadPhoto(c.ID)
	dropped := tc.uploadPhoto(c.ID)
	var log store.SiteLog
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", c.ID), store.SiteLogInput{
		LogDate: "2026-12-09", Summary: "浴室放水", ConcealedWork: true, PhotoIDs: []int64{kept.ID, dropped.ID},
	}, http.StatusCreated, &log)

	path := fmt.Sprintf("/api/site-logs/%d", log.ID)
	tc.do(http.MethodPut, path, store.SiteLogInput{LogDate: "2026-12-08", Summary: "浴室防水", ConcealedWork: true}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, store.SiteLogInput{LogDate: "12/8", Summary: "浴室防水"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, store.SiteLogInput{
		LogDate: "2026-12-08", Summary: " 浴室防水 ", ConcealedWork: true, PhotoIDs: []int64{kept.ID},
	}, http.StatusOK, &log)
	if log.LogDate != "2026-12-08" || log.Summary != "浴室防水" || !log.ConcealedWork || len(log.PhotoIDs) != 1 || log.PhotoIDs[0] != kept.ID {
		t.Fatalf("updated log = %+v", log)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, kept.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, dropped.ID), nil, http.StatusNotFound, nil)
	client.do(http.MethodPut, path, store.SiteLogInput{LogDate: "2026-12-08", Summary: "x"}, http.StatusUnauthorized, nil)
	client.do(http.MethodDelete, path, nil, http.StatusUnauthorized, nil)

	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusNotFound, nil)
	tc.do(http.MethodPut, path, store.SiteLogInput{LogDate: "2026-12-08", Summary: "x"}, http.StatusNotFound, nil)
	var logs []store.SiteLog
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-logs", c.ID), nil, http.StatusOK, &logs)
	if len(logs) != 0 {
		t.Fatalf("logs after delete = %+v", logs)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, kept.ID), nil, http.StatusNotFound, nil)
}
