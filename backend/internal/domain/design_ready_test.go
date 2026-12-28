package domain

import "testing"

func TestDesignReadyDay(t *testing.T) {
	calendar := NewWorkCalendar([]int{0}, false, nil)
	const today = "2026-12-07"
	for name, c := range map[string]struct {
		work OpenDesignWork
		want string
	}{
		"own schedule on time ends on its last step":               {OpenDesignWork{Scheduled: true, LeftOn: []string{"2026-12-08", "2026-12-21"}}, "2026-12-21"},
		"a late step pushes the last one by the same working days": {OpenDesignWork{Scheduled: true, LeftOn: []string{"2026-12-03", "2026-12-21"}}, "2026-12-24"},
		"own schedule with nothing left is ready":                  {OpenDesignWork{Scheduled: true}, today},
		"no schedule from the start takes the usual days":          {OpenDesignWork{}, "2027-01-07"},
		"no schedule with a chosen proposal takes what is left":    {OpenDesignWork{Reached: DesignStepRevision}, "2026-12-18"},
		"only the signature is left":                               {OpenDesignWork{Reached: DesignStepQuote}, today},
	} {
		got, err := c.work.ReadyOn(calendar, today)
		if err != nil || got != c.want {
			t.Errorf("%s: ready on %s (%v), want %s", name, got, err, c.want)
		}
	}
}

func TestLatestOrderDayIsReadBackFromTheDecideDay(t *testing.T) {
	const orderBy = "2027-01-13"
	if got := LatestOrderDayOfDecision(ClientDecideDay(orderBy)); got != orderBy {
		t.Fatalf("order day = %s, want %s", got, orderBy)
	}
	if LatestOrderDayOfDecision("") != "" || OrderPassed("", orderBy) || OrderPassed(orderBy, orderBy) || !OrderPassed("2027-01-12", orderBy) {
		t.Fatal("an order is late only after its latest day")
	}
}
