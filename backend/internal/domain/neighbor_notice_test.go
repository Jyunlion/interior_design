package domain

import (
	"slices"
	"testing"
)

var noticeVisits = []NoticeVisit{
	{Trade: "拆除工程", StartsOn: "2027-01-04", EndsOn: "2027-01-12"},
	{Trade: "水電", StartsOn: "2027-01-13", EndsOn: "2027-01-20"},
	{Trade: "油漆", StartsOn: "2027-02-01", EndsOn: "2027-02-05"},
	{Trade: "水電工程", StartsOn: "2027-02-22", EndsOn: "2027-02-23"},
}

func noisy(t *testing.T, visits []NoticeVisit, choices map[string]NoiseChoice, today string) (WorkCalendar, []NoisyTrade) {
	t.Helper()
	calendar := NewWorkCalendar([]int{0}, true, nil)
	return calendar, NoisyTrades(calendar, visits, choices, today)
}

func TestNoisyTradesTakeDemolitionWholeAndOnlyTheFirstDaysOfWiring(t *testing.T) {
	t.Parallel()
	_, trades := noisy(t, noticeVisits, nil, "2026-12-28")
	if len(trades) != 3 || trades[1].WorkDays != 9 {
		t.Fatalf("trades = %+v", trades)
	}
	if want := []DayRange{{From: "2027-01-04", To: "2027-01-12"}}; !slices.Equal(trades[0].Ranges, want) {
		t.Errorf("demolition = %v", trades[0].Ranges)
	}
	if want := []DayRange{{From: "2027-01-13", To: "2027-01-15"}}; !slices.Equal(trades[1].Ranges, want) {
		t.Errorf("wiring = %v", trades[1].Ranges)
	}
	if trades[2].On || len(trades[2].Ranges) != 0 {
		t.Errorf("painting = %+v", trades[2])
	}
}

func TestNoisyTradesFollowWhatTheDesignerChose(t *testing.T) {
	t.Parallel()
	_, trades := noisy(t, noticeVisits, map[string]NoiseChoice{"拆除": {}, "油漆": {On: true, Days: 1}, "水電": {On: true}}, "2027-01-15")
	if trades[0].On || !slices.Equal(trades[2].Ranges, []DayRange{{From: "2027-02-01", To: "2027-02-01"}}) {
		t.Errorf("trades = %+v", trades)
	}
	if want := []DayRange{{From: "2027-01-15", To: "2027-01-20"}, {From: "2027-02-22", To: "2027-02-23"}}; !slices.Equal(trades[1].Ranges, want) {
		t.Errorf("wiring = %v", trades[1].Ranges)
	}
}

func TestNoisyTradesLeaveOutFinishedVisits(t *testing.T) {
	t.Parallel()
	visits := slices.Clone(noticeVisits)
	visits[0].Done = true
	_, trades := noisy(t, visits, nil, "2027-01-06")
	if days := ComingNoisyDays(trades); !slices.Equal(days, []string{"2027-01-13", "2027-01-14", "2027-01-15"}) {
		t.Errorf("coming days = %v", days)
	}
}

func TestUsualNoise(t *testing.T) {
	t.Parallel()
	for trade, want := range map[string]NoiseChoice{
		"拆除": {On: true}, "打除工程": {On: true}, "鋁門窗": {On: true}, "磁磚": {On: true}, "冷氣洗孔": {On: true}, "水電": {On: true, Days: 3}, "水電配管": {On: true, Days: 3},
		"木作": {}, "泥作": {}, "油漆": {}, "清潔": {}, "保護工程": {}, "系統櫃": {},
	} {
		if got := UsualNoise(trade); got != want {
			t.Errorf("%s = %+v", trade, got)
		}
	}
}

func TestNoticeIsOutdatedOnlyWhenNeighboursWouldReadSomethingWrong(t *testing.T) {
	t.Parallel()
	factsOf := func(visits []NoticeVisit, calendar WorkCalendar, finishOn, hours string) NoticeFacts {
		return NoticeFactsOf(calendar, visits, NoisyTrades(calendar, visits, nil, "2026-12-28"), finishOn, hours)
	}
	calendar := NewWorkCalendar([]int{0}, true, nil)
	given := factsOf(noticeVisits, calendar, "2027-03-10", "9:00–17:00")
	if given.From != "2027-01-04" || given.To != "2027-03-10" {
		t.Fatalf("period = %s to %s", given.From, given.To)
	}
	moved := func(at int, startsOn, endsOn string) []NoticeVisit {
		visits := slices.Clone(noticeVisits)
		visits[at].StartsOn, visits[at].EndsOn = startsOn, endsOn
		return visits
	}
	done := slices.Clone(noticeVisits)
	done[0].Done = true
	typhoon := NewWorkCalendar([]int{0}, true, []string{"2027-01-06"})
	for name, tc := range map[string]struct {
		now      NoticeFacts
		calendar WorkCalendar
		today    string
		want     []NoticeChange
	}{
		"nothing changed":            {factsOf(noticeVisits, calendar, "2027-03-10", "9:00–17:00"), calendar, "2026-12-28", nil},
		"a visit was finished":       {factsOf(done, calendar, "2027-03-10", "9:00–17:00"), calendar, "2027-01-06", nil},
		"a quiet trade moved":        {factsOf(moved(2, "2027-02-03", "2027-02-08"), calendar, "2027-03-10", "9:00–17:00"), calendar, "2026-12-28", nil},
		"a day off for a typhoon":    {factsOf(noticeVisits, typhoon, "2027-03-10", "9:00–17:00"), typhoon, "2026-12-28", []NoticeChange{}},
		"demolition is shorter":      {factsOf(moved(0, "2027-01-04", "2027-01-08"), calendar, "2027-03-10", "9:00–17:00"), calendar, "2026-12-28", []NoticeChange{NoticeNoisyChanged}},
		"demolition starts later":    {factsOf(moved(0, "2027-01-05", "2027-01-12"), calendar, "2027-03-10", "9:00–17:00"), calendar, "2026-12-28", []NoticeChange{NoticePeriodChanged, NoticeNoisyChanged}},
		"corrected once it is past":  {factsOf(moved(0, "2027-01-05", "2027-01-12"), calendar, "2027-03-10", "9:00–17:00"), calendar, "2027-01-13", nil},
		"finishing later":            {factsOf(noticeVisits, calendar, "2027-03-20", "9:00–17:00"), calendar, "2027-02-10", []NoticeChange{NoticePeriodChanged}},
		"other hours":                {factsOf(noticeVisits, calendar, "2027-03-10", "10:00–17:00"), calendar, "2027-02-10", []NoticeChange{NoticeHoursChanged}},
		"everything is over":         {factsOf(noticeVisits, calendar, "2027-03-10", "10:00–17:00"), calendar, "2027-04-01", nil},
		"the schedule was taken off": {factsOf(nil, calendar, "2027-03-10", "9:00–17:00"), calendar, "2026-12-28", nil},
	} {
		if got := tc.now.ChangedFrom(given, tc.calendar, tc.today); !slices.Equal(got, tc.want) {
			t.Errorf("%s: %v, want %v", name, got, tc.want)
		}
	}
	if given.Key() == "" || given.Key() == factsOf(noticeVisits, calendar, "2027-03-20", "9:00–17:00").Key() {
		t.Error("the key does not follow the facts")
	}
}

func TestNoticePlacesGoFromTheFloorToTheUnit(t *testing.T) {
	t.Parallel()
	for address, want := range map[string][]string{
		"台北市大安區和平東路一段 10 號 5 樓": {"5樓"},
		"台北市大安區和平東路一段10號5樓之2":   {"5樓", "5樓之2"},
		"新北市板橋區文化路 1 號 A棟12樓之3": {"12樓", "A棟12樓", "A棟12樓之3"},
		"桃園市中正路５號Ｂ棟３樓":          {"3樓", "B棟3樓"},
		"台中市西屯區台灣大道 99 號 18F":   {"18F"},
		"台中市西屯區台灣大道 99 號 18F之2": {"18F", "18F之2"},
		"台中市西屯區台灣大道 99 號十二樓":    {"十二樓"},
		"台南市東區裕農路 12 號":         {},
		"":                      {},
	} {
		if got := NoticePlaces(address); !slices.Equal(got, want) {
			t.Errorf("%s = %q, want %q", address, got, want)
		}
	}
}

func TestNoticeKnowsTheClient(t *testing.T) {
	t.Parallel()
	client := WallClientInfo{Name: "陳美玲", Phone: "0912-345-678"}
	for text, want := range map[string]bool{"陳美玲": true, "５樓 陳美玲": true, "0912 345 678": true, "陳設計師": false, "02-27001234": false, "5樓": false} {
		if got := client.NamedIn(text); got != want {
			t.Errorf("%q = %v", text, got)
		}
	}
	if (WallClientInfo{}).NamedIn("5樓") {
		t.Error("a case without a client names nobody")
	}
}
