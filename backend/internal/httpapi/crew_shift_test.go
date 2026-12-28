package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shiftFixture struct {
	tc                                     *testClient
	caseID, otherID                        int64
	tiles, electric, wood, paint, cleaning int64
}

func newShiftFixture(t *testing.T) shiftFixture {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	create := func(name, finishOn string) int64 {
		var created store.CaseWithSummary
		tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name, "startOn": "2026-12-01", "finishOn": finishOn}, http.StatusCreated, &created)
		return created.ID
	}
	f := shiftFixture{tc: tc, caseID: create("林宅", "2026-12-16"), otherID: create("陳宅", "")}
	f.tiles = f.book(f.caseID, "泥作", "阿土", "2026-12-07", "2026-12-09")
	f.electric = f.book(f.caseID, "水電", "阿明", "2026-12-08", "2026-12-10")
	f.wood = f.book(f.caseID, "木作", "阿華", "2026-12-10", "2026-12-12")
	f.paint = f.book(f.caseID, "油漆", "阿彩", "2026-12-14", "2026-12-15")
	f.cleaning = f.book(f.caseID, "清潔", "阿潔", "2026-12-16", "2026-12-16")
	return f
}

func (f shiftFixture) book(caseID int64, trade, crewName, startsOn, endsOn string) int64 {
	f.tc.t.Helper()
	var visit store.CrewAssignment
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: trade, CrewName: crewName, StartsOn: startsOn, EndsOn: endsOn}, http.StatusCreated, &visit)
	return visit.ID
}

func (f shiftFixture) preview(more string) store.CrewShiftPlan {
	f.tc.t.Helper()
	var plan store.CrewShiftPlan
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/schedule/%d/shift?startsOn=2026-12-07&endsOn=2026-12-11%s", f.tiles, more), nil, http.StatusOK, &plan)
	return plan
}

func (f shiftFixture) input(version string, picked ...int64) store.CrewShiftInput {
	return store.CrewShiftInput{StartsOn: "2026-12-07", EndsOn: "2026-12-11", Picked: picked, Version: version}
}

func (f shiftFixture) shift(input store.CrewShiftInput, status int, target any) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/shift", f.tiles), input, status, target)
}

func (f shiftFixture) undo(key string, status int) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/shift-undo", f.caseID), store.CrewShiftUndoInput{Key: key}, status, nil)
}

func (f shiftFixture) visit(id int64) store.CrewAssignment {
	f.tc.t.Helper()
	visit, err := f.tc.store.GetCrewAssignment(f.tc.t.Context(), id)
	if err != nil {
		f.tc.t.Fatal(err)
	}
	return visit
}

func (f shiftFixture) dates() string {
	f.tc.t.Helper()
	dates := []string{}
	for _, id := range []int64{f.tiles, f.electric, f.wood, f.paint, f.cleaning} {
		visit := f.visit(id)
		dates = append(dates, visit.StartsOn[5:]+"~"+visit.EndsOn[5:])
	}
	return strings.Join(dates, " ")
}

func (f shiftFixture) crewConfirms(id int64, name string) {
	f.tc.t.Helper()
	crew, link := f.tc.anonymous(), f.tc.assignmentLink(id)
	var view shareView
	crew.do(http.MethodGet, "/api/share/"+link, nil, http.StatusOK, &view)
	crew.do(http.MethodPost, "/api/share/"+link+"/confirm", map[string]any{"name": name, "seen": []string{view.Fingerprint}}, http.StatusOK, nil)
}

const (
	bookedDates  = "12-07~12-09 12-08~12-10 12-10~12-12 12-14~12-15 12-16~12-16"
	shiftedDates = "12-07~12-11 12-08~12-10 12-12~12-15 12-16~12-17 12-18~12-18"
)

func TestShiftPreviewListsWhoMovesWhereTheyClashAndWhatNoLongerFits(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	f.book(f.otherID, "木作", "阿華", "2026-12-14", "2026-12-16")
	appointments, orders := fmt.Sprintf("/api/cases/%d/appointments", f.caseID), fmt.Sprintf("/api/cases/%d/material-orders", f.caseID)
	f.tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2026-12-11", StartsAt: "10:00", Title: "看木作"}, http.StatusCreated, nil)
	f.tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2026-12-11", Title: "選磚", Place: "建材行"}, http.StatusCreated, nil)
	f.tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2026-12-08", Title: "看泥作"}, http.StatusCreated, nil)
	f.tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "木地板", Trade: "木作", ExpectedOn: "2026-12-07"}, http.StatusCreated, nil)
	f.tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "角材", Trade: "木作", ExpectedOn: "2026-12-10"}, http.StatusCreated, nil)
	f.tc.do(http.MethodPost, orders, store.MaterialOrderInput{Item: "燈具", ExpectedOn: "2026-12-15"}, http.StatusCreated, nil)

	plan := f.preview("")
	if plan.CaseName != "林宅" || plan.Workdays != 2 || plan.FinishOn != "2026-12-16" || plan.LastEndsOn != "2026-12-18" {
		t.Fatalf("plan = %+v", plan)
	}
	got := []string{}
	for _, visit := range plan.Later {
		got = append(got, fmt.Sprintf("%s %s~%s picked=%t alongside=%t", visit.Trade, visit.To.StartsOn[5:], visit.To.EndsOn[5:], visit.Picked, visit.Alongside))
	}
	want := []string{
		"水電 12-08~12-10 picked=false alongside=true",
		"木作 12-12~12-15 picked=true alongside=false",
		"油漆 12-16~12-17 picked=true alongside=false",
		"清潔 12-18~12-18 picked=true alongside=false",
	}
	if !slices.Equal(got, want) {
		t.Fatalf("later = %v", got)
	}
	if clashes := plan.Later[1].Clashes; len(clashes) != 1 || clashes[0].CaseName != "陳宅" || !slices.Equal(clashes[0].Days, []string{"2026-12-14", "2026-12-15"}) {
		t.Fatalf("clashes = %+v", clashes)
	}
	if len(plan.Appointments) != 1 || plan.Appointments[0].Title != "看木作" || plan.Appointments[0].Now != (store.ShiftedTrade{Trade: "木作", StartsOn: "2026-12-12", EndsOn: "2026-12-15"}) {
		t.Fatalf("appointments = %+v", plan.Appointments)
	}
	if len(plan.Deliveries) != 2 || plan.Deliveries[0].Item != "木地板" || plan.Deliveries[0].DaysEarly != 5 || plan.Deliveries[1].Item != "燈具" || plan.Deliveries[1].Now.Trade != "油漆" {
		t.Fatalf("deliveries = %+v", plan.Deliveries)
	}
	if f.dates() != bookedDates {
		t.Fatalf("the preview changed the dates: %s", f.dates())
	}

	without := f.preview(fmt.Sprintf("&picked=%d", f.paint))
	if without.Later[1].Picked || !slices.Equal(without.Later[1].Overlaps, []string{"泥作"}) || without.Version == plan.Version {
		t.Fatalf("left out = %+v", without.Later[1])
	}
	none := f.preview("&picked=")
	if none.LastEndsOn != "2026-12-16" {
		t.Fatalf("nothing picked = %+v", none)
	}
}

func TestShiftPreviewIsRefusedWhenNothingHasToMove(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	path := fmt.Sprintf("/api/schedule/%d/shift", f.tiles)
	f.tc.do(http.MethodGet, path+"?startsOn=2026-12-08&endsOn=2026-12-09", nil, http.StatusBadRequest, nil)
	f.tc.do(http.MethodGet, path+"?startsOn=2026-12-08&endsOn=soon", nil, http.StatusBadRequest, nil)
	f.tc.do(http.MethodGet, path+"?startsOn=2026-12-12&endsOn=2026-12-10", nil, http.StatusBadRequest, nil)
	f.tc.do(http.MethodGet, path+"?startsOn=2026-12-07&endsOn=2026-12-11&picked=x", nil, http.StatusBadRequest, nil)
	f.tc.do(http.MethodGet, "/api/schedule/999999/shift?startsOn=2026-12-07&endsOn=2026-12-11", nil, http.StatusNotFound, nil)
	f.tc.anonymous().do(http.MethodGet, path+"?startsOn=2026-12-07&endsOn=2026-12-11", nil, http.StatusUnauthorized, nil)
	f.tc.do(http.MethodPost, "/api/share/"+f.tc.assignmentLink(f.tiles)+"/done", store.CrewDoneInput{Name: "阿土"}, http.StatusOK, nil)
	f.tc.do(http.MethodGet, path+"?startsOn=2026-12-07&endsOn=2026-12-11", nil, http.StatusConflict, nil)
}

func TestVisitsUnderWayOrWaitingForAnAnswerDoNotMove(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	f.tc.anonymous().do(http.MethodPost, "/api/share/"+f.tc.assignmentLink(f.wood)+"/reschedule", store.CrewRescheduleInput{Name: "阿華", StartsOn: "2026-12-11", Reason: "前一個工地延誤"}, http.StatusOK, nil)
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 7)
	plan := f.preview("")
	if len(plan.Later) != 3 || plan.Later[0].Trade != "木作" || !plan.Later[0].Asked || plan.Later[0].Picked || plan.Later[1].Trade != "油漆" {
		t.Fatalf("later = %+v", plan.Later)
	}
	f.shift(f.input(plan.Version, f.wood, f.paint, f.cleaning), http.StatusConflict, nil)
	f.shift(f.input(plan.Version, f.electric, f.paint, f.cleaning), http.StatusConflict, nil)
	if f.dates() != bookedDates {
		t.Fatalf("dates = %s", f.dates())
	}
}

func TestShiftMovesEveryPickedVisitTogetherAndTellsTheCrews(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	f.crewConfirms(f.wood, "阿華")
	plan := f.preview("")
	input := f.input(plan.Version, f.wood, f.paint, f.cleaning)
	input.FinishOn = "2026-12-18"
	f.shift(input, http.StatusBadRequest, nil)
	if f.dates() != bookedDates {
		t.Fatalf("a finish date without a reason moved the crews: %s", f.dates())
	}

	input.FinishReason = "泥作多 2 個工作天"
	var result store.ShiftNotice
	f.shift(input, http.StatusOK, &result)
	if f.dates() != shiftedDates {
		t.Fatalf("dates = %s", f.dates())
	}
	if len(result.Visits) != 4 || result.Visits[0].ID != f.tiles || result.Visits[0].ShareToken != "" || result.Visits[1].ShareToken == "" {
		t.Fatalf("visits = %+v", result.Visits)
	}
	wood := result.Visits[1]
	if wood.ConfirmedAt != nil || wood.DateChange == nil || wood.DateChange.StartsOn != "2026-12-10" || wood.MovedFrom.EndsOn != "2026-12-12" {
		t.Fatalf("the crew that had confirmed = %+v", wood)
	}
	if result.FinishChange == nil || result.FinishChange.FromOn != "2026-12-16" || result.FinishChange.ToOn != "2026-12-18" {
		t.Fatalf("finish change = %+v", result.FinishChange)
	}
	var link shareView
	f.tc.anonymous().do(http.MethodGet, "/api/share/"+wood.ShareToken, nil, http.StatusOK, &link)
	if link.Crew.DateChange == nil || link.Crew.StartsOn != "2026-12-12" {
		t.Fatalf("crew link = %+v", link.Crew)
	}
}

func TestShiftChangesNothingWhenTheScheduleMovedAfterThePreview(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	plan := f.preview("")
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.paint), store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿彩", StartsOn: "2026-12-15", EndsOn: "2026-12-15"}, http.StatusOK, nil)
	before := f.dates()
	var failure errorResponse
	f.shift(f.input(plan.Version, f.wood, f.paint, f.cleaning), http.StatusConflict, &failure)
	if f.dates() != before || !strings.Contains(failure.Message, "日期都還沒改") {
		t.Fatalf("dates = %s, message = %q", f.dates(), failure.Message)
	}
}

func TestShiftSavesTheRestOfTheEditedVisitWithTheNewDates(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	input := f.input(f.preview("").Version, f.wood, f.paint, f.cleaning)
	input.Visit = &store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", CrewPhone: "0912", StartsOn: "2026-12-07", EndsOn: "2026-12-11", Note: "加做壁癌"}
	var result store.ShiftNotice
	f.shift(input, http.StatusOK, &result)
	if visit := f.visit(f.tiles); visit.Note != "加做壁癌" || visit.CrewPhone != "0912" || f.dates() != shiftedDates {
		t.Fatalf("visit = %+v, dates = %s", visit, f.dates())
	}
	f.undo(result.Key, http.StatusNoContent)
	if visit := f.visit(f.tiles); visit.Note != "加做壁癌" || f.dates() != bookedDates {
		t.Fatalf("after undo visit = %+v, dates = %s", visit, f.dates())
	}
}

func TestUndoPutsBackDatesConfirmationsAndTheFinishDate(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	f.crewConfirms(f.wood, "阿華")
	f.crewConfirms(f.paint, "阿彩")
	input := f.input(f.preview("").Version, f.wood, f.paint, f.cleaning)
	input.FinishOn, input.FinishReason = "2026-12-18", "泥作多 2 個工作天"
	var result store.ShiftNotice
	f.shift(input, http.StatusOK, &result)
	f.tc.anonymous().do(http.MethodGet, "/api/share/"+f.tc.assignmentLink(f.paint), nil, http.StatusOK, nil)

	f.undo("another", http.StatusConflict)
	f.undo(result.Key, http.StatusNoContent)
	if f.dates() != bookedDates {
		t.Fatalf("dates = %s", f.dates())
	}
	if wood := f.visit(f.wood); wood.ConfirmedAt == nil || wood.ConfirmedBy != "阿華" || wood.DateChange != nil {
		t.Fatalf("a crew that saw nothing = %+v", wood)
	}
	if paint := f.visit(f.paint); paint.ConfirmedAt != nil || paint.DateChange == nil {
		t.Fatalf("a crew that saw the new date = %+v", paint)
	}
	var changes []store.FinishChange
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/finish-changes", f.caseID), nil, http.StatusOK, &changes)
	var restored store.CaseWithSummary
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", f.caseID), nil, http.StatusOK, &restored)
	if len(changes) != 0 || restored.FinishOn != "2026-12-16" {
		t.Fatalf("finish = %s, changes = %+v", restored.FinishOn, changes)
	}
	f.undo(result.Key, http.StatusConflict)
}

func TestUndoIsRefusedAfterAnotherChange(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	var result store.ShiftNotice
	f.shift(f.input(f.preview("").Version, f.wood, f.paint, f.cleaning), http.StatusOK, &result)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.cleaning), store.CrewAssignmentInput{Trade: "清潔", CrewName: "阿潔", StartsOn: "2026-12-19"}, http.StatusOK, nil)
	before := f.dates()
	f.undo(result.Key, http.StatusConflict)
	if f.dates() != before {
		t.Fatalf("dates = %s, want %s", f.dates(), before)
	}
}

func TestShiftKeepsASundayStartTickedInTheSameEdit(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	var plan store.CrewShiftPlan
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/schedule/%d/shift?startsOn=2026-12-06&endsOn=2026-12-11&sundayWork=true", f.tiles), nil, http.StatusOK, &plan)
	if plan.Moved.To.StartsOn != "2026-12-06" {
		t.Fatalf("moved = %+v", plan.Moved)
	}
	input := f.input(plan.Version, f.wood, f.paint, f.cleaning)
	input.StartsOn = "2026-12-06"
	input.Visit = &store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", SundayWork: true}
	f.shift(input, http.StatusOK, nil)
	if visit := f.visit(f.tiles); visit.StartsOn != "2026-12-06" || !visit.SundayWork {
		t.Fatalf("visit = %+v", visit)
	}
}

func TestClientHearsOfAShiftForTwoWeeksUnlessItIsUndone(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	var link shareLinkResponse
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", f.caseID), nil, http.StatusOK, &link)
	shiftedOn := func() string { return f.tc.anonymous().shareView(link.Token).Progress.ShiftedOn }
	if got := shiftedOn(); got != "" {
		t.Fatalf("before any shift: %q", got)
	}
	plan := f.preview("")
	if plan.WorkCalendar.OffReason("2026-12-25") == "" {
		t.Fatalf("the preview has no calendar: %+v", plan.WorkCalendar)
	}
	move := f.input(plan.Version, f.wood, f.paint, f.cleaning)
	f.shift(move, http.StatusOK, nil)
	today := shiftedOn()
	if today == "" {
		t.Fatal("the client page does not know about the shift")
	}
	f.undo(plan.Version, http.StatusNoContent)
	if got := shiftedOn(); got != "" {
		t.Fatalf("after undoing: %q", got)
	}
	f.shift(move, http.StatusOK, nil)
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 14)
	if got := shiftedOn(); got != today {
		t.Fatalf("after 14 days: %q, want %q", got, today)
	}
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 1)
	if got := shiftedOn(); got != "" {
		t.Fatalf("after 15 days: %q", got)
	}
}

func (f shiftFixture) notices(path string) []store.ShiftNotice {
	f.tc.t.Helper()
	var notices []store.ShiftNotice
	f.tc.do(http.MethodGet, path, nil, http.StatusOK, &notices)
	return notices
}

func TestShiftNoticeStaysOnEveryDeviceUntilEveryoneIsTold(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	const everywhere = "/api/shift-notices"
	ofCase, update := fmt.Sprintf("/api/cases/%d/shift-notices", f.caseID), fmt.Sprintf("/api/cases/%d/shift-notice", f.caseID)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", f.caseID), store.AppointmentInput{StartsOn: "2026-12-11", StartsAt: "10:00", Title: "看木作"}, http.StatusCreated, nil)
	if got := f.notices(everywhere); len(got) != 0 {
		t.Fatalf("before any shift = %+v", got)
	}
	input := f.input(f.preview("").Version, f.wood, f.paint, f.cleaning)
	input.Reason = strings.Repeat("晚", 501)
	f.shift(input, http.StatusBadRequest, nil)
	input.Reason = "泥作晚 2 個工作天"
	var shifted store.ShiftNotice
	f.shift(input, http.StatusOK, &shifted)
	if shifted.CaseName != "林宅" || shifted.Reason != input.Reason || shifted.Late == nil || !*shifted.Late || len(shifted.Appointments) != 1 || len(shifted.Sent) != 0 {
		t.Fatalf("shifted = %+v", shifted)
	}

	f.tc.do(http.MethodPost, update, store.ShiftNoticeInput{Key: shifted.Key}, http.StatusBadRequest, nil)
	f.tc.do(http.MethodPost, update, store.ShiftNoticeInput{Key: "another", Done: true}, http.StatusNoContent, nil)
	for _, who := range []string{"crew-阿土", "crew-阿華", "crew-阿土"} {
		f.tc.do(http.MethodPost, update, store.ShiftNoticeInput{Key: shifted.Key, Sent: who}, http.StatusNoContent, nil)
	}
	f.crewConfirms(f.paint, "阿彩")
	f.tc.do(http.MethodPost, "/api/share/"+f.tc.assignmentLink(f.tiles)+"/done", store.CrewDoneInput{Name: "阿土"}, http.StatusOK, nil)
	for _, path := range []string{everywhere, ofCase} {
		got := f.notices(path)
		if len(got) != 1 || !slices.Equal(got[0].Sent, []string{"crew-阿土", "crew-阿華"}) || len(got[0].Visits) != 3 {
			t.Fatalf("%s = %+v", path, got)
		}
		wood, paint := got[0].Visits[0], got[0].Visits[1]
		if wood.ID != f.wood || wood.StartsOn != "2026-12-12" || wood.MovedFrom.StartsOn != "2026-12-10" || paint.ConfirmedAt == nil || paint.ShareToken == "" {
			t.Fatalf("%s visits = %+v", path, got[0].Visits)
		}
	}
	visitOn := shifted.Appointments[0].StartsOn
	if visits := f.tc.visitsOn(visitOn); len(visits) != 1 || visits[0].Moving {
		t.Fatalf("before the client was told = %+v", visits)
	}
	f.tc.do(http.MethodPost, update, store.ShiftNoticeInput{Key: shifted.Key, Sent: "client"}, http.StatusNoContent, nil)
	if visits := f.tc.visitsOn(visitOn); !visits[0].Moving {
		t.Fatalf("the client was told the visit moves, yet %+v", visits)
	}
	if got := f.notices(fmt.Sprintf("/api/cases/%d/shift-notices", f.otherID)); len(got) != 0 {
		t.Fatalf("another case = %+v", got)
	}

	f.tc.do(http.MethodPost, update, store.ShiftNoticeInput{Key: shifted.Key, Done: true}, http.StatusNoContent, nil)
	if got := f.notices(everywhere); len(got) != 0 {
		t.Fatalf("after telling everyone = %+v", got)
	}
}

func TestShiftNoticeEndsWithTheUndoAnArchivedCaseOrAWeek(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	const everywhere = "/api/shift-notices"
	input := f.input(f.preview("").Version, f.wood, f.paint, f.cleaning)
	input.FinishOn, input.FinishReason = "2026-12-18", "泥作多 2 個工作天"
	f.shift(input, http.StatusOK, nil)
	got := f.notices(everywhere)
	if len(got) != 1 || got[0].FinishChange == nil || got[0].FinishChange.ToOn != "2026-12-18" || got[0].Late == nil || *got[0].Late {
		t.Fatalf("notices = %+v", got)
	}
	f.undo(input.Version, http.StatusNoContent)
	if got := f.notices(everywhere); len(got) != 0 {
		t.Fatalf("after undoing = %+v", got)
	}

	f.shift(input, http.StatusOK, nil)
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 6)
	if got := f.notices(everywhere); len(got) != 1 {
		t.Fatalf("after six days = %+v", got)
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", f.caseID), nil, http.StatusOK, nil)
	if got := f.notices(everywhere); len(got) != 0 {
		t.Fatalf("archived = %+v", got)
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/unarchive", f.caseID), nil, http.StatusOK, nil)
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 1)
	if got := f.notices(everywhere); len(got) != 0 {
		t.Fatalf("after a week = %+v", got)
	}
}
