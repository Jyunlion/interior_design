package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestExportCaseAsJSONDownload(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "門關不緊"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-11"}, http.StatusCreated, nil)

	response, err := tc.client.Get(fmt.Sprintf("%s/api/cases/%d/export", tc.server.URL, caseID))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d", response.StatusCode)
	}
	if disposition := response.Header.Get("Content-Disposition"); !strings.HasPrefix(disposition, "attachment; filename=\"case-") {
		t.Fatalf("disposition = %q", disposition)
	}
	var export caseExport
	if err := json.NewDecoder(response.Body).Decode(&export); err != nil {
		t.Fatal(err)
	}
	if export.Case.ID != caseID || len(export.Quotes) != 1 || len(export.Quotes[0].Items) != 1 || len(export.ChangeOrders) != 1 ||
		len(export.PunchItems) != 1 || len(export.Schedule) != 1 || export.Case.Summary.ContractTotal != 112000 {
		t.Fatalf("export = %+v", export)
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/9999/export", nil, http.StatusNotFound, nil)
}
