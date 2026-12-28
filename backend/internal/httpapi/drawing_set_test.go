package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type drawingSetCase struct {
	*testClient
	id   int64
	path string
}

func newDrawingSetCase(t *testing.T) drawingSetCase {
	t.Helper()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	id := tc.newCase("林宅")
	return drawingSetCase{testClient: tc, id: id, path: fmt.Sprintf("/api/cases/%d/drawing-set", id)}
}

func (c drawingSetCase) set() store.DrawingSet {
	c.t.Helper()
	var set store.DrawingSet
	c.do(http.MethodGet, c.path, nil, http.StatusOK, &set)
	return set
}

func (c drawingSetCase) change(place string, input any) store.DrawingSet {
	c.t.Helper()
	var set store.DrawingSet
	c.do(http.MethodPut, c.path+place, input, http.StatusOK, &set)
	return set
}

func (c drawingSetCase) draw(title string, trades string) store.CaseDocument {
	c.t.Helper()
	return c.uploadDocument(c.id, map[string]string{"title": title, "category": "drawing", "trades": trades}, "application/pdf", "%PDF-1.4", http.StatusCreated)
}

func sheetLines(set store.DrawingSet) []string {
	lines := []string{}
	for _, sheet := range set.Sheets {
		line := fmt.Sprintf("%s %s", sheet.Name, sheet.State)
		if sheet.Need != nil {
			line += " " + sheet.Need.Trade + " " + sheet.Need.StartsOn
		}
		lines = append(lines, line)
	}
	return lines
}

func (c drawingSetCase) wantSheets(set store.DrawingSet, want ...string) {
	c.t.Helper()
	if got := sheetLines(set); !slices.Equal(got, want) {
		c.t.Fatalf("sheets = %q\nwant %q", got, want)
	}
}

func (c drawingSetCase) missingSheets() []string {
	c.t.Helper()
	for _, crew := range c.crewReadiness(c.id) {
		for _, gap := range crew.Gaps {
			if gap.Kind == store.GapDrawingMissing {
				return append([]string{crew.Trade}, gap.Names...)
			}
		}
	}
	return nil
}

func TestDrawingSetComparesTheTradesWithTheDrawings(t *testing.T) {
	t.Parallel()
	c := newDrawingSetCase(t)
	if empty := c.set(); empty.HasTrades || len(empty.Sheets) != 0 {
		t.Fatalf("a case without trades = %+v", empty)
	}
	wiring := c.assign(c.id, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-24", EndsOn: "2026-12-26"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-22", EndsOn: "2026-12-23"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "系統櫃", StartsOn: "2027-02-01", EndsOn: "2027-02-02"})
	c.wantSheets(c.set(), "拆除圖 missing 拆除 2026-12-22", "水電開關插座圖 missing 水電 2026-12-24", "天花燈具圖 missing 水電 2026-12-24", "系統櫃立面圖 missing 系統櫃 2027-02-01")
	if asked := c.missingSheets(); !slices.Equal(asked, []string{"拆除", "拆除圖"}) {
		t.Fatalf("a case without any drawing = %v", asked)
	}

	plan := c.draw("水電配置圖", "水電")
	if asked := c.missingSheets(); !slices.Equal(asked, []string{"拆除", "拆除圖"}) {
		t.Fatalf("asked = %v", asked)
	}
	if sheet := c.set().Sheets[1]; sheet.State != domain.SheetReady || len(sheet.Drawings) != 1 || sheet.Drawings[0].GroupID != plan.GroupID || sheet.Drawings[0].Crew != "" {
		t.Fatalf("wiring = %+v", sheet)
	}
	token := c.assignmentLink(wiring)
	*c.clock = c.clock.Add(time.Hour)
	c.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, nil)
	if crew := c.set().Sheets[1].Drawings[0].Crew; crew != store.SheetOpenedByCrew {
		t.Fatalf("crew sight = %q", crew)
	}

	c.change("/sheet", store.DrawingSheetInput{Kind: domain.SheetDemolition, Skipped: true})
	if asked := c.missingSheets(); !slices.Equal(asked, []string{"水電", "天花燈具圖"}) {
		t.Fatalf("asked after skipping = %v", asked)
	}
	c.addLights(c.id, store.LightSpec{Space: "客廳", Kind: "崁燈", Quantity: 6})
	c.wantSheets(c.set(), "拆除圖 skipped 拆除 2026-12-22", "水電開關插座圖 ready 水電 2026-12-24", "天花燈具圖 listed 水電 2026-12-24", "系統櫃立面圖 missing 系統櫃 2027-02-01")
	if asked := c.missingSheets(); asked != nil {
		t.Fatalf("the light list stands in for the drawing: %v", asked)
	}
	back := c.change("/sheet", store.DrawingSheetInput{Kind: domain.SheetDemolition})
	if back.Sheets[0].State != domain.SheetMissing {
		t.Fatalf("undone = %+v", back.Sheets[0])
	}
}

func TestDesignerCorrectsWhichSheetADrawingIs(t *testing.T) {
	t.Parallel()
	c := newDrawingSetCase(t)
	other := c.newCase("陳宅")
	c.assign(c.id, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-22", EndsOn: "2026-12-23"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "廚具", StartsOn: "2027-01-22", EndsOn: "2027-01-23"})
	photo := c.draw("IMG_0412", "")
	picked := c.change("/pick", store.DrawingPickInput{Kind: domain.SheetDemolition, GroupID: photo.GroupID, Is: true})
	c.wantSheets(picked, "拆除圖 ready 拆除 2026-12-22", "廚具圖 missing 廚具 2027-01-22")
	both := c.change("/pick", store.DrawingPickInput{Kind: domain.SheetKitchen, GroupID: photo.GroupID, Is: true})
	c.wantSheets(both, "拆除圖 ready 拆除 2026-12-22", "廚具圖 ready 廚具 2027-01-22")
	newer := c.uploadDocument(c.id, map[string]string{"groupId": fmt.Sprint(photo.GroupID)}, "application/pdf", "%PDF-1.4 v2", http.StatusCreated)
	c.wantSheets(c.set(), sheetLines(both)...)
	wrong := c.change("/pick", store.DrawingPickInput{Kind: domain.SheetDemolition, GroupID: newer.GroupID})
	c.wantSheets(wrong, "拆除圖 missing 拆除 2026-12-22", "廚具圖 ready 廚具 2027-01-22")

	c.do(http.MethodPut, c.path+"/pick", store.DrawingPickInput{Kind: "roof", GroupID: photo.GroupID, Is: true}, http.StatusBadRequest, nil)
	c.do(http.MethodPut, c.path+"/sheet", store.DrawingSheetInput{Kind: "roof", Skipped: true}, http.StatusBadRequest, nil)
	c.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/drawing-set/pick", other), store.DrawingPickInput{Kind: domain.SheetKitchen, GroupID: photo.GroupID, Is: true}, http.StatusBadRequest, nil)
	c.do(http.MethodGet, "/api/cases/999999/drawing-set", nil, http.StatusNotFound, nil)
	c.do(http.MethodPut, "/api/cases/999999/drawing-set/sheet", store.DrawingSheetInput{Kind: domain.SheetKitchen}, http.StatusNotFound, nil)
	c.anonymous().do(http.MethodGet, c.path, nil, http.StatusUnauthorized, nil)
}

func TestDrawingSetReadsTheLatestQuoteAndSignedChanges(t *testing.T) {
	t.Parallel()
	c := newDrawingSetCase(t)
	quote := c.newQuote(c.id)
	c.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{
		item("泥作", "浴室防水", "式", 1000, 30000), item("木作", "平釘天花板", "坪", 1000, 4000), item("設計監工", "監工", "式", 1000, 50000),
	}}, http.StatusOK, nil)
	c.wantSheets(c.set(), "天花燈具圖 missing")
	c.assign(c.id, store.CrewAssignmentInput{Trade: "木作工程", StartsOn: "2026-12-28", EndsOn: "2026-12-30"})
	c.wantSheets(c.set(), "天花燈具圖 missing 木作工程 2026-12-28")
	c.addSelection(c.id, store.SelectionInput{Location: "客廳", Item: "乳膠漆", Spec: "霧白", Trade: "油漆工程"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2027-01-28", EndsOn: "2027-01-30"})
	c.wantSheets(c.set(), "天花燈具圖 missing 木作工程 2026-12-28", "油漆色號 listed 油漆 2027-01-28")
}

func TestDrawingSetCountsOnlySignedChangesOfItsOwnCase(t *testing.T) {
	t.Parallel()
	c := newDrawingSetCase(t)
	ceiling := item("木作", "平釘天花板", "坪", 1000, 4000)
	c.decidedChangeOrder(c.newCase("隔壁棟"), "加做天花板", "別的案子", true, ceiling)
	c.decidedChangeOrder(c.id, "加做天花板", "還沒簽", false, ceiling)
	c.wantSheets(c.set())
	c.decidedChangeOrder(c.id, "加做天花板", "業主簽了", true, ceiling)
	c.wantSheets(c.set(), "天花燈具圖 missing")
	c.decidedChangeOrder(c.id, "取消天花板", "業主不做了", true, item("木作", "平釘天花板", "坪", -1000, 4000))
	c.wantSheets(c.set())
}

func (tc *testClient) sendsDrawingsOnLine(caseID int64) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/drawing-set/reminder", caseID), store.DrawingReminderInput{Off: true}, http.StatusOK, nil)
}

func (c drawingSetCase) missingByTrade() map[string][]string {
	c.t.Helper()
	missing := map[string][]string{}
	for _, crew := range c.crewReadiness(c.id) {
		for _, gap := range crew.Gaps {
			if gap.Kind == store.GapDrawingMissing {
				missing[crew.Trade] = gap.Names
			}
		}
	}
	return missing
}

func TestCaseWithoutDrawingsIsRemindedUntilTheDesignerTurnsItOff(t *testing.T) {
	t.Parallel()
	c := newDrawingSetCase(t)
	other := drawingSetCase{testClient: c.testClient, id: c.newCase("陳宅")}
	c.assign(c.id, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-18", EndsOn: "2026-12-30"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-24", EndsOn: "2026-12-26"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "廚具", StartsOn: "2026-12-25", EndsOn: "2026-12-25"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "系統櫃", StartsOn: "2027-02-01", EndsOn: "2027-02-02"})
	c.assign(other.id, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-22", EndsOn: "2026-12-23"})
	want := map[string][]string{"木作": {"天花燈具圖", "木作立面圖"}, "廚具": {"廚具圖"}}
	if missing := c.missingByTrade(); !reflect.DeepEqual(missing, want) {
		t.Fatalf("missing = %v, want %v", missing, want)
	}

	c.change("/sheet", store.DrawingSheetInput{Kind: domain.SheetKitchen, Skipped: true})
	if off := c.change("/reminder", store.DrawingReminderInput{Off: true}); !off.ReminderOff || len(off.Sheets) == 0 {
		t.Fatalf("turned off = %+v", off)
	}
	if missing := c.missingByTrade(); len(missing) != 0 {
		t.Fatalf("still reminded: %v", missing)
	}
	if missing := other.missingByTrade(); len(missing) != 1 {
		t.Fatalf("the other case = %v", missing)
	}
	if on := c.change("/reminder", store.DrawingReminderInput{}); on.ReminderOff {
		t.Fatalf("turned on = %+v", on)
	}
	delete(want, "廚具")
	if missing := c.missingByTrade(); !reflect.DeepEqual(missing, want) {
		t.Fatalf("back on = %v, want %v", missing, want)
	}
	c.do(http.MethodPut, "/api/cases/999999/drawing-set/reminder", store.DrawingReminderInput{Off: true}, http.StatusNotFound, nil)
	c.anonymous().do(http.MethodPut, c.path+"/reminder", store.DrawingReminderInput{Off: true}, http.StatusUnauthorized, nil)
}

func TestWrapUpListsWhatTheCrewsOfTomorrowMiss(t *testing.T) {
	t.Parallel()
	c := newDrawingSetCase(t)
	c.assign(c.id, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-21", EndsOn: "2026-12-26"})
	carpenter := c.assign(c.id, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-22", EndsOn: "2026-12-26"})
	c.assign(c.id, store.CrewAssignmentInput{Trade: "廚具", StartsOn: "2026-12-23", EndsOn: "2026-12-23"})
	wrapUp := c.dayWrapUp()
	want := []store.WrapUpMissingDrawings{{CaseID: c.id, CaseName: "林宅", Trades: []string{"木作"}, Names: []string{"天花燈具圖", "木作立面圖"}}}
	if !reflect.DeepEqual(wrapUp.MissingDrawings, want) || len(wrapUp.UnseenChanges) != 0 {
		t.Fatalf("missing = %+v, unseen = %+v", wrapUp.MissingDrawings, wrapUp.UnseenChanges)
	}

	first := c.draw("木作立面圖", "木作")
	if missing := c.dayWrapUp().MissingDrawings; len(missing) != 1 || !slices.Equal(missing[0].Names, []string{"天花燈具圖"}) {
		t.Fatalf("after one drawing = %+v", missing)
	}
	c.change("/reminder", store.DrawingReminderInput{Off: true})
	if missing := c.dayWrapUp().MissingDrawings; missing == nil || len(missing) != 0 {
		t.Fatalf("turned off = %+v", missing)
	}

	token := c.assignmentLink(carpenter)
	*c.clock = c.clock.Add(time.Hour)
	c.anonymous().sharedCrew(token)
	second := c.newDrawingVersion(c.id, first, map[string]string{"note": "櫃體加高"})
	c.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", carpenter), store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-22", EndsOn: "2026-12-26", Note: "先做主臥"}, http.StatusOK, nil)
	unseen := c.dayWrapUp().UnseenChanges
	if len(unseen) != 1 || unseen[0].CaseName != "林宅" || unseen[0].AssignmentID != carpenter || unseen[0].CrewName != "阿木" ||
		!slices.Equal(unseen[0].Drawings, []string{"木作立面圖 第 2 版"}) || !slices.Equal(unseen[0].Sections, []store.CrewContentSection{store.CrewSectionNote}) {
		t.Fatalf("unseen = %+v", unseen)
	}
	c.anonymous().sharedCrew(token)
	c.anonymous().do(http.MethodPost, "/api/share/"+token+"/drawing-views", store.DrawingViewInput{Name: "阿木", DocumentID: second.ID}, http.StatusOK, nil)
	if unseen = c.dayWrapUp().UnseenChanges; len(unseen) != 0 {
		t.Fatalf("after looking = %+v", unseen)
	}
	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.id), nil, http.StatusOK, nil)
	if wrapUp = c.dayWrapUp(); len(wrapUp.MissingDrawings)+len(wrapUp.UnseenChanges) != 0 {
		t.Fatalf("archived = %+v", wrapUp)
	}
}
