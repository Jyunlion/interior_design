package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (f *crewContentFixture) needs(id int64) (listed bool, needs []store.CrewNeed) {
	f.tc.t.Helper()
	for _, visit := range f.openVisits().Schedule.Finished {
		if visit.ID == id {
			return true, visit.Needs
		}
	}
	return false, nil
}

func (f *crewContentFixture) assertNeeds(step string, want ...store.CrewNeed) {
	f.tc.t.Helper()
	listed, needs := f.needs(f.id)
	if fmt.Sprint(needs) != fmt.Sprint(want) || !listed && len(want) > 0 {
		f.tc.t.Fatalf("%s: listed %v, needs %+v, want %+v", step, listed, needs, want)
	}
}

func (f *crewContentFixture) days(days int) {
	*f.tc.clock = f.tc.clock.AddDate(0, 0, days)
	f.tc.login()
}

func TestFinishedVisitStaysOnMyScheduleWhileTheCrewStillHasSomethingToDo(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	tc := f.tc
	rework := func(note string) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.id), store.CrewReworkInput{Note: note}, http.StatusOK, nil)
	}
	f.open()
	f.finish()
	*f.tc.clock = f.tc.clock.Add(time.Minute)
	if view := f.openVisits(); len(view.Schedule.Visits) != 0 || len(view.Schedule.Finished) != 1 || view.Schedule.Finished[0].CrewToken != f.caseLink || view.Schedule.Finished[0].DoneOn != taipeiDay(*tc.clock) {
		t.Fatalf("just finished: %+v", view.Schedule)
	}
	f.assertNeeds("nothing left")
	f.days(15)
	if listed, _ := f.needs(f.id); listed {
		t.Fatal("a finished visit with nothing left must leave after two weeks")
	}

	f.save(func(input *store.CrewAssignmentInput) { input.Standards = []string{"管線走天花"} })
	changed := store.CrewNeed{Kind: store.CrewNeedsReading, Sections: []store.CrewContentSection{store.CrewSectionStandards}}
	f.assertNeeds("changed after done", changed)
	rework("門檻要重新收邊")
	f.assertNeeds("rework requested", store.CrewNeed{Kind: store.CrewNeedsRework}, changed)
	if view := f.open(); view.ContentUpdate == nil {
		t.Fatal("the rework page must say what changed")
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/rework-done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	f.assertNeeds("rework done")
	rework("再補一次")
	if update := f.open().ContentUpdate; update != nil {
		t.Fatalf("changes already built must not come back with the next rework: %+v", update)
	}
	f.assertNeeds("second rework", store.CrewNeed{Kind: store.CrewNeedsRework})
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/rework-done", map[string]any{"name": "阿明"}, http.StatusOK, nil)

	item := tc.punchItem(f.caseID, store.PunchItemInput{Location: "浴室", Trade: "水電工程", Description: "插座鬆動"})
	tc.punchItem(f.caseID, store.PunchItemInput{Location: "客廳", Trade: "油漆", Description: "補漆"})
	f.assertNeeds("open defect", store.CrewNeed{Kind: store.CrewNeedsPunchFix, Count: 1})
	f.crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/punch-items/%d/fix", f.caseLink, item.ID), store.PunchFixInput{Name: "阿明"}, http.StatusOK, nil)
	f.assertNeeds("defect reported fixed")

	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/crew-claims", map[string]any{"name": "阿明", "amount": 5000, "description": "配管"}, http.StatusCreated, nil)
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", f.caseID), nil, http.StatusOK, &claims)
	f.assertNeeds("claim waiting for the designer")
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", claims[0].ID), map[string]any{"reason": "扣掉材料"}, http.StatusOK, nil)
	f.assertNeeds("returned claim", store.CrewNeed{Kind: store.CrewNeedsResubmit, Count: 1})
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/crew-claims", map[string]any{"name": "阿明", "amount": 4000, "description": "配管", "resubmittedFrom": claims[0].ID}, http.StatusCreated, nil)
	f.assertNeeds("resubmitted")

	f.save(func(input *store.CrewAssignmentInput) { input.PhotoList = []string{"配管", "試壓"} })
	f.assertNeeds("cover-up photos", store.CrewNeed{Kind: store.CrewNeedsPhotos, Count: 2})
	f.confirmDone(true)
	f.assertNeeds("confirmed")

	pay := int64(30000)
	f.save(func(input *store.CrewAssignmentInput) { input.AgreedPay = &pay })
	f.assertNeeds("pay left to claim", store.CrewNeed{Kind: store.CrewNeedsClaim})
	var raw json.RawMessage
	f.crew.do(http.MethodGet, "/api/share/"+f.visitLink, nil, http.StatusOK, &raw)
	for _, secret := range []string{"30000", "26000", "4000", "扣掉材料", "插座鬆動", "門檻", "管線走天花", "林小姐"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("my schedule leaks %q: %s", secret, raw)
		}
	}
	tc.addExpense(f.caseID, store.ExpenseInput{SpentOn: "2026-12-16", Payee: "阿明", Trade: "水電", Amount: 26000})
	f.assertNeeds("the designer already recorded the rest of the pay")

	f.confirmDone(false)
	rework("最後一次")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", f.caseID), nil, http.StatusOK, nil)
	if listed, _ := f.needs(f.id); listed {
		t.Fatal("archived cases must not be listed")
	}
}

func TestUpcomingVisitSaysWhatChangedOnMyScheduleUntilTheCrewReadIt(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	drawing := f.tc.uploadDocument(f.caseID, map[string]string{"title": "配電圖", "category": "drawing", "trades": "水電"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配主臥" })
	assert := func(step string, want ...store.CrewContentSection) {
		t.Helper()
		sections := []store.CrewContentSection{}
		for _, need := range scheduleVisit(t, f.openVisits(), f.id).Needs {
			sections = append(sections, need.Sections...)
		}
		if !slices.Equal(sections, want) {
			t.Fatalf("%s: my schedule says %v, want %v", step, sections, want)
		}
	}
	assert("never opened the case link")
	*f.tc.clock = f.tc.clock.Add(time.Hour)
	f.open()
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配客廳" })
	version := f.tc.newDrawingVersion(f.caseID, drawing, map[string]string{"note": "迴路改了", "trades": "水電"})
	assert("note and drawing changed", store.CrewSectionNote, store.CrewSectionDrawings)
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/changes-seen", map[string]string{"seen": f.open().ContentUpdate.Seen}, http.StatusOK, nil)
	assert("read the note", store.CrewSectionDrawings)
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/drawing-views", store.DrawingViewInput{Name: "阿明", DocumentID: version.ID}, http.StatusOK, nil)
	assert("read the drawing")
}

func TestDefectsFollowTheCrewThatWouldGetThem(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.finish()
	*f.tc.clock = f.tc.clock.Add(time.Minute)
	f.tc.punchItem(f.caseID, store.PunchItemInput{Location: "浴室", Trade: "水電", Description: "插座鬆動"})
	defect := store.CrewNeed{Kind: store.CrewNeedsPunchFix, Count: 1}
	f.assertNeeds("own defect", defect)
	later := f.input
	later.StartsOn = f.tc.clock.AddDate(0, 0, 10).Format(time.DateOnly)
	later.EndsOn = later.StartsOn
	second := f.tc.assign(f.caseID, later)
	f.assertNeeds("moved to the next visit")
	if visit := scheduleVisit(t, f.openVisits(), second); fmt.Sprint(visit.Needs) != fmt.Sprint([]store.CrewNeed{defect}) {
		t.Fatalf("next visit needs = %+v", visit.Needs)
	}
	later.CrewName = "阿新"
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", second), later, http.StatusOK, nil)
	if view := f.openVisits(); len(view.Schedule.Visits) != 0 {
		t.Fatalf("a replaced crew still sees the visit: %+v", view.Schedule.Visits)
	}
	f.assertNeeds("another crew took over the trade")
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.id), store.CrewReworkInput{Note: "補"}, http.StatusOK, nil)
	f.assertNeeds("rework", store.CrewNeed{Kind: store.CrewNeedsRework})
}
