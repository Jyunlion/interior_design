package httpapi

import (
	"fmt"
	"math"
	"net/http"
	"testing"
	"time"
)

var homeQueryBudgets = map[string]int64{
	"/api/cases":        24,
	"/api/overpayments": 6,
	"/api/leads/stale":  3,
}

const (
	simulatedDatabaseRoundTrip = 25 * time.Millisecond
	roundTripAttempts          = 5
)

var homeRoundTripBudgets = map[string]int{
	"/api/cases":        4,
	"/api/overpayments": 3,
	"/api/leads/stale":  2,
}

func (tc *testClient) busyOverpaidHome() {
	tc.t.Helper()
	for _, name := range []string{"甲", "乙", "丙"} {
		tc.busyHomeCase(name)
	}
	tc.overpaidCase()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", tc.overpaidCase()), nil, http.StatusOK, nil)
}

func (tc *testClient) fewestRoundTrips(counter *queryCounter, path string, budget int) int {
	tc.t.Helper()
	fewest := math.MaxInt
	for range roundTripAttempts {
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
		roundTrips := tc.fewestRoundTrips(counter, path, budget)
		if roundTrips > budget {
			t.Errorf("GET %s took %d database round trips, budget %d", path, roundTrips, budget)
		}
		t.Logf("GET %s: %d round trips", path, roundTrips)
	}
}
