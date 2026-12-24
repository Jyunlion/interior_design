package httpapi

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

type crewPinFixture struct {
	*crewContentFixture
	db      *sql.DB
	url     string
	drawing store.CaseDocument
	outlets []store.Outlet
}

func newCrewPinFixture(t *testing.T) *crewPinFixture {
	t.Helper()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	dataStore, err := store.Open(context.Background(), url, photos)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = dataStore.Close() })
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	tc := newTestClientWithStore(t, dataStore)
	tc.login()
	f := &crewPinFixture{db: db, url: url, crewContentFixture: &crewContentFixture{tc: tc, crew: tc.anonymous(), caseID: tc.newCase("王宅")}}
	f.input = store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-04", EndsOn: "2026-12-06"}
	f.id = tc.assign(f.caseID, f.input)
	f.caseLink = tc.assignmentLink(f.id)
	f.drawing = tc.uploadDocument(f.caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "image/png", planPNG, http.StatusCreated)
	f.outlets = tc.addOutlets(f.caseID, outletSpec("客廳", "雙插", 2, 30, "電視"), outletSpec("主臥", "單插", 1, 30, ""), outletSpec("廚房", "網路", 1, 30, "")).Outlets
	return f
}

func (f *crewPinFixture) pinOutlet(index int) int64 {
	f.tc.t.Helper()
	marks := f.tc.pin(f.drawing, at(store.PlanOutlet, f.outlets[index].ID), http.StatusCreated).Marks
	return marks[len(marks)-1].ID
}

func (f *crewPinFixture) finishPlacing() {
	f.tc.t.Helper()
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/pins-finished", f.drawing.ID), nil, http.StatusNoContent, nil)
}

func (f *crewPinFixture) move(pinID int64, x, y float64) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/plan-pins/%d", pinID), store.PlanPinChangeInput{X: x, Y: y}, http.StatusOK, nil)
}

func (f *crewPinFixture) remove(pinID int64) {
	f.tc.t.Helper()
	f.tc.do(http.MethodDelete, fmt.Sprintf("/api/plan-pins/%d", pinID), nil, http.StatusOK, nil)
}

func (f *crewPinFixture) told() []string {
	f.tc.t.Helper()
	change := f.row().ContentChange
	if change == nil {
		return []string{}
	}
	return pinNews(change.Pins)
}

func pinNews(changes []store.CrewPinChange) []string {
	news := []string{}
	for _, change := range changes {
		news = append(news, fmt.Sprintf("%s %d %s %s", change.Change, change.Number, change.Space, change.Title))
	}
	return news
}

func (f *crewPinFixture) assertTold(step string, want ...string) {
	f.tc.t.Helper()
	if got := f.told(); !slices.Equal(got, append([]string{}, want...)) {
		f.tc.t.Fatalf("%s: told %q, want %q", step, got, want)
	}
}

func TestNewMovedAndRemovedPinsAreNewsForTheCrew(t *testing.T) {
	t.Parallel()
	f := newCrewPinFixture(t)
	first := f.pinOutlet(0)
	f.finishPlacing()
	f.open()
	f.assertQuiet("the crew opened the link after the first pin")

	second := f.pinOutlet(1)
	f.assertQuiet("the designer is still placing pins")
	f.pinOutlet(2)
	f.finishPlacing()
	f.assertTold("two more outlets", "added 2 主臥 單插 ×1", "added 3 廚房 網路 ×1")
	if want := []store.CrewContentSection{store.CrewSectionPins}; !slices.Equal(f.reminded(), want) {
		t.Fatalf("home reminds about %v", f.reminded())
	}

	crew := f.open()
	if crew.ContentUpdate == nil || !slices.Equal(pinNews(crew.ContentUpdate.Pins), []string{"added 2 主臥 單插 ×1", "added 3 廚房 網路 ×1"}) || crew.ContentUpdate.Pins[0].DocumentID != crew.Plans[0].DocumentID {
		t.Fatalf("the crew is told %+v", crew.ContentUpdate)
	}
	for _, mark := range crew.Plans[0].Marks {
		for _, change := range crew.ContentUpdate.Pins {
			if change.PinID == mark.ID && change.Number != mark.Number {
				t.Errorf("pin %d is number %d on the drawing and %d in the text", mark.ID, mark.Number, change.Number)
			}
		}
	}
	f.assertQuiet("the crew looked")
	if f.row().ContentSeenAt == nil {
		t.Fatal("the designer cannot tell that the crew saw the new pins")
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/changes-seen", crewChangesSeenRequest{Seen: crew.ContentUpdate.Seen}, http.StatusOK, nil)

	f.move(second, 0.255, 0.745)
	f.finishPlacing()
	f.assertQuiet("a hair's breadth")
	f.move(second, 0.27, 0.75)
	f.remove(first)
	f.finishPlacing()
	f.assertTold("moved and removed", "moved 1 主臥 單插 ×1", "removed 0 客廳 雙插 ×2")
	f.move(second, 0.25, 0.75)
	f.finishPlacing()
	f.assertTold("moved back", "removed 0 客廳 雙插 ×2")
}

func TestAnUntouchedDrawingStopsHoldingPinNews(t *testing.T) {
	t.Parallel()
	f := newCrewPinFixture(t)
	f.open()
	f.pinOutlet(0)
	f.assertQuiet("still placing")
	if _, err := f.db.Exec(`UPDATE plan_pin_holds SET until = '2020-01-01T00:00:00Z'`); err != nil {
		t.Fatal(err)
	}
	f.assertTold("the app was closed without going back", "added 1 客廳 雙插 ×2")
	f.pinOutlet(1)
	f.assertTold("placing again keeps the news so far", "added 1 客廳 雙插 ×2")
}

func TestPinsOfOthersAreNoNews(t *testing.T) {
	t.Parallel()
	f := newCrewPinFixture(t)
	others := f.tc.uploadDocument(f.caseID, map[string]string{"title": "木作圖", "category": "drawing", "trades": "木作"}, "image/png", planPNG, http.StatusCreated)
	crack := f.tc.punchItem(f.caseID, store.PunchItemInput{Location: "主臥", Description: "牆面裂痕", Trade: "油漆"})
	leak := f.tc.punchItem(f.caseID, store.PunchItemInput{Location: "浴室", Description: "插座沒電", Trade: "水電工程"})
	lamp := f.tc.addSelection(f.caseID, store.SelectionInput{Location: "客廳", Item: "吊燈", Spec: "黑色", Trade: "水電"})
	link := f.tc.sentCabinets(f.caseID, cabinetSpec("玄關", "鞋櫃", 120))
	f.tc.confirmCabinets(link, store.CabinetsReply{}, http.StatusOK)
	f.open()
	f.tc.pin(f.drawing, note("業主預算很緊"), http.StatusCreated)
	f.tc.pin(f.drawing, at(store.PlanCabinet, f.tc.cabinets(f.caseID).Cabinets[0].ID), http.StatusCreated)
	f.tc.pin(f.drawing, at(store.PlanPunch, crack.ID), http.StatusCreated)
	f.tc.pin(f.drawing, at(store.PlanSelection, lamp.ID), http.StatusCreated)
	f.tc.pin(others, at(store.PlanOutlet, f.outlets[0].ID), http.StatusCreated)
	f.finishPlacing()
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/pins-finished", others.ID), nil, http.StatusNoContent, nil)
	f.assertQuiet("a note, a cabinet, a painter's defect, an undecided lamp and a carpenter's drawing")
	if update := f.open().ContentUpdate; update != nil {
		t.Fatalf("the crew is told about pins it may not see: %+v", update)
	}
	if f.row().ContentSeenAt != nil {
		t.Fatal("the crew saw no change, but the designer reads that it did")
	}

	defect := f.tc.pin(f.drawing, at(store.PlanPunch, leak.ID), http.StatusCreated).Marks
	f.tc.confirmSelections(f.caseID)
	f.finishPlacing()
	f.assertTold("its own defect and the chosen lamp", "added 1 客廳 吊燈", "added 2 浴室 插座沒電")
	f.open()
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/punch-items/%d", leak.ID), store.PunchItemInput{Location: "浴室", Description: "插座還是沒電", Trade: "水電工程"}, http.StatusOK, nil)
	f.assertQuiet("a reworded defect stays where it was")
	f.remove(defect[len(defect)-1].ID)
	f.finishPlacing()
	f.assertTold("the defect is no longer on the drawing", "removed 0 浴室 插座沒電")
	f.tc.do(http.MethodDelete, fmt.Sprintf("/api/punch-items/%d", leak.ID), nil, http.StatusNoContent, nil)
	f.assertQuiet("the defect itself is gone")
}

func TestPinsWaitingForACheckAreNoNews(t *testing.T) {
	t.Parallel()
	f := newCrewPinFixture(t)
	pin := f.pinOutlet(0)
	f.finishPlacing()
	f.open()
	f.drawing = f.tc.uploadDocument(f.caseID, map[string]string{"title": "平面圖", "category": "drawing", "groupId": fmt.Sprint(f.drawing.GroupID)}, "image/png", planPNG, http.StatusCreated)
	f.move(pin, 0.5, 0.5)
	f.finishPlacing()
	f.assertQuiet("the crew cannot see unchecked pins")
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/pins-checked", f.drawing.ID), nil, http.StatusOK, nil)
	f.assertTold("checked", "moved 1 客廳 雙插 ×2")
}

func TestPinsFromBeforeTheUpgradeAreNoNews(t *testing.T) {
	t.Parallel()
	f := newCrewPinFixture(t)
	f.pinOutlet(0)
	f.finishPlacing()
	f.open()
	if _, err := f.db.Exec(`UPDATE crew_content_views SET known = (known::jsonb - 'pins')::text, shown = (shown::jsonb - 'pins')::text`); err != nil {
		t.Fatal(err)
	}
	f.assertQuiet("the old server wrote no pins")
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	upgraded, err := store.Open(context.Background(), f.url, photos)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = upgraded.Close() }()
	f.assertQuiet("upgraded")
	f.pinOutlet(1)
	f.finishPlacing()
	f.assertTold("a pin after the upgrade", "added 2 主臥 單插 ×1")
}

func TestEveryViewerCountsItsOwnPins(t *testing.T) {
	t.Parallel()
	f := newCrewPinFixture(t)
	painter := f.tc.assignmentLink(f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-08", EndsOn: "2026-12-09"}))
	client := f.tc.sharedProgressToken(f.caseID)
	crack := f.tc.punchItem(f.caseID, store.PunchItemInput{Location: "主臥", Description: "牆面裂痕", Trade: "油漆"})
	f.tc.markShareSent(func() string {
		var list store.OutletList
		f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/share", f.caseID), nil, http.StatusOK, &list)
		return list.ShareToken
	}())
	first := f.pinOutlet(0)
	f.tc.pin(f.drawing, note("樑下 238"), http.StatusCreated)
	defect := f.tc.pin(f.drawing, at(store.PlanPunch, crack.ID), http.StatusCreated).Marks[2].ID
	last := f.pinOutlet(2)

	viewers := f.tc.drawingPlan(f.drawing).Viewers
	want := map[string][]int64{"": {first, last}, "水電": {first, last}, "油漆": {defect}}
	if len(viewers) != len(want) {
		t.Fatalf("viewers = %+v", viewers)
	}
	for _, viewer := range viewers {
		if !slices.Equal(viewer.PinIDs, want[viewer.Trade]) {
			t.Errorf("%q counts pins %v, want %v", viewer.Trade, viewer.PinIDs, want[viewer.Trade])
		}
	}
	for trade, token := range map[string]string{"": client, "水電": f.caseLink, "油漆": painter} {
		for index, mark := range f.tc.anonymous().sharedPlans(token)[0].Marks {
			if mark.Number != index+1 || mark.ID != want[trade][index] {
				t.Errorf("%q sees pin %d as number %d, want pin %d as number %d", trade, mark.ID, mark.Number, want[trade][index], index+1)
			}
		}
	}
}

func TestDefectsOnThePlanCarryAPhoto(t *testing.T) {
	t.Parallel()
	f := newCrewPinFixture(t)
	photo := f.tc.uploadPhoto(f.caseID)
	f.tc.punchItem(f.caseID, store.PunchItemInput{Location: "主臥", Description: "牆面裂痕", PhotoIDs: []int64{photo.ID}})
	items := f.tc.drawingPlan(f.drawing).Items
	if last := items[len(items)-1]; last.Kind != store.PlanPunch || last.PhotoID != photo.ID {
		t.Fatalf("defect to place = %+v", last)
	}
}

func TestDrawingThumbnailsComeFromTheRenderedPage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("縮圖")
	pdf := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	if pdf.Preview != "" {
		t.Fatalf("an unrendered PDF has preview %q", pdf.Preview)
	}
	tc.savePlanImage(pdf.ID, 1, "image/png", string(encodedPNG(t, 1200, 600)), http.StatusOK)
	var documents []store.CaseDocument
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/documents", caseID), nil, http.StatusOK, &documents)
	if documents[0].Preview == "" {
		t.Fatal("a rendered PDF has no preview")
	}
	if contentType, data := tc.fetch(fmt.Sprintf("/api/documents/%d/file?size=thumb&v=%s", pdf.ID, documents[0].Preview)); contentType != "image/jpeg" || len(data) > 20_000 {
		t.Fatalf("thumbnail = %s, %d bytes", contentType, len(data))
	}
}
