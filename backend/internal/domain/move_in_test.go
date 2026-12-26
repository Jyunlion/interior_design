package domain

import (
	"strings"
	"testing"
)

func moveInLines(facts MoveInFacts) map[MoveInKind]string {
	lines := map[MoveInKind]string{}
	for _, step := range MoveInSteps(facts) {
		parts := []string{step.On}
		if step.Arranged {
			parts = append(parts, "arranged")
		}
		if step.ByFinish {
			parts = append(parts, "finish")
		}
		if step.Unconfirmed {
			parts = append(parts, "unconfirmed")
		}
		if step.After != nil {
			parts = append(parts, "after "+step.After.Trade)
		}
		if len(step.Waiting) > 0 {
			parts = append(parts, "waiting "+strings.Join(step.Waiting, "+"))
		}
		if step.BookBy != "" {
			parts = append(parts, "book "+step.BookBy)
		}
		lines[step.Kind] = strings.TrimSpace(strings.Join(parts, " "))
	}
	return lines
}

func confirmedVisit(trade, startsOn, endsOn string) MoveInVisit {
	return MoveInVisit{Trade: trade, StartsOn: startsOn, EndsOn: endsOn, Confirmed: true}
}

func TestMoveInSteps(t *testing.T) {
	t.Parallel()
	sundays := NewWorkCalendar([]int{0}, false, nil)
	whole := []MoveInVisit{
		confirmedVisit("木作工程", "2027-03-01", "2027-03-06"), confirmedVisit("油漆", "2027-03-08", "2027-03-13"),
		confirmedVisit("系統家具", "2027-03-15", "2027-03-16"), confirmedVisit("水電/燈具", "2027-03-17", "2027-03-17"), confirmedVisit("清潔", "2027-03-19", "2027-03-20"),
	}
	base := MoveInFacts{Today: "2027-02-20", Calendar: sundays, ScopeKnown: true, Visits: whole}
	with := func(change func(*MoveInFacts)) MoveInFacts {
		facts := base
		change(&facts)
		return facts
	}
	for _, test := range []struct {
		name  string
		facts MoveInFacts
		want  map[MoveInKind]string
	}{
		{"every trade is scheduled", base, map[MoveInKind]string{
			MoveInCurtainMeasure: "2027-03-08 after 木作工程 book 2027-03-01", MoveInCurtainInstall: "2027-03-22",
			MoveInInternet: "2027-03-18 after 水電/燈具 book 2027-03-04", MoveInAppliances: "2027-03-18 after 水電/燈具",
			MoveInCleaning: "2027-03-19 arranged", MoveInFurniture: "2027-03-21 after 清潔", MoveInMoving: "2027-03-21 after 清潔 book 2027-02-28"}},
		{"moving waits for the finish day", with(func(f *MoveInFacts) { f.FinishOn = "2027-03-31" }), map[MoveInKind]string{
			MoveInFurniture: "2027-03-21 after 清潔", MoveInMoving: "2027-04-01 finish unconfirmed book 2027-03-11"}},
		{"unscheduled paint leaves the days open", with(func(f *MoveInFacts) {
			f.Visits, f.TradesLeft = append(whole[:1:1], whole[2:]...), []string{"油漆工程"}
		}), map[MoveInKind]string{
			MoveInCurtainMeasure: "2027-03-08 after 木作工程 book 2027-03-01", MoveInCurtainInstall: "waiting 油漆工程", MoveInInternet: "waiting 油漆工程",
			MoveInAppliances: "waiting 油漆工程", MoveInFurniture: "waiting 油漆工程", MoveInMoving: "waiting 油漆工程"}},
		{"the finish day still answers when a trade is missing", with(func(f *MoveInFacts) { f.TradesLeft, f.FinishOn = []string{"玻璃"}, "2027-03-31" }), map[MoveInKind]string{
			MoveInAppliances: "2027-03-18 after 水電/燈具", MoveInFurniture: "2027-04-01 finish unconfirmed", MoveInMoving: "2027-04-01 finish unconfirmed book 2027-03-11"}},
		{"a schedule without a signed quote needs the finishing trades", with(func(f *MoveInFacts) { f.ScopeKnown, f.Visits = false, []MoveInVisit{whole[3]} }), map[MoveInKind]string{
			MoveInCurtainMeasure: "", MoveInInternet: "", MoveInAppliances: "", MoveInCleaning: "", MoveInMoving: ""}},
		{"no visits at all", with(func(f *MoveInFacts) { f.Visits = nil }), map[MoveInKind]string{MoveInCurtainMeasure: "", MoveInCleaning: "", MoveInMoving: ""}},
		{"cleaning nobody scheduled follows the last crew", with(func(f *MoveInFacts) { f.Visits = whole[:4] }), map[MoveInKind]string{
			MoveInCleaning: "2027-03-18 after 水電/燈具", MoveInMoving: "2027-03-19 after 水電/燈具 book 2027-02-26"}},
		{"rough cleaning is not the final one", with(func(f *MoveInFacts) {
			f.Visits = append(whole[:4:4], confirmedVisit("清潔", "2027-03-07", "2027-03-07"))
		}), map[MoveInKind]string{
			MoveInCleaning: "2027-03-18 after 水電/燈具"}},
		{"a crew on hold has no day", with(func(f *MoveInFacts) {
			held := confirmedVisit("油漆", "2027-03-08", "2027-03-13")
			held.OnHold = true
			f.Visits = []MoveInVisit{whole[0], held}
		}), map[MoveInKind]string{MoveInInternet: "waiting 油漆", MoveInCleaning: "waiting 油漆"}},
		{"a day the designer fixed moves what follows", with(func(f *MoveInFacts) {
			f.Fixed = map[MoveInKind]string{MoveInCurtainMeasure: "2027-03-15", MoveInCleaning: "2027-03-25"}
		}), map[MoveInKind]string{MoveInCurtainMeasure: "2027-03-15 book 2027-03-08", MoveInCurtainInstall: "2027-03-29", MoveInCleaning: "2027-03-25 arranged", MoveInMoving: "2027-03-26 book 2027-03-05"}},
		{"curtains the designer arranges", with(func(f *MoveInFacts) {
			f.Visits = append(whole[:5:5], confirmedVisit("窗簾", "2027-03-24", "2027-03-24"))
		}), map[MoveInKind]string{
			MoveInCurtainInstall: "2027-03-24 arranged", MoveInMoving: "2027-03-21 after 清潔 book 2027-02-28"}},
		{"holidays are not working days", with(func(f *MoveInFacts) { f.Visits = []MoveInVisit{confirmedVisit("油漆", "2027-02-22", "2027-02-27")} }), map[MoveInKind]string{
			MoveInCurtainMeasure: "2027-03-02 after 油漆 book 2027-02-23", MoveInInternet: "2027-03-02 after 油漆 book 2027-02-16"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			got := moveInLines(test.facts)
			for kind, want := range test.want {
				if got[kind] != want {
					t.Errorf("%s = %q, want %q", kind, got[kind], want)
				}
			}
		})
	}
}
