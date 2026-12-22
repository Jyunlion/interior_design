package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewContactDetailListsLastAgreedPayPerTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	other := tc.newCase("林宅")
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "李大明", Aliases: []string{"阿明"}, Phone: "0912-345-678"}, http.StatusCreated, &contact)
	schedule := func(caseID int64, trade, crewName, phone, startsOn string, pay int64) {
		input := map[string]any{"trade": trade, "crewName": crewName, "crewPhone": phone, "startsOn": startsOn}
		if pay > 0 {
			input["agreedPay"] = pay
		}
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusCreated, nil)
	}
	detail := func() store.CrewContactDetail {
		var loaded store.CrewContactDetail
		tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", contact.ID), nil, http.StatusOK, &loaded)
		return loaded
	}

	if pays := detail().LastPays; pays == nil || len(pays) != 0 {
		t.Fatalf("no history last pays = %+v", pays)
	}
	schedule(other, "水電工程", "阿明", "", "2026-10-01", 60000)
	schedule(home, "水電", "李大明", "", "2026-11-01", 65000)
	schedule(home, "水電", "李大明", "", "2026-12-01", 0)
	schedule(other, " 泥作 ", "小李", "0912345678", "2026-09-01", 30000)
	schedule(home, "木作", "阿華", "", "2026-12-05", 90000)

	pays := detail().LastPays
	if len(pays) != 2 {
		t.Fatalf("last pays = %+v", pays)
	}
	if pays[0].Trade != "水電" || pays[0].Amount != 65000 || pays[0].CaseName != "王宅" || pays[0].StartsOn != "2026-11-01" {
		t.Fatalf("plumbing last pay = %+v", pays[0])
	}
	if pays[1].Trade != "泥作" || pays[1].Amount != 30000 || pays[1].CaseID != other {
		t.Fatalf("masonry last pay by phone = %+v", pays[1])
	}
}

func TestCrewContactDetailQueryCountDoesNotGrowWithTrades(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
	addTrade := func(trade string) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
			map[string]any{"trade": trade, "crewName": "阿明", "startsOn": "2026-12-01", "agreedPay": 10000}, http.StatusCreated, nil)
	}
	queries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", contact.ID), nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	addTrade("水電")
	few := queries()
	addTrade("泥作")
	addTrade("木作")
	if many := queries(); many != few {
		t.Fatalf("crew contact detail ran %d queries with one trade and %d with three", few, many)
	}
}

func TestDayRemindersCarryAgreedPayForUnsettledMark(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
		map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-16", "agreedPay": 50000}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
		map[string]any{"trade": "油漆", "crewName": "阿華", "startsOn": "2026-12-16"}, http.StatusCreated, nil)
	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-16", nil, http.StatusOK, &reminders)
	for _, crew := range reminders.Crews {
		agreed := crew.AgreedPay != nil
		if agreed != (crew.Trade == "水電") {
			t.Fatalf("%s agreed pay = %v", crew.Trade, crew.AgreedPay)
		}
	}
}
