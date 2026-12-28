package domain

import (
	"encoding/json"
	"testing"
)

func TestLeftToFinish(t *testing.T) {
	t.Parallel()
	const today = "2026-12-25"
	done := SiteVisit{Trade: "木作", EntersOn: "2026-12-10", EndsOn: "2026-12-15", ReportedOn: "2026-12-18", Confirmed: true}
	reported := SiteVisit{Trade: "水電", EntersOn: "2026-12-16", EndsOn: "2026-12-18", ReportedOn: "2026-12-18"}
	working := SiteVisit{Trade: "油漆", CrewName: "阿德", EntersOn: "2026-12-25", EndsOn: "2026-12-28"}
	coming := SiteVisit{Trade: "窗簾", EntersOn: "2026-12-30", EndsOn: "2026-12-30"}
	for name, test := range map[string]struct {
		facts   ConstructionFacts
		want    string
		declare bool
	}{
		"no schedule and no dates":             {ConstructionFacts{TradesLeft: []string{"木作"}}, `null`, true},
		"no schedule, the start day has come":  {ConstructionFacts{StartOn: today, QuoteUnsigned: true}, `null`, true},
		"no schedule, starts later":            {ConstructionFacts{StartOn: "2026-12-26"}, `{"notStarted":true,"startsOn":"2026-12-26"}`, true},
		"no schedule, starts later, but done":  {ConstructionFacts{StartOn: "2026-12-26", DeclaredDoneOn: today}, `null`, true},
		"no schedule, the quote is unsigned":   {ConstructionFacts{QuoteUnsigned: true}, `{"notStarted":true,"quoteUnsigned":true}`, true},
		"every visit is confirmed":             {ConstructionFacts{Visits: []SiteVisit{done}}, `null`, true},
		"a trade has no visit":                 {ConstructionFacts{Visits: []SiteVisit{done}, TradesLeft: []string{"廚具"}}, `{"trades":["廚具"]}`, true},
		"a report waits for the designer":      {ConstructionFacts{Visits: []SiteVisit{done, reported}}, `{"visits":[{"trade":"水電","startsOn":"2026-12-16","endsOn":"2026-12-18","reported":true}]}`, true},
		"a crew is working":                    {ConstructionFacts{Visits: []SiteVisit{done, working}}, `{"visits":[{"trade":"油漆","crewName":"阿德","startsOn":"2026-12-25","endsOn":"2026-12-28"}]}`, true},
		"a crew has not come":                  {ConstructionFacts{Visits: []SiteVisit{done, coming}}, `{"visits":[{"trade":"窗簾","startsOn":"2026-12-30","endsOn":"2026-12-30","coming":true}]}`, false},
		"nobody has come":                      {ConstructionFacts{Visits: []SiteVisit{coming}}, `{"notStarted":true,"visits":[{"trade":"窗簾","startsOn":"2026-12-30","endsOn":"2026-12-30","coming":true}]}`, false},
		"declared done covers started visits":  {ConstructionFacts{DeclaredDoneOn: today, Visits: []SiteVisit{done, reported, working}}, `null`, true},
		"reported before the planned day":      {ConstructionFacts{DeclaredDoneOn: today, Visits: []SiteVisit{{Trade: "窗簾", EntersOn: "2026-12-30", EndsOn: "2026-12-30", ReportedOn: today}}}, `null`, true},
		"a visit after the declaration counts": {ConstructionFacts{DeclaredDoneOn: "2026-12-24", Visits: []SiteVisit{reported, working}}, `{"visits":[{"trade":"油漆","crewName":"阿德","startsOn":"2026-12-25","endsOn":"2026-12-28"}]}`, true},
	} {
		left := LeftToFinish(test.facts, today)
		raw, err := json.Marshal(left)
		if err != nil {
			t.Fatal(err)
		}
		if string(raw) != test.want || left.CanBeDeclaredDone() != test.declare {
			t.Errorf("%s: %s, can be declared done %v; want %s, %v", name, raw, left.CanBeDeclaredDone(), test.want, test.declare)
		}
	}
}
