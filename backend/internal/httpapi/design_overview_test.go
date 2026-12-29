package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDesignOverviewTellsHowFarEachPieceOfDesignWorkIs(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	overview := func() store.DesignOverview {
		t.Helper()
		var found store.DesignOverview
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", caseID), nil, http.StatusOK, &found)
		return found
	}
	if empty := overview(); empty.NextVisit != nil || empty.Agreement != nil || empty.Steps.Total != 0 || empty.Meetings != 0 || len(empty.Final.Open) != 0 || len(empty.Final.Absent) == 0 {
		t.Fatalf("new case = %+v", empty)
	}

	for _, day := range []string{"2026-12-20", "2026-12-04"} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: day, StartsAt: "14:00", Title: "丈量 " + day}, http.StatusCreated, nil)
	}
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{HeldOn: "2026-12-01", Title: "初訪", Body: "廚房改 L 型"}, http.StatusCreated, &note)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, nil)
	tc.sentAgreement(caseID, agreementInput())
	for _, step := range []store.DesignStepInput{{Name: "丈量", DueOn: "2026-12-04", Done: true}, {Name: "平面圖", DueOn: "2026-12-10"}} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", caseID), step, http.StatusCreated, nil)
	}
	tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰", Trade: "泥作"})

	got := overview()
	if got.NextVisit == nil || got.NextVisit.StartsOn != "2026-12-04" || got.Meetings != 1 || got.MeetingsWaiting != 1 {
		t.Errorf("meetings = %+v, next visit %+v", got, got.NextVisit)
	}
	if got.Agreement == nil || got.Agreement.Status != store.DesignAgreementSent || got.Agreement.Expired {
		t.Errorf("agreement = %+v", got.Agreement)
	}
	if want := (store.DesignStepsOverview{Total: 2, Finished: 1, NextName: "平面圖", NextOn: "2026-12-10"}); got.Steps != want {
		t.Errorf("steps = %+v, want %+v", got.Steps, want)
	}
	if len(got.Final.Open) != 1 || got.Final.Open[0].Kind != store.GapSelections {
		t.Errorf("open = %+v", got.Final.Open)
	}
	tc.do(http.MethodGet, "/api/cases/999999/design-overview", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", caseID), nil, http.StatusUnauthorized, nil)
}

func TestDesignOverviewCountsTheSpacesTheListShows(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	count := func() int {
		t.Helper()
		var found store.DesignOverview
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", caseID), nil, http.StatusOK, &found)
		return found.Spaces
	}
	if got := count(); got != 0 {
		t.Fatalf("new case has %d spaces", got)
	}
	tc.measureRooms(caseID, store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400}, store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330})
	tc.fillSpaces(caseID, "一")
	tc.addSelection(caseID, store.SelectionInput{Location: "書房窗邊", Item: "捲簾", Spec: "米白"})
	tc.sentProposal(caseID, proposalInput(boardOf("木質", "小孩房", tc.uploadPhoto(caseID).ID), boardOf("純白", "和室", tc.uploadPhoto(caseID).ID)))
	tc.confirmedQuoteVersion(caseID, placedItem("後陽台", "防水", 30000), placedItem("主浴", "馬桶", 9000), placedItem("", "清運", 5000))
	order := map[string]any{"title": "追加", "items": []map[string]any{placedItem("儲藏室", "層板", 4000)}}
	var added store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), order, http.StatusCreated, &added)
	listed := tc.spaces(caseID)
	rooms := 0
	for _, space := range listed.Spaces {
		if space.Kind == store.SpaceRoom {
			rooms++
		}
	}
	if got := count(); got != rooms || got < 7 {
		t.Fatalf("overview says %d spaces, the list shows %d rooms: %v", got, rooms, spaceNames(listed))
	}
}

func TestDesignOverviewCountsTheRoomsWhoseSurfacesAreNotChosenYet(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	expect := func(step string, begun, unchosen int) {
		t.Helper()
		var found store.DesignOverview
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", caseID), nil, http.StatusOK, &found)
		if found.SurfaceSpaces != begun || found.SurfaceSpacesUnchosen != unchosen {
			t.Errorf("%s: %d rooms begun and %d not filled, want %d and %d", step, found.SurfaceSpaces, found.SurfaceSpacesUnchosen, begun, unchosen)
		}
	}
	chosen := func(space string, finish store.SurfaceFinishSpec) []store.SurfaceInput {
		return []store.SurfaceInput{surfaceOf(space, store.SurfaceFloor, finish), surfaceOf(space, store.SurfaceWall, finish), surfaceOf(space, store.SurfaceCeiling, finish), surfaceOf(space, store.SurfaceSkirting, finish)}
	}
	own, skipped := store.SurfaceFinishSpec{Material: "得利 A123"}, store.SurfaceFinishSpec{Skipped: true}

	expect("nothing measured", 0, 0)
	tc.measureRooms(caseID, store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400, HeightCm: 280}, store.MeasurementInput{Name: "主臥", LengthCm: 400, WidthCm: 300})
	expect("nothing chosen", 0, 2)
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("客廳", store.SurfaceFloor, own), surfaceOf("主臥", store.SurfaceFloor, own))
	expect("one surface in every room", 2, 2)
	tc.saveSurfaces(caseID, http.StatusOK, chosen("客廳", own)...)
	expect("one room filled", 2, 1)
	tc.saveSurfaces(caseID, http.StatusOK, chosen("主臥", skipped)...)
	expect("every room filled", 2, 0)
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("客廳", store.SurfaceFloor, store.SurfaceFinishSpec{Part: "窗邊", WidthCm: 100, HeightCm: 100, Material: "石材"}))
	expect("only part of a floor chosen", 2, 1)
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("客廳", store.SurfaceFloor, store.SurfaceFinishSpec{Part: "整面", WidthCm: 500, HeightCm: 400, Material: "石材"}))
	expect("the parts cover the floor", 2, 0)
	tile := tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "地磚", Spec: "霧面灰"})
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("客廳", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: tile.ID}))
	expect("the floor is a selection", 2, 0)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", tile.ID), nil, http.StatusNoContent, nil)
	expect("that selection is deleted", 2, 1)
}
