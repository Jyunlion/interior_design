package httpapi

import (
	"math"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var firstOpenRoundTripBudgets = map[store.ShareKind]int{
	store.ShareProgress:      12,
	store.ShareQuote:         13,
	store.SharePayment:       10,
	store.ShareChangeOrder:   10,
	store.ShareCrew:          10,
	store.ShareCrewStatement: 6,
	store.ShareCrewSchedule:  9,
	store.ShareMeeting:       6,

	store.ShareDrawingApproval: 6,
}

func (p shareProbe) fewestFirstOpenRoundTrips(client *testClient, token string, budget int) int {
	p.tc.t.Helper()
	fewest := math.MaxInt
	for attempt := range roundTripAttempts {
		p.counter.latency.Store(simulatedRoundTrip(attempt))
		*p.tc.clock = p.tc.clock.Add(max(shareCacheTTL, store.LinkVisitWindow))
		p.counter.takeRoundTrips()
		if opened := p.get(client, token); opened.status != http.StatusOK || opened.queries == 0 {
			p.tc.t.Fatalf("uncached open: status %d, %d queries", opened.status, opened.queries)
		}
		fewest = min(fewest, p.counter.takeRoundTrips())
		if fewest <= budget {
			break
		}
	}
	return fewest
}

func TestAskingBeforeLeavingAddsNoRoundTripToTheCrewLink(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	site := probe.tc.siteToLeave()
	probe.counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	budget := firstOpenRoundTripBudgets[store.ShareCrew]
	if roundTrips := probe.fewestFirstOpenRoundTrips(probe.tc.anonymous(), site.token, budget); roundTrips > budget {
		t.Errorf("first open of a crew link that asks before leaving took %d database round trips, budget %d", roundTrips, budget)
	}
	if probe.tc.shareView(site.token).Crew.Leave == nil {
		t.Fatal("the link does not ask before leaving")
	}
}

func TestFirstOpenOfShareLinksReadsTogether(t *testing.T) {
	t.Parallel()
	probe := newShareProbe(t)
	seed := probe.tc.seedLeakSweepCase()
	client := probe.tc.anonymous()
	probe.counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	for kind, budget := range firstOpenRoundTripBudgets {
		roundTrips := probe.fewestFirstOpenRoundTrips(client, seed.links[kind], budget)
		if roundTrips > budget {
			t.Errorf("first open of the %s link took %d database round trips, budget %d", kind, roundTrips, budget)
		}
		t.Logf("%s link: %d round trips", kind, roundTrips)
	}
}
