package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewAssignmentLinkReturnsTradeWorkWithoutMoney(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.confirmedQuoteVersion(caseID,
		costedItem("水電", "浴室給排水管更新", "式", 1000, "南亞 PVC", ""),
		costedItem("木作", "客廳電視櫃", "尺", 8500, "", ""),
		costedItem("水電", "廚房冷熱水出口", "處", 4000, "", ""),
	)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{
		"trade": "水電", "crewName": "李師傅", "startsOn": "2026-12-14", "endsOn": "2026-12-18",
	}, http.StatusCreated, &assignment)

	var raw json.RawMessage
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &raw)
	var link crewLinkResponse
	if err := json.Unmarshal(raw, &link); err != nil {
		t.Fatal(err)
	}
	if link.Token == "" || !link.Work.HasConfirmedQuote || len(link.Work.Items) != 2 {
		t.Fatalf("crew link response: %s", raw)
	}
	if link.Work.Items[0].Name != "浴室給排水管更新" || link.Work.Items[1].Name != "廚房冷熱水出口" || link.Work.Items[1].QuantityMilli != 4000 {
		t.Fatalf("work items: %+v", link.Work.Items)
	}
	for _, money := range []string{"12345", "8888", "unitPrice", "unitCost"} {
		if strings.Contains(string(raw), money) {
			t.Fatalf("crew link response leaks %q: %s", money, raw)
		}
	}
}

func TestCrewLinkShowsItsCrewStatementOnlyWhenUnambiguous(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	token := tc.crewLink(caseID, "水電")
	statementLink := func() string {
		var view shareView
		client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		return view.Crew.Statement
	}
	if got := statementLink(); got != "" {
		t.Fatalf("no contact yet but statement link %q", got)
	}

	var lee store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "李師傅"}, http.StatusCreated, &lee)
	if got := statementLink(); got != "" {
		t.Fatalf("statement never shared but link %q", got)
	}
	var statement shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", lee.ID), nil, http.StatusOK, &statement)
	if got := statementLink(); got != statement.Token {
		t.Fatalf("statement link = %q, want %q", got, statement.Token)
	}

	var other store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "李大明", Phone: "0911-222-333"}, http.StatusCreated, &other)
	if got := statementLink(); got != "" {
		t.Fatalf("two contacts match the crew but statement link %q", got)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-contacts/%d", other.ID), nil, http.StatusNoContent, nil)
	if got := statementLink(); got != statement.Token {
		t.Fatalf("statement link after removing the other contact = %q", got)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-contacts/%d/statement-link", lee.ID), nil, http.StatusNoContent, nil)
	if got := statementLink(); got != "" {
		t.Fatalf("revoked statement still linked: %q", got)
	}
}

func TestCrewMessageWorkAppliesSignedChangeOrders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.confirmedQuoteVersion(caseID,
		costedItem("水電", "插座", "個", 5000, "國際牌", ""),
		costedItem("水電", "燈具迴路", "迴", 6000, "", ""),
		costedItem("水電", "洗衣機排水", "處", 1000, "", ""),
	)
	tc.decidedChangeOrder(caseID, "調整插座", "", true,
		costedItem("水電工程", "插座", "個", 2000, "", ""), costedItem("水電", "燈具迴路", "迴", -2000, "", ""), costedItem("水電", "洗衣機排水", "處", -1000, "", ""))
	tc.decidedChangeOrder(caseID, "等待業主", "", false, costedItem("水電", "插座", "個", 9000, "", ""))
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{
		"trade": "水電", "crewName": "李師傅", "startsOn": "2026-12-16", "endsOn": "2026-12-18",
	}, http.StatusCreated, &assignment)
	type line struct {
		Name          string `json:"name"`
		Unit          string `json:"unit"`
		QuantityMilli int64  `json:"quantityMilli"`
	}
	want := []line{{"插座", "個", 7000}, {"燈具迴路", "迴", 4000}}

	var link struct {
		Work struct {
			Items []line `json:"items"`
		} `json:"work"`
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	if !slices.Equal(link.Work.Items, want) {
		t.Fatalf("link message work = %+v, want %+v", link.Work.Items, want)
	}
	var reminders struct {
		Crews []struct {
			Work []line `json:"work"`
		} `json:"crews"`
	}
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-16", nil, http.StatusOK, &reminders)
	if len(reminders.Crews) != 1 || !slices.Equal(reminders.Crews[0].Work, want) {
		t.Fatalf("reminder work = %+v, want %+v", reminders.Crews, want)
	}
}
