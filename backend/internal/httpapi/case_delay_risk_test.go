package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseSummaryListsDelayRisksForActiveCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	crew := tc.anonymous()
	schedule := func(caseID int64, trade, endsOn string, linked bool) string {
		var assignment store.CrewAssignment
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{"trade": trade, "startsOn": "2026-12-10", "endsOn": endsOn}, http.StatusCreated, &assignment)
		if !linked {
			return ""
		}
		var link shareLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
		return link.Token
	}
	var risky, calm, archived store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "finishOn": "2026-12-28"}, http.StatusCreated, &risky)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳宅", "finishOn": "2027-03-01"}, http.StatusCreated, &calm)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "finishOn": "2026-12-28"}, http.StatusCreated, &archived)
	schedule(risky.ID, "油漆", "2026-12-24", false)
	schedule(risky.ID, "水電", "2026-12-18", true)
	reported := schedule(risky.ID, "木作", "2026-12-17", true)
	crew.do(http.MethodPost, "/api/share/"+reported+"/done", map[string]any{"name": "阿華"}, http.StatusOK, nil)
	schedule(calm.ID, "泥作", "2027-01-10", true)
	schedule(archived.ID, "油漆", "2026-12-24", false)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived.ID), nil, http.StatusOK, nil)

	var got store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", risky.ID), nil, http.StatusOK, &got)
	risks := got.Summary.DelayRisks
	if len(risks) != 2 || risks[0].Kind != store.DelayFinishSoon || risks[0].WorkdaysLeft != 6 || risks[0].Unfinished != 2 ||
		risks[1].Kind != store.DelayUnreported || risks[1].Trade != "水電" || risks[1].EndsOn != "2026-12-18" {
		t.Fatalf("delay risks = %+v", risks)
	}

	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	for _, c := range cases {
		if (c.ID == risky.ID) != (len(c.Summary.DelayRisks) > 0) {
			t.Fatalf("case %s delay risks = %+v", c.Name, c.Summary.DelayRisks)
		}
	}
	var archivedList []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases?archived=true", nil, http.StatusOK, &archivedList)
	if len(archivedList) != 1 || archivedList[0].Summary.DelayRisks != nil {
		t.Fatalf("archived list = %+v", archivedList)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", risky.ID), nil, http.StatusOK, &progress)
	if _, body := crew.fetch("/api/share/" + progress.Token); strings.Contains(string(body), "delayRisks") {
		t.Fatalf("progress link leaks delay risks: %s", body)
	}
}
