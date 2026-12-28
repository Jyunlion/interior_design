package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

const maxQueriesAtOncePerPage = 8

var designerPageRoundTripBudgets = map[string]int{
	"/api/receivables":                            5,
	"/api/cash-flow?days=60":                      4,
	"/api/workload":                               2,
	"/api/year-goal":                              2,
	"/api/reports/monthly?month=2026-12":          3,
	"/api/reports/tax-period?period=2026-11":      2,
	"/api/reports/annual?year=2026":               4,
	"/api/reports/payees?year=2026":               2,
	"/api/reports/year-end?year=2026":             3,
	"/api/schedule?from=2026-12-01&to=2026-12-14": 3,
	"/api/crew-contacts/{contact}":                5,
	"/api/leads":                                  2,
	"/api/design-board":                           5,
	"/api/cases/{case}/crew-claims":               3,
	"/api/cases/{case}/crew-prices":               3,
	"/api/cases/{case}/final-design":              4,
	"/api/cases/{case}/meeting-agenda":            5,
	"/api/quotes/{quote}":                         3,
	"/api/cases/{case}/payments":                  6,
	"/api/cases/{case}/client-todos":              8,
	"/api/cases/{case}/schedule":                  2,
	"/api/cases/{case}/quotes":                    2,
	"/api/cases/{case}/change-orders":             2,
	"/api/cases/{case}/settlement":                6,
	"/api/cases/{case}/expenses":                  3,
	"/api/cases/{case}/site-logs":                 3,
	"/api/cases/{case}/todos":                     2,
}

func (tc *testClient) oldestID(listPath string) string {
	tc.t.Helper()
	var listed []struct {
		ID int64 `json:"id"`
	}
	tc.do(http.MethodGet, listPath, nil, http.StatusOK, &listed)
	if len(listed) == 0 {
		tc.t.Fatalf("GET %s listed nothing", listPath)
	}
	return fmt.Sprint(listed[len(listed)-1].ID)
}

func TestDesignerPagesReadTogether(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	tc.seedLeakSweepCase()
	caseID := tc.oldestID("/api/cases")
	fill := strings.NewReplacer("{case}", caseID, "{quote}", tc.oldestID("/api/cases/"+caseID+"/quotes"), "{contact}", tc.oldestID("/api/crew-contacts"))
	counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	for page, budget := range designerPageRoundTripBudgets {
		path := fill.Replace(page)
		counter.takePeak()
		tc.checkRoundTrips(counter, path, budget)
		if peak := counter.takePeak(); peak > maxQueriesAtOncePerPage {
			t.Errorf("GET %s ran %d queries at once, limit %d so other requests still get a connection", path, peak, maxQueriesAtOncePerPage)
		}
	}
}

func TestCasePageReadsTogether(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	tc.seedLeakSweepCase()
	path := "/api/cases/" + tc.oldestID("/api/cases")
	counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	tc.checkRoundTrips(counter, path, 5)
}

func TestLaterQuoteVersionsReadTogether(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.setMilestones(caseID, 60000, 40000)
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 120000))
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)
	counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	tc.checkRoundTrips(counter, path, 4)
	counter.latency.Store(0)
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, nil)
	counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	tc.checkRoundTrips(counter, path, 4)
}
