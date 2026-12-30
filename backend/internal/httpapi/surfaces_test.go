package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func surfaceOf(space string, surface store.SurfaceKind, finishes ...store.SurfaceFinishSpec) store.SurfaceInput {
	return store.SurfaceInput{Space: space, Surface: surface, Finishes: finishes}
}

func surfaceItem(kind string, quantityMilli, amount int64) map[string]any {
	line := item("油漆", "壁面乳膠漆", "坪", quantityMilli, 900)
	line["surfaceKind"], line["surfaceAmount"], line["listDetail"] = kind, amount, "主臥 5.4 坪（含損耗 10%）"
	return line
}

func (tc *testClient) saveSurfaces(caseID int64, wantStatus int, surfaces ...store.SurfaceInput) store.SurfaceSchedule {
	tc.t.Helper()
	var schedule store.SurfaceSchedule
	var out any
	if wantStatus == http.StatusOK {
		out = &schedule
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/surfaces", caseID), store.SurfacesInput{Surfaces: surfaces}, wantStatus, out)
	return schedule
}

func (tc *testClient) surfaces(caseID int64) store.SurfaceSchedule {
	tc.t.Helper()
	var schedule store.SurfaceSchedule
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/surfaces", caseID), nil, http.StatusOK, &schedule)
	return schedule
}

func (tc *testClient) measureRooms(caseID int64, rooms ...store.MeasurementInput) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), measurementsRequest{Items: rooms}, http.StatusOK, nil)
}

func surfaceLines(schedule store.SurfaceSchedule) string {
	lines := make([]string, len(schedule.Finishes))
	for i, finish := range schedule.Finishes {
		lines[i] = fmt.Sprintf("%s/%s/%s sel=%d %q %d%% %dx%d skip=%t", finish.Space, finish.Surface, finish.Part, finish.SelectionID, finish.Material, finish.WastePercent, finish.WidthCm, finish.HeightCm, finish.Skipped)
	}
	return strings.Join(lines, "\n")
}

func TestSurfacesReplaceOneSurfaceAtATime(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.measureRooms(caseID, store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400, HeightCm: 280}, store.MeasurementInput{Name: "主臥", LengthCm: 400, WidthCm: 300})
	floor := tc.addSelection(caseID, store.SelectionInput{Location: "全室", Item: "木地板", Spec: "橡木", Trade: "木作"})

	saved := tc.saveSurfaces(caseID, http.StatusOK,
		surfaceOf("主臥", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: floor.ID, Material: "不會留下", WastePercent: 10}),
		surfaceOf("客廳", store.SurfaceWall, store.SurfaceFinishSpec{Material: " 得利 A123 "}, store.SurfaceFinishSpec{Part: "主牆", WidthCm: 300, HeightCm: 280}),
		surfaceOf("客廳", store.SurfaceSkirting, store.SurfaceFinishSpec{Skipped: true, Material: "x", WastePercent: 5}, store.SurfaceFinishSpec{Part: "櫃體", WidthCm: 200, HeightCm: 9, Skipped: true}))
	want := strings.Join([]string{
		`客廳/wall/ sel=0 "得利 A123" 0% 0x0 skip=false`,
		`客廳/wall/主牆 sel=0 "" 0% 300x280 skip=false`,
		`客廳/skirting/ sel=0 "" 0% 0x0 skip=true`,
		`客廳/skirting/櫃體 sel=0 "" 0% 200x0 skip=true`,
		fmt.Sprintf(`主臥/floor/ sel=%d "" 10%% 0x0 skip=false`, floor.ID),
	}, "\n")
	if got := surfaceLines(saved); got != want || len(saved.Rooms) != 2 {
		t.Fatalf("saved surfaces:\n%s\nwant:\n%s", got, want)
	}

	saved = tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("客廳", store.SurfaceWall), surfaceOf("客廳", store.SurfaceSkirting, store.SurfaceFinishSpec{}))
	if got := surfaceLines(saved); got != fmt.Sprintf(`主臥/floor/ sel=%d "" 10%% 0x0 skip=false`, floor.ID) {
		t.Fatalf("cleared surfaces:\n%s", got)
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/surfaces", caseID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/999999/surfaces", nil, http.StatusNotFound, nil)
}

func TestSurfacesRejectWhatCannotBeBuilt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, other := tc.newCase("陳宅"), tc.newCase("林宅")
	elsewhere := tc.addSelection(other, store.SelectionInput{Item: "木地板", Spec: "橡木"})
	own := store.SurfaceFinishSpec{Material: "白漆"}
	for name, surfaces := range map[string][]store.SurfaceInput{
		"nothing":                   {},
		"no space":                  {surfaceOf(" ", store.SurfaceWall, own)},
		"unknown surface":           {surfaceOf("客廳", "roof", own)},
		"same surface twice":        {surfaceOf("客廳", store.SurfaceWall, own), surfaceOf("客廳", store.SurfaceWall, own)},
		"same part twice":           {surfaceOf("客廳", store.SurfaceWall, own, own)},
		"part without a size":       {surfaceOf("客廳", store.SurfaceWall, store.SurfaceFinishSpec{Part: "主牆", WidthCm: 300})},
		"too much waste":            {surfaceOf("客廳", store.SurfaceWall, store.SurfaceFinishSpec{Material: "白漆", WastePercent: 51})},
		"selection of another case": {surfaceOf("客廳", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: elsewhere.ID})},
	} {
		t.Run(name, func(t *testing.T) { tc.saveSurfaces(caseID, http.StatusBadRequest, surfaces...) })
	}
	if left := tc.surfaces(caseID).Finishes; len(left) != 0 {
		t.Fatalf("refused surfaces were saved: %+v", left)
	}
}

func TestSurfaceChoiceShowsThePhotoOnceTheClientHasChosen(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	photo := tc.uploadPhoto(caseID)
	tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "木地板", Spec: "橡木", Trade: "木作", PhotoIDs: []int64{photo.ID}})
	if waiting := tc.surfaces(caseID).Choices[0]; waiting.PhotoID != 0 {
		t.Fatalf("an undecided surface already shows a sample: %+v", waiting)
	}
	tc.confirmSelections(caseID)
	if chosen := tc.surfaces(caseID).Choices[0]; chosen.PhotoID != photo.ID {
		t.Fatalf("chosen surface shows photo %d, want %d", chosen.PhotoID, photo.ID)
	}
}

func TestSurfaceChoicesFollowTheSelectionPlace(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	place := store.SelectionInput{Location: "客廳", Item: "木地板", Spec: "橡木", Trade: "木作"}
	first := tc.addSelection(caseID, place)
	place.Spec = "胡桃"
	second := tc.addSelection(caseID, place)
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("客廳", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: first.ID}))
	assertChoice := func(step string, want store.SurfaceChoice) {
		t.Helper()
		schedule := tc.surfaces(caseID)
		want.Location, want.Item, want.Trade = "客廳", "木地板", "木作"
		if !slices.Equal(schedule.Choices, []store.SurfaceChoice{want}) || schedule.Finishes[0].SelectionID != want.ID {
			t.Fatalf("%s: choices %+v, finishes %+v, want %+v", step, schedule.Choices, schedule.Finishes, want)
		}
	}
	assertChoice("two options", store.SurfaceChoice{ID: first.ID, Spec: "橡木", Options: 2, Status: store.SurfaceChoiceWaiting})

	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", first.ID), nil, http.StatusNoContent, nil)
	assertChoice("one option deleted", store.SurfaceChoice{ID: second.ID, Spec: "胡桃", Options: 1, Status: store.SurfaceChoiceWaiting})
	tc.confirmSelections(caseID)
	assertChoice("confirmed", store.SurfaceChoice{ID: second.ID, Spec: "胡桃", Options: 1, Status: store.SurfaceChoiceConfirmed})

	place.Spec = "柚木"
	third := tc.addSelection(caseID, place)
	assertChoice("asked again", store.SurfaceChoice{ID: second.ID, Spec: "胡桃", Options: 1, Status: store.SurfaceChoiceConfirmed})
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", third.ID), nil, http.StatusNoContent, nil)
	assertChoice("asked again and taken away", store.SurfaceChoice{ID: second.ID, Spec: "胡桃", Options: 1, Status: store.SurfaceChoiceConfirmed})
}

func TestRenamedRoomKeepsItsSurfaces(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	living, bedroom := store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400}, store.MeasurementInput{Name: "次臥", LengthCm: 300, WidthCm: 300}
	tc.measureRooms(caseID, living, bedroom)
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("次臥", store.SurfaceWall, store.SurfaceFinishSpec{Material: "白漆"}))
	bedroom.Name = "書房"
	tc.measureRooms(caseID, bedroom, living)
	if finishes := tc.surfaces(caseID).Finishes; len(finishes) != 1 || finishes[0].Space != "書房" {
		t.Fatalf("surfaces after renaming the room: %+v", finishes)
	}
	tc.measureRooms(caseID, living)
	if finishes := tc.surfaces(caseID).Finishes; len(finishes) != 1 || finishes[0].Space != "書房" {
		t.Fatalf("surfaces of a room that is not measured any more: %+v", finishes)
	}
}

func TestCrewAndClientSeeSurfacesOnlyOfConfirmedSelections(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.measureRooms(caseID, store.MeasurementInput{Name: "主浴", LengthCm: 200, WidthCm: 200, HeightCm: 240}, store.MeasurementInput{Name: "客浴", LengthCm: 200, WidthCm: 150, HeightCm: 240})
	tile := tc.addSelection(caseID, store.SelectionInput{Location: "浴室", Item: "壁磚", Spec: "霧面灰", Trade: "泥作"})
	paint := tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "天花漆", Spec: "防霉白", Trade: "油漆"})
	tc.saveSurfaces(caseID, http.StatusOK,
		surfaceOf("客浴", store.SurfaceWall, store.SurfaceFinishSpec{SelectionID: tile.ID, WastePercent: 10}),
		surfaceOf("主浴", store.SurfaceWall, store.SurfaceFinishSpec{SelectionID: tile.ID}, store.SurfaceFinishSpec{Part: "鏡櫃後面", WidthCm: 80, HeightCm: 70, Skipped: true}, store.SurfaceFinishSpec{Part: "淋浴區", WidthCm: 90, HeightCm: 240, Material: "只有設計師知道"}),
		surfaceOf("主浴", store.SurfaceCeiling, store.SurfaceFinishSpec{SelectionID: paint.ID}))
	link := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	progress := tc.progressToken(caseID)
	if shown := tc.crewSelections(link); len(shown) != 1 || !shown[0].Waiting || shown[0].Surfaces != nil {
		t.Fatalf("crew sees surfaces before the client confirmed: %+v", shown)
	}
	if agreed := tc.agreedDesign(progress); len(agreed.Spaces) != 0 {
		t.Fatalf("client sees undecided surfaces: %+v", agreed.Spaces)
	}

	tc.confirmSelections(caseID)
	want := []string{"主浴 牆面（不含鏡櫃後面、淋浴區）", "客浴 牆面"}
	if shown := tc.crewSelections(link); len(shown) != 1 || !slices.Equal(shown[0].Surfaces, want) {
		t.Fatalf("crew surfaces = %+v, want %v", shown, want)
	}
	agreed := map[string][]string{}
	for _, space := range tc.agreedDesign(progress).Spaces {
		for _, selection := range space.Selections {
			agreed[selection.Item] = selection.Surfaces
		}
	}
	if !slices.Equal(agreed["壁磚"], want) || !slices.Equal(agreed["天花漆"], []string{"主浴 天花"}) {
		t.Fatalf("client surfaces = %v", agreed)
	}
	for _, path := range []string{link, progress, progress + "/final"} {
		if _, body := tc.anonymous().shareGet("/api/share/" + path); strings.Contains(body, "只有設計師知道") || strings.Contains(body, "wastePercent") {
			t.Fatalf("%s shows the designer's own surface notes: %s", path, body)
		}
	}

	extra := int64(3000)
	priced := tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "大理石", Trade: "泥作", PriceDelta: &extra})
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("客浴", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: priced.ID}))
	*tc.clock = tc.clock.Add(1)
	tc.confirmSelections(caseID)
	for _, selection := range tc.crewSelections(link) {
		if selection.Item == "地磚" && (!selection.PriceUnsigned || selection.Surfaces != nil) {
			t.Fatalf("crew sees where to lay a material whose price is not signed: %+v", selection)
		}
	}
	if choices := tc.surfaces(caseID).Choices; choices[len(choices)-1].Status != store.SurfaceChoiceUnsigned {
		t.Fatalf("choices = %+v", choices)
	}
}

func TestQuoteLinesRememberTheirSurfaces(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	kind := "主臥 牆面漆（牆面）"
	quote := tc.editQuote(tc.newQuote(caseID).ID, 0, map[string]any{"items": []map[string]any{surfaceItem(kind, 5400, 178513)}})
	if line := quote.Items[0]; line.SurfaceKind != kind || line.SurfaceAmount != 178513 || line.ListDetail != "主臥 5.4 坪（含損耗 10%）" {
		t.Fatalf("saved line = %+v", line)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{surfaceItem(strings.Repeat("長", 121), 5400, 1)}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	_, body := tc.anonymous().shareGet("/api/share/" + quote.ShareToken)
	if strings.Contains(body, "surfaceKind") || !strings.Contains(body, "含損耗 10%") {
		t.Fatalf("client quote = %s", body)
	}
}

func TestSearchFindsSurfaces(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("書房", store.SurfaceWall, store.SurfaceFinishSpec{Material: "得利 A1234"}))
	for _, query := range []string{"A1234", "書房 牆面"} {
		results := tc.search(query)
		if len(results.Groups) != 1 || results.Groups[0].Kind != store.SearchSurface || results.Groups[0].Hits[0].Title != "書房 牆面" || results.Groups[0].Hits[0].CaseID != caseID {
			t.Fatalf("search %q = %+v", query, results)
		}
	}
}
