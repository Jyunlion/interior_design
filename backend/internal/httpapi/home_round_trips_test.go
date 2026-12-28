package httpapi

import (
	"fmt"
	"math"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var homeQueryBudgets = map[string]int64{
	"/api/cases":        24,
	"/api/overpayments": 6,
	"/api/leads":        5,
}

const (
	simulatedDatabaseRoundTrip = 25 * time.Millisecond
	roundTripAttempts          = 5
)

var homeRoundTripBudgets = map[string]int{
	"/api/cases":        4,
	"/api/overpayments": 3,
	"/api/leads":        2,
	"/api/activity":     4,

	"/api/appointments?from=2026-12-01&to=2026-12-31": 2,
}

var caseListRoundTripBudgets = map[string]int{"needs": 2, "outlets": 2, "cabinets": 2, "lights": 2, "doors": 2, "aircons": 2, "design-steps": 2, "material-orders": 4, "client-items": 3}

func (tc *testClient) busyOverpaidHome() {
	tc.t.Helper()
	for _, name := range []string{"甲", "乙", "丙"} {
		tc.busyHomeCase(name)
	}
	tc.overpaidCase()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", tc.overpaidCase()), nil, http.StatusOK, nil)
}

func simulatedRoundTrip(attempt int) int64 {
	return int64(simulatedDatabaseRoundTrip) * int64(attempt+1)
}

func (tc *testClient) fewestRoundTrips(counter *queryCounter, path string, budget int) int {
	tc.t.Helper()
	fewest := math.MaxInt
	for attempt := range roundTripAttempts {
		counter.latency.Store(simulatedRoundTrip(attempt))
		counter.takeRoundTrips()
		tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
		fewest = min(fewest, counter.takeRoundTrips())
		if fewest <= budget {
			break
		}
	}
	return fewest
}

func TestHomeSummaryRequestsStayWithinQueryBudget(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	tc.busyOverpaidHome()
	for path, budget := range homeQueryBudgets {
		before := counter.count.Load()
		tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
		if ran := counter.count.Load() - before; ran > budget {
			t.Errorf("GET %s ran %d queries, budget %d", path, ran, budget)
		}
	}
}

func TestHomeSummaryRequestsRunIndependentReadsTogether(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	tc.busyOverpaidHome()
	counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	for path, budget := range homeRoundTripBudgets {
		tc.checkRoundTrips(counter, path, budget)
	}
}

func TestCaseListPagesReadTogether(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.seedConfirmedNeeds(caseID)
	tc.seedConfirmedOutlets(caseID)
	tc.seedConfirmedCabinets(caseID)
	tc.seedConfirmedLights(caseID)
	tc.seedConfirmedDoors(caseID)
	tc.seedConfirmedAircons(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", caseID), store.DesignStepInput{Name: "丈量", DueOn: "2026-12-01"}, http.StatusCreated, nil)
	counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	for tab, budget := range caseListRoundTripBudgets {
		tc.checkRoundTrips(counter, fmt.Sprintf("/api/cases/%d/%s", caseID, tab), budget)
	}
}

func (tc *testClient) checkRoundTrips(counter *queryCounter, path string, budget int) {
	tc.t.Helper()
	roundTrips := tc.fewestRoundTrips(counter, path, budget)
	if roundTrips > budget {
		tc.t.Errorf("GET %s took %d database round trips, budget %d", path, roundTrips, budget)
	}
	tc.t.Logf("GET %s: %d round trips", path, roundTrips)
}
