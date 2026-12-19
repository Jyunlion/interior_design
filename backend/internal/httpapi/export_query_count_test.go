package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) busyCase() int64 {
	tc.t.Helper()
	caseID, _ := tc.pendingSettlementCase()
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	tc.sentChangeOrder(caseID, "追加插座", 1)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "門關不緊"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-11"}, http.StatusCreated, nil)
	return caseID
}

func (tc *testClient) fullExport() fullExport {
	tc.t.Helper()
	var export fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &export)
	return export
}

func TestFullExportQueryCountDoesNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	exportQueries := func() int64 {
		before := counter.count.Load()
		tc.fullExport()
		return counter.count.Load() - before
	}
	tc.busyCase()
	few := exportQueries()

	for range 3 {
		tc.busyCase()
	}
	archived := tc.busyCase()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)

	if many := exportQueries(); many != few {
		t.Fatalf("GET /api/export ran %d queries with one case and %d with five", few, many)
	}
}

func TestFullExportMatchesPerCaseExports(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for range 2 {
		tc.busyCase()
	}
	archived := tc.busyCase()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)
	tc.caseWithConfirmedQuote(50000)

	export := tc.fullExport()
	if len(export.Cases) != 4 {
		t.Fatalf("cases = %d", len(export.Cases))
	}
	for _, batched := range export.Cases {
		var single caseExport
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", batched.Case.ID), nil, http.StatusOK, &single)
		want, _ := json.Marshal(single.CaseRecords)
		got, _ := json.Marshal(batched.CaseRecords)
		if string(got) != string(want) {
			t.Fatalf("case %d batched export differs:\n got %s\nwant %s", batched.Case.ID, got, want)
		}
	}
}

func TestFullExportDoesNotWarnAboutOneQueryPerTable(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	tc := newTestClient(t)
	tc.login()
	tc.busyCase()
	out := captureLogs(t)
	tc.fullExport()
	if strings.Contains(out.String(), "many queries") {
		t.Fatalf("full export warned: %s", out)
	}
}
