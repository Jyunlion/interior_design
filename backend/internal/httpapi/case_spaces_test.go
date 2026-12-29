package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) spaces(caseID int64) store.CaseSpaces {
	tc.t.Helper()
	var found store.CaseSpaces
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/spaces", caseID), nil, http.StatusOK, &found)
	return found
}

func spaceNames(found store.CaseSpaces) []string {
	names := make([]string, len(found.Spaces))
	for i, space := range found.Spaces {
		names[i] = space.Name
	}
	return names
}

func (tc *testClient) spaceNamed(found store.CaseSpaces, name string) store.SpaceSheet {
	tc.t.Helper()
	i := slices.IndexFunc(found.Spaces, func(space store.SpaceSheet) bool { return space.Name == name })
	if i < 0 {
		tc.t.Fatalf("no space %q in %v", name, spaceNames(found))
	}
	return found.Spaces[i]
}

func placedItem(space, name string, unitPrice int64) map[string]any {
	line := item("木作", name, "式", 1000, unitPrice)
	line["space"], line["unitCost"] = space, unitPrice/2
	return line
}

func boardOf(name, space string, photoID int64) store.ProposalOptionInput {
	return store.ProposalOptionInput{Name: name, Sections: []store.ProposalSectionInput{{Name: space, Colors: []store.ProposalColor{{Name: name, Hex: "#6B4A32"}}, Items: proposalPhotos(photoID)}}}
}

func (tc *testClient) fillSpaces(caseID int64, title string) {
	tc.t.Helper()
	tc.addNeeds(caseID, store.NeedInput{Space: "主臥室", Text: "要化妝桌 " + title, Priority: store.NeedMust}, store.NeedInput{Text: "三人同住 " + title, Priority: store.NeedFact})
	tc.addOutlets(caseID, outletSpec("廚房", "專用插座", 1, 110, "冰箱 "+title))
	tc.addCabinets(caseID, cabinetSpec("主臥", "衣櫃 "+title, 240))
	tc.addSelection(caseID, store.SelectionInput{Location: "主臥床頭", Item: "繃布 " + title, Spec: "米灰", Trade: "木作"})
	tc.punchItem(caseID, store.PunchItemInput{Location: "主臥窗邊", Description: "矽利康沒收邊 " + title})
	tc.punchItem(caseID, store.PunchItemInput{Description: "整體清潔 " + title})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "冰箱", Quantity: 1, NeedsSize: true, Status: store.ClientItemPending}, http.StatusCreated, nil)
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "主臥看窗 " + title, PhotoID: tc.uploadPhoto(caseID).ID, TakenOn: "2026-12-01"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-02", Summary: "主臥室封板 " + title, PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-03", Summary: "主臥、廚房配線 " + title, PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}}, http.StatusCreated, nil)
}

func TestQuoteLinesFromTheListsKeepTheirRooms(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("張宅")
	tc.measureRooms(caseID, store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400}, store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330})
	listed := func(name, detail string) map[string]any {
		line := placedItem("", name, 1000)
		line["outletKind"], line["outletCount"], line["listDetail"] = name, 2, detail
		return line
	}
	tc.draftQuoteVersion(caseID, listed("網路", "客廳 2 處"), listed("雙插", "客廳 2 處、主臥 3 處"), listed("衣櫃", "主臥衣櫃 寬 240 cm、主臥床頭櫃 寬 60 cm"), placedItem("", "清運", 5000))

	found := tc.spaces(caseID)
	for name, want := range map[string]string{"客廳": "網路", "主臥": "衣櫃", "全室": "雙插", "未分空間": "清運"} {
		if lines := tc.spaceNamed(found, name).QuoteLines; len(lines) != 1 || lines[0].Name != want {
			t.Errorf("%s quotes %+v, want %s", name, lines, want)
		}
	}
	var overview store.DesignOverview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", caseID), nil, http.StatusOK, &overview)
	if overview.Spaces != 2 {
		t.Errorf("%d spaces, want the 2 rooms", overview.Spaces)
	}
}

func TestCaseSpacesGatherEveryListByRoom(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.measureRooms(caseID, store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400}, store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330, HeightCm: 270})
	tc.fillSpaces(caseID, "一")
	floor := tc.addSelection(caseID, store.SelectionInput{Location: "全室", Item: "木地板", Spec: "橡木", Trade: "木作", PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}})
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("主臥", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: floor.ID}))
	wood, white := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	proposal := tc.sentProposal(caseID, proposalInput(boardOf("木質", "主臥", wood), boardOf("純白", "主臥", white)))

	if board := tc.spaceNamed(tc.spaces(caseID), "主臥").Boards; len(board) != 1 || board[0].Option != "木質" || board[0].Decided {
		t.Errorf("board before the client chose = %+v", board)
	}
	tc.answerProposal(proposal, 1)
	tc.confirmedQuoteVersion(caseID, placedItem("主臥室", "床頭板", 30000), placedItem("主臥", "天花", 20000), placedItem("", "清運", 5000))
	tc.draftQuoteVersion(caseID, placedItem("主臥", "還在改的一項", 99000))

	found := tc.spaces(caseID)
	if want := []string{"客廳", "主臥", "廚房", "全室", "未分空間"}; !slices.Equal(spaceNames(found), want) {
		t.Fatalf("spaces = %v, want %v", spaceNames(found), want)
	}
	master := tc.spaceNamed(found, "主臥")
	if want := []string{"主臥", "主臥室"}; !slices.Equal(master.Names, want) {
		t.Errorf("names = %v, want %v", master.Names, want)
	}
	if len(master.Rooms) != 1 || len(master.Needs) != 1 || len(master.Cabinets) != 1 || len(master.Choices) != 1 || len(master.Surfaces) != 1 || len(master.Punches) != 1 || len(master.Spots) != 1 {
		t.Errorf("master bedroom = %+v", master)
	}
	if len(master.Boards) != 1 || master.Boards[0].Option != "純白" || !master.Boards[0].Decided || master.Boards[0].Items[0].PhotoID != white {
		t.Errorf("board after the client chose = %+v", master.Boards)
	}
	if len(master.QuoteLines) != 2 || master.Subtotal != 50000 || found.Quote == nil || found.Quote.Status != store.QuoteConfirmed {
		t.Errorf("quote = %+v, lines %+v, subtotal %d", found.Quote, master.QuoteLines, master.Subtotal)
	}
	if len(master.SitePhotos) != 1 || master.SitePhotos[0].TakenOn != "2026-12-02" {
		t.Errorf("site photos = %+v", master.SitePhotos)
	}
	if kitchen := tc.spaceNamed(found, "廚房"); len(kitchen.Items) != 1 || len(kitchen.Outlets) != 1 || len(kitchen.SitePhotos) != 0 {
		t.Errorf("kitchen = %+v", kitchen)
	}
	if whole := tc.spaceNamed(found, "全室"); whole.Kind != store.SpaceWhole || len(whole.Needs) != 1 || len(whole.Choices) != 1 {
		t.Errorf("whole home = %+v", whole)
	}
	if unplaced := tc.spaceNamed(found, "未分空間"); unplaced.Kind != store.SpaceUnplaced || len(unplaced.Punches) != 1 || len(unplaced.QuoteLines) != 1 || unplaced.Subtotal != 5000 {
		t.Errorf("unplaced = %+v", unplaced)
	}
	chosen := slices.IndexFunc(found.Choices, func(choice store.SpaceChoice) bool { return choice.ID == floor.ID })
	if chosen < 0 || len(found.Choices[chosen].PhotoIDs) != 1 {
		t.Errorf("choices = %+v", found.Choices)
	}
}

func TestCaseSpacesLeaveOutCostAndStrangers(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.draftQuoteVersion(caseID, placedItem("主臥", "床頭板", 30000))
	path := fmt.Sprintf("/api/cases/%d/spaces", caseID)
	response := tc.raw(http.MethodGet, path)
	if text := string(response.Body); strings.Contains(text, "ost") || !strings.Contains(text, "床頭板") {
		t.Errorf("spaces = %s", text)
	}
	tc.do(http.MethodGet, "/api/cases/999999/spaces", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)
}

func TestCaseSpacesAskTheDatabaseAFixedNumberOfTimes(t *testing.T) {
	t.Parallel()
	const most = 20
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.measureRooms(caseID, store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330})
	fill := func(title string) int64 {
		tc.fillSpaces(caseID, title)
		tc.sentProposal(caseID, proposalInput(boardOf("木質", "主臥", tc.uploadPhoto(caseID).ID)))
		tc.confirmedQuoteVersion(caseID, placedItem("主臥", "床頭板 "+title, 30000))
		tc.approvedChangeOrder(caseID, "追加 "+title, 1000, 5000)
		before := counter.count.Load()
		tc.spaces(caseID)
		return counter.count.Load() - before
	}
	few := fill("一")
	fill("二")
	if many := fill("三"); many != few || many > most {
		t.Fatalf("spaces ran %d queries with few rows and %d with more, at most %d expected", few, many, most)
	}
	t.Logf("%d queries", few)
}

func TestEveryListOffersTheSameRoomsOfTheCase(t *testing.T) {
	t.Parallel()
	f := newDefectReportFixture(t)
	tc, caseID := f.tc, f.caseID
	tc.fillSpaces(caseID, "林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), measurementsRequest{Items: []store.MeasurementInput{{Name: "和室", LengthCm: 300, WidthCm: 300}, {Name: "主臥", LengthCm: 400, WidthCm: 300}}}, http.StatusOK, nil)
	tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "霧面灰", Trade: "泥作"})

	var rooms []string
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/rooms", caseID), nil, http.StatusOK, &rooms)
	if len(rooms) != 4 || !slices.Equal(rooms[:3], []string{"和室", "主臥", "廚房"}) || rooms[3] != "客浴" {
		t.Fatalf("rooms = %v", rooms)
	}
	for list, offered := range map[string][]string{"needs": tc.needs(caseID).Rooms, "outlets": tc.outlets(caseID).Rooms, "cabinets": tc.cabinets(caseID).Rooms, "client defect report": f.clientView().Rooms} {
		if !slices.Equal(offered, rooms) {
			t.Errorf("%s offers %v, the case has %v", list, offered, rooms)
		}
	}
	tc.do(http.MethodGet, "/api/cases/999999/rooms", nil, http.StatusNotFound, nil)
}
