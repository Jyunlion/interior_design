package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewLastPayPrefersSameTradeThenSameCaseThenLatest(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/cases/1/crew-last-pay?crewName=阿明&trade=水電", nil, http.StatusUnauthorized, nil)
	tc.login()
	home := tc.newCase("王宅")
	other := tc.newCase("林宅")
	third := tc.newCase("陳宅")
	schedule := func(caseID int64, trade, crewName, startsOn string, pay int64) {
		input := map[string]any{"trade": trade, "crewName": crewName, "startsOn": startsOn}
		if pay > 0 {
			input["agreedPay"] = pay
		}
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusCreated, nil)
	}
	last := func(caseID int64, crewName, trade string) *store.CrewLastPay {
		var response struct {
			Last *store.CrewLastPay `json:"last"`
		}
		path := fmt.Sprintf("/api/cases/%d/crew-last-pay?crewName=%s&trade=%s", caseID, crewName, trade)
		tc.do(http.MethodGet, path, nil, http.StatusOK, &response)
		return response.Last
	}

	if got := last(home, "阿明", "水電"); got != nil {
		t.Fatalf("no history but last pay %+v", got)
	}
	schedule(other, "水電", "阿明", "2026-10-01", 60000)
	schedule(third, "水電", "阿明", "2026-11-01", 65000)
	schedule(third, "水電", "阿明", "2026-12-01", 0)
	schedule(home, "泥作", "阿明", "2026-12-02", 30000)
	if got := last(home, "阿明", "水電"); got == nil || got.Amount != 65000 || got.Trade != "水電" || got.CaseName != "陳宅" {
		t.Fatalf("cross-case same trade = %+v", got)
	}
	if got := last(home, "阿明", "水電工程"); got == nil || got.Amount != 65000 || got.CaseName != "陳宅" {
		t.Fatalf("same trade written differently = %+v", got)
	}
	schedule(home, "水電", "阿明", "2026-09-01", 50000)
	if got := last(home, "阿明", "水電"); got == nil || got.Amount != 50000 || got.CaseID != home {
		t.Fatalf("same case first = %+v", got)
	}
	if got := last(other, "阿明", "木作"); got == nil || got.Trade == "木作" || got.Amount != 60000 {
		t.Fatalf("other trade falls back to same case latest = %+v", got)
	}
	if got := last(home, "阿明", "木作"); got == nil || got.Trade != "泥作" || got.Amount != 30000 {
		t.Fatalf("other trade in same case = %+v", got)
	}
	if got := last(home, "阿華", "水電"); got != nil {
		t.Fatalf("unknown crew = %+v", got)
	}
}

func TestCrewLastPayMatchesContactAliases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	other := tc.newCase("林宅")
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "李大明", Aliases: []string{"阿明"}, Trades: []string{"水電"}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", other),
		map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-11-01", "agreedPay": 42000}, http.StatusCreated, nil)

	var response struct {
		Last *store.CrewLastPay `json:"last"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-last-pay?crewName=李大明&trade=水電", home), nil, http.StatusOK, &response)
	if response.Last == nil || response.Last.Amount != 42000 {
		t.Fatalf("alias match = %+v", response.Last)
	}
}

func TestDayRemindersIncludeCrewWorkWithoutMoney(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.confirmedQuoteVersion(caseID,
		costedItem("水電", "浴室給排水管更新", "式", 1000, "", ""),
		costedItem("木作", "客廳電視櫃", "尺", 8500, "", ""),
	)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
		map[string]any{"trade": "水電", "crewName": "李師傅", "startsOn": "2026-12-16"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
		map[string]any{"trade": "油漆", "startsOn": "2026-12-16"}, http.StatusCreated, nil)

	var raw json.RawMessage
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-16", nil, http.StatusOK, &raw)
	var reminders store.DayReminders
	if err := json.Unmarshal(raw, &reminders); err != nil {
		t.Fatal(err)
	}
	if len(reminders.Crews) != 2 {
		t.Fatalf("crews = %s", raw)
	}
	for _, crew := range reminders.Crews {
		switch crew.Trade {
		case "水電":
			if len(crew.Work) != 1 || crew.Work[0].Name != "浴室給排水管更新" {
				t.Fatalf("plumbing work = %+v", crew.Work)
			}
		case "油漆":
			if crew.Work == nil || len(crew.Work) != 0 {
				t.Fatalf("painting work = %+v", crew.Work)
			}
		}
	}
	for _, money := range []string{"unitPrice", "unitCost"} {
		if strings.Contains(string(raw), money) {
			t.Fatalf("day reminders leak %q: %s", money, raw)
		}
	}
}

func TestDayRemindersQueryCountDoesNotGrowWithCrews(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	addCrew := func(name string) {
		caseID := tc.newCase(name)
		tc.confirmedQuoteVersion(caseID, costedItem("水電", "廚房冷熱水出口", "處", 4000, "", ""))
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID),
			map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-16"}, http.StatusCreated, nil)
	}
	queries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-16", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	addCrew("王宅")
	few := queries()
	addCrew("林宅")
	addCrew("陳宅")
	if many := queries(); many != few {
		t.Fatalf("day reminders ran %d queries with one crew and %d with three", few, many)
	}
}
