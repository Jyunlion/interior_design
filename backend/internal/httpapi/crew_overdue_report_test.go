package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseSummaryCountsRecentLinkedSchedulesWithoutDoneReport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	day := func(offset int) string {
		return tc.clock.In(domain.Taipei).AddDate(0, 0, offset).Format(time.DateOnly)
	}
	schedule := func(trade string, endsOn string, linked bool) string {
		var assignment store.CrewAssignment
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": trade, "startsOn": day(-20), "endsOn": endsOn}, http.StatusCreated, &assignment)
		if !linked {
			return ""
		}
		var link shareLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
		return link.Token
	}
	schedule("水電", day(-1), true)
	schedule("泥作", day(-14), true)
	reported := schedule("木作", day(-2), true)
	revoked := schedule("油漆", day(-3), true)
	schedule("系統櫃", day(-1), false)
	schedule("清潔", day(-15), true)
	schedule("窗簾", day(0), true)
	crew.do(http.MethodPost, "/api/share/"+reported+"/done", map[string]any{"name": "阿華"}, http.StatusOK, nil)
	tc.do(http.MethodDelete, "/api/share-links/"+revoked, nil, http.StatusNoContent, nil)

	var got store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &got)
	if got.Summary.OverdueCrewReports != 2 {
		t.Fatalf("overdue crew reports = %d", got.Summary.OverdueCrewReports)
	}
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	if len(cases) != 1 || cases[0].Summary.OverdueCrewReports != 2 {
		t.Fatalf("case list summary: %+v", cases)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	if _, body := crew.fetch("/api/share/" + progress.Token); strings.Contains(string(body), "overdueCrewReports") {
		t.Fatalf("progress link leaks overdue crew reports: %s", body)
	}
}
