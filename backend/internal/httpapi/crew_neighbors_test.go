package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func neighborAssignment(id int64, trade, startsOn, endsOn string) store.CrewAssignment {
	return store.CrewAssignment{ID: id, CaseID: 1, CrewAssignmentInput: store.CrewAssignmentInput{Trade: trade, CrewName: "師傅", CrewPhone: "0911", StartsOn: startsOn, EndsOn: endsOn}}
}

func TestCrewNeighborsKeepsWindowOrderAndMarksPreviousTrade(t *testing.T) {
	t.Parallel()
	stamp := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	self := neighborAssignment(1, "木作", "2026-12-15", "2026-12-20")
	demolition := neighborAssignment(2, "拆除", "2026-12-01", "2026-12-03")
	demolition.DoneAt = &stamp
	plumbing := neighborAssignment(3, "水電", "2026-12-10", "2026-12-12")
	plumbing.ConfirmedAt = &stamp
	painting := neighborAssignment(4, "油漆", "2026-12-21", "2026-12-24")
	supervision := neighborAssignment(5, "監工", "2026-12-05", "2026-12-30")
	tooEarly := neighborAssignment(6, "保護工程", "2026-10-01", "2026-11-14")
	tooLate := neighborAssignment(7, "清潔", "2027-01-20", "2027-01-21")
	otherCase := neighborAssignment(8, "地板", "2026-12-14", "2026-12-14")
	otherCase.CaseID = 2

	got := crewNeighbors(self, []store.CrewAssignment{painting, self, tooLate, plumbing, supervision, otherCase, demolition, tooEarly})
	want := []shareCrewNeighbor{
		{Trade: "拆除", StartsOn: "2026-12-01", EndsOn: "2026-12-03", Status: crewNeighborDone},
		{Trade: "監工", StartsOn: "2026-12-05", EndsOn: "2026-12-30", Status: crewNeighborPending},
		{Trade: "水電", StartsOn: "2026-12-10", EndsOn: "2026-12-12", Status: crewNeighborConfirmed, Previous: true},
		{Trade: "油漆", StartsOn: "2026-12-21", EndsOn: "2026-12-24", Status: crewNeighborPending},
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("neighbors:\n got %+v\nwant %+v", got, want)
	}
}

func TestCrewNeighborsWithoutEarlierTradeHasNoPrevious(t *testing.T) {
	t.Parallel()
	self := neighborAssignment(1, "拆除", "2026-12-01", "2026-12-03")
	got := crewNeighbors(self, []store.CrewAssignment{self, neighborAssignment(2, "水電", "2026-12-03", "2026-12-05")})
	if len(got) != 1 || got[0].Previous {
		t.Fatalf("neighbors: %+v", got)
	}
	if empty := crewNeighbors(self, []store.CrewAssignment{self}); empty == nil || len(empty) != 0 {
		t.Fatalf("empty neighbors should be an empty list: %#v", empty)
	}
}

func TestCrewLinkShowsNeighborTradesWithoutOtherCrewContacts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	otherCaseID := tc.newCase("陳宅")
	schedule := func(id int64, trade, name, phone, startsOn, endsOn string) store.CrewAssignment {
		var assignment store.CrewAssignment
		input := map[string]any{"trade": trade, "crewName": name, "crewPhone": phone, "startsOn": startsOn, "endsOn": endsOn, "note": trade + "備註祕密"}
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", id), input, http.StatusCreated, &assignment)
		return assignment
	}
	plumbing := schedule(caseID, "水電", "王大明", "0922333444", "2026-12-10", "2026-12-12")
	carpentry := schedule(caseID, "木作", "李小華", "0911222333", "2026-12-14", "2026-12-18")
	schedule(caseID, "油漆", "張阿德", "0933444555", "2026-12-21", "2026-12-23")
	schedule(otherCaseID, "地板", "陳師傅", "0955666777", "2026-12-15", "2026-12-15")

	var plumbingLink, carpentryLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", plumbing.ID), nil, http.StatusOK, &plumbingLink)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", carpentry.ID), nil, http.StatusOK, &carpentryLink)

	_, body := client.fetch("/api/share/" + carpentryLink.Token)
	for _, secret := range []string{"王大明", "0922333444", "張阿德", "0933444555", "陳師傅", "0955666777", "地板", "陳宅", "水電備註祕密", "油漆備註祕密"} {
		if strings.Contains(string(body), secret) {
			t.Fatalf("crew view leaks %q: %s", secret, body)
		}
	}
	var view shareView
	client.do(http.MethodGet, "/api/share/"+carpentryLink.Token, nil, http.StatusOK, &view)
	neighbors := view.Crew.Neighbors
	if len(neighbors) != 2 || neighbors[0].Trade != "水電" || !neighbors[0].Previous || neighbors[0].Status != crewNeighborPending || neighbors[1].Trade != "油漆" || neighbors[1].Previous {
		t.Fatalf("neighbors: %+v", neighbors)
	}

	client.do(http.MethodPost, "/api/share/"+plumbingLink.Token+"/done", map[string]any{"name": "王大明", "note": "", "photoIds": []int64{}}, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+carpentryLink.Token, nil, http.StatusOK, &view)
	if view.Crew.Neighbors[0].Status != crewNeighborDone {
		t.Fatalf("cached view should show plumbing done: %+v", view.Crew.Neighbors)
	}
}
