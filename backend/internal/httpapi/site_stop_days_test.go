package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestStopDaysAreDedupedByDateAndShared(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "停工統計", "finishOn": "2027-01-31"}, http.StatusCreated, &c)
	logsPath := fmt.Sprintf("/api/cases/%d/site-logs", c.ID)
	stopPath := fmt.Sprintf("/api/cases/%d/stop-days", c.ID)

	tc.do(http.MethodPost, logsPath, store.SiteLogInput{LogDate: "2026-11-20", Summary: "下雨", StopReason: "typhoon"}, http.StatusBadRequest, nil)
	var stopped store.SiteLog
	tc.do(http.MethodPost, logsPath, store.SiteLogInput{LogDate: "2026-11-20", StopReason: store.StopWeather}, http.StatusCreated, &stopped)
	if stopped.Summary != "今日停工（天候）" || stopped.StopReason != store.StopWeather {
		t.Fatalf("stopped log = %+v", stopped)
	}
	tc.do(http.MethodPost, logsPath, store.SiteLogInput{LogDate: "2026-11-20", Summary: "等業主決定磁磚", StopReason: store.StopClientChange}, http.StatusCreated, nil)
	tc.do(http.MethodPost, logsPath, store.SiteLogInput{LogDate: "2026-11-21", Summary: "業主改格局", StopReason: store.StopClientChange}, http.StatusCreated, nil)
	tc.do(http.MethodPost, logsPath, store.SiteLogInput{LogDate: "2026-11-22", Summary: "泥作進場"}, http.StatusCreated, nil)
	var other store.SiteLog
	tc.do(http.MethodPost, logsPath, store.SiteLogInput{LogDate: "2026-12-03", Summary: "師傅家裡有事", StopReason: store.StopOther}, http.StatusCreated, &other)

	var days store.StopDays
	tc.do(http.MethodGet, stopPath, nil, http.StatusOK, &days)
	want := []store.StopDay{{Date: "2026-11-20", Reason: store.StopWeather}, {Date: "2026-11-21", Reason: store.StopClientChange}, {Date: "2026-12-03", Reason: store.StopOther}}
	if !reflect.DeepEqual(days.Days, want) || days.LastChangeOn != "" {
		t.Fatalf("stop days = %+v", days)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", c.ID), map[string]any{"name": "停工統計", "finishOn": "2027-02-03", "finishChangeReason": "停工 2 天"}, http.StatusOK, nil)
	tc.do(http.MethodGet, stopPath, nil, http.StatusOK, &days)
	if days.LastChangeOn != "2026-12-01" {
		t.Fatalf("last change on = %q", days.LastChangeOn)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/site-logs/%d", other.ID), store.SiteLogInput{LogDate: "2026-12-03", Summary: "師傅家裡有事"}, http.StatusOK, nil)
	tc.do(http.MethodGet, stopPath, nil, http.StatusOK, &days)
	if len(days.Days) != 2 {
		t.Fatalf("cleared stop still counted: %+v", days.Days)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &link)
	var view struct {
		Progress struct {
			SiteLogs []store.SiteLog `json:"siteLogs"`
		} `json:"progress"`
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	reasons := map[string]int{}
	for _, log := range view.Progress.SiteLogs {
		reasons[log.StopReason]++
	}
	if reasons[store.StopWeather] != 1 || reasons[store.StopClientChange] != 2 {
		t.Fatalf("shared stop reasons = %+v", reasons)
	}

	tc.anonymous().do(http.MethodGet, stopPath, nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/999999/stop-days", nil, http.StatusNotFound, nil)
}
