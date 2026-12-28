package httpapi

import (
	"bytes"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var planPNG = string(photometatest.PlainPNG(4, 3))

func (tc *testClient) savePlanImage(documentID int64, page int, contentType, body string, wantStatus int) store.DrawingPlan {
	tc.t.Helper()
	return tc.sendPlanImage(documentID, map[string]string{"page": fmt.Sprint(page)}, contentType, body, wantStatus)
}

func (tc *testClient) sendPlanImage(documentID int64, fields map[string]string, contentType, body string, wantStatus int) store.DrawingPlan {
	tc.t.Helper()
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	for name, value := range fields {
		_ = writer.WriteField(name, value)
	}
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="file"; filename="plan"`)
	header.Set("Content-Type", contentType)
	part, err := writer.CreatePart(header)
	if err != nil {
		tc.t.Fatal(err)
	}
	_, _ = part.Write([]byte(body))
	_ = writer.Close()
	request, err := http.NewRequest(http.MethodPut, fmt.Sprintf("%s/api/documents/%d/plan-image", tc.server.URL, documentID), &buffer)
	if err != nil {
		tc.t.Fatal(err)
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	var plan store.DrawingPlan
	tc.send(request, wantStatus, &plan)
	return plan
}

func (tc *testClient) drawingPlan(document store.CaseDocument) store.DrawingPlan {
	tc.t.Helper()
	var plan store.DrawingPlan
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/drawings/%d/plan", document.CaseID, document.GroupID), nil, http.StatusOK, &plan)
	return plan
}

func (tc *testClient) pin(document store.CaseDocument, input store.PlanPinInput, wantStatus int) store.DrawingPlan {
	tc.t.Helper()
	var plan store.DrawingPlan
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/pins", document.ID), input, wantStatus, &plan)
	return plan
}

func (tc *testClient) planSpots(caseID int64) store.PlanSpots {
	tc.t.Helper()
	var spots store.PlanSpots
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/plan-spots", caseID), nil, http.StatusOK, &spots)
	return spots
}

func (tc *testClient) sharedPlans(token string) []store.SharedPlan {
	tc.t.Helper()
	var view shareView
	tc.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Crew != nil {
		return view.Crew.Plans
	}
	return view.Progress.Plans
}

func planTitles(plans []store.SharedPlan) []string {
	titles := []string{}
	for _, plan := range plans {
		for _, item := range plan.Items {
			titles = append(titles, item.Title)
		}
	}
	slices.Sort(titles)
	return titles
}

func (tc *testClient) sharedProgressToken(caseID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return link.Token
}

func at(kind store.PlanPinKind, itemID int64) store.PlanPinInput {
	return store.PlanPinInput{Kind: kind, ItemID: itemID, X: 0.25, Y: 0.75}
}

func note(text string) store.PlanPinInput {
	return store.PlanPinInput{Kind: store.PlanNote, Note: text, X: 0.5, Y: 0.5}
}

func TestPinsConnectSpotsOnADrawingToItems(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	other := tc.newCase("別的案子")
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "image/png", planPNG, http.StatusCreated)
	outlets := tc.addOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視"), outletSpec("主臥", "單插", 1, 30, "")).Outlets
	foreign := tc.addOutlets(other, outletSpec("客廳", "雙插", 1, 30, "")).Outlets[0]
	punch := tc.punchItem(caseID, store.PunchItemInput{Location: "玄關", Description: "門片刮傷", Trade: "木作"})

	if spots := tc.planSpots(caseID); spots.Unplaced != 3 || len(spots.Spots) != 0 || len(spots.Drawings) != 1 {
		t.Fatalf("before pinning: %+v", spots)
	}
	tc.pin(drawing, at(store.PlanOutlet, outlets[0].ID), http.StatusCreated)
	tc.pin(drawing, at(store.PlanOutlet, outlets[0].ID), http.StatusCreated)
	tc.pin(drawing, at(store.PlanPunch, punch.ID), http.StatusCreated)
	plan := tc.pin(drawing, note(" 這面牆不能打 "), http.StatusCreated)
	numbers := []int{}
	for _, mark := range plan.Marks {
		numbers = append(numbers, mark.Number)
	}
	if !slices.Equal(numbers, []int{1, 2, 3, 4}) || plan.Marks[3].Note != "這面牆不能打" || plan.Marks[0].X != 0.25 || plan.Marks[0].Y != 0.75 {
		t.Fatalf("marks = %+v", plan.Marks)
	}
	if item := plan.Items[0]; item.Title != "雙插 ×2" || item.Space != "客廳" || item.Detail != "電視・離地 30 cm" {
		t.Errorf("outlet item = %+v", item)
	}
	if spots := tc.planSpots(caseID); spots.Unplaced != 1 || len(spots.Spots) != 3 || spots.Drawings[0].Pins != 4 {
		t.Errorf("after pinning: %+v", spots)
	}

	for name, input := range map[string]store.PlanPinInput{
		"item of another case": at(store.PlanOutlet, foreign.ID),
		"nothing":              {Kind: store.PlanOutlet, X: 0.5, Y: 0.5},
		"outside":              {Kind: store.PlanNote, Note: "外面", X: 1.01, Y: 0.5},
		"empty note":           note(" "),
		"unknown kind":         {Kind: "wall", ItemID: 1, X: 0.5, Y: 0.5},
		"note on an item":      {Kind: store.PlanOutlet, ItemID: outlets[0].ID, Note: "x", X: 0.5, Y: 0.5},
	} {
		t.Run(name, func(t *testing.T) { tc.pin(drawing, input, http.StatusBadRequest) })
	}

	var moved store.DrawingPlan
	tc.do(http.MethodPut, fmt.Sprintf("/api/plan-pins/%d", plan.Marks[3].ID), store.PlanPinChangeInput{Note: "承重牆", X: 0, Y: 1}, http.StatusOK, &moved)
	if mark := moved.Marks[3]; mark.Note != "承重牆" || mark.X != 0 || mark.Y != 1 {
		t.Errorf("moved pin = %+v", mark)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/plan-pins/%d", plan.Marks[3].ID), store.PlanPinChangeInput{X: 0, Y: 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/plan-pins/%d", plan.Marks[1].ID), nil, http.StatusOK, &moved)
	if len(moved.Marks) != 3 || moved.Marks[2].Number != 4 {
		t.Errorf("numbers change after removing a pin: %+v", moved.Marks)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/plan-pins/%d", plan.Marks[1].ID), nil, http.StatusNotFound, nil)

	tc.do(http.MethodDelete, fmt.Sprintf("/api/outlets/%d", outlets[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/punch-items/%d", punch.ID), nil, http.StatusNoContent, nil)
	if left := tc.drawingPlan(drawing).Marks; len(left) != 1 || left[0].Kind != store.PlanNote {
		t.Errorf("pins of deleted items stay: %+v", left)
	}
	tc.pin(drawing, at(store.PlanOutlet, outlets[1].ID), http.StatusCreated)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", drawing.ID), nil, http.StatusNoContent, nil)
	if spots := tc.planSpots(caseID); len(spots.Spots) != 0 || spots.Unplaced != 1 {
		t.Errorf("deleting the drawing: %+v", spots)
	}
	if kept := tc.outlets(caseID).Outlets; len(kept) != 1 {
		t.Errorf("deleting a drawing removed outlets: %+v", kept)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/drawings/%d/plan", caseID, drawing.GroupID), nil, http.StatusNotFound, nil)
	contract := tc.uploadDocument(caseID, map[string]string{"title": "合約", "category": "contract"}, "image/png", planPNG, http.StatusCreated)
	tc.pin(contract, note("不行"), http.StatusBadRequest)
}

func TestSelectionPinsFollowThePlaceNotOneOption(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "image/png", planPNG, http.StatusCreated)
	light := tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "淺橡木"})
	dark := tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "深胡桃"})
	plan := tc.pin(drawing, at(store.PlanSelection, light.ID), http.StatusCreated)
	if len(plan.Items) != 1 || plan.Items[0].Detail != "2 個選項，還沒定" {
		t.Fatalf("items = %+v", plan.Items)
	}
	if spots := tc.planSpots(caseID); len(spots.Spots) != 2 || spots.Unplaced != 0 {
		t.Errorf("both options lead to the spot: %+v", spots)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", light.ID), nil, http.StatusNoContent, nil)
	if left := tc.drawingPlan(drawing).Marks; len(left) != 1 || left[0].ItemID != dark.ID {
		t.Fatalf("pin after deleting one option = %+v, want option %d", left, dark.ID)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", dark.ID), nil, http.StatusNoContent, nil)
	if left := tc.drawingPlan(drawing).Marks; len(left) != 0 {
		t.Errorf("pin after deleting the last option = %+v", left)
	}
}

func TestPinsWaitForACheckAfterANewVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	link := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-24", EndsOn: "2026-12-26"}))
	first := tc.uploadDocument(caseID, map[string]string{"title": "水電圖", "category": "drawing", "trades": "水電"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	if plan := tc.drawingPlan(first); plan.Image != "" {
		t.Fatalf("a PDF has no image yet: %+v", plan)
	}
	tc.savePlanImage(first.ID, 2, "application/pdf", "%PDF-1.4", http.StatusBadRequest)
	tc.savePlanImage(first.ID, 2, "image/png", "not an image", http.StatusBadRequest)
	if plan := tc.savePlanImage(first.ID, 2, "image/png", planPNG, http.StatusOK); plan.Image == "" || plan.Page != 2 || plan.Unchecked {
		t.Fatalf("plan image = %+v", plan)
	}
	outlet := tc.addOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "")).Outlets[0]
	tc.pin(first, at(store.PlanOutlet, outlet.ID), http.StatusCreated)
	shared := crew.sharedPlans(link)
	if len(shared) != 1 || shared[0].Marks[0].X != 0.25 || shared[0].Items[0].Caution != "業主還沒確認，先不要開槽配線" {
		t.Fatalf("electrician sees %+v", shared)
	}
	response := crew.raw(http.MethodGet, fmt.Sprintf("/api/share/%s/documents/%d?size=plan&v=%s", link, first.ID, shared[0].Image))
	if response.StatusCode != http.StatusOK || string(response.Body) != planPNG || response.Header.Get("Content-Type") != "image/png" {
		t.Errorf("plan image for the crew: %d %q", response.StatusCode, response.Body)
	}

	second := tc.newDrawingVersion(caseID, first, map[string]string{"note": "移插座"})
	plan := tc.drawingPlan(second)
	if !plan.Unchecked || plan.Image != "" || plan.Page != 2 || len(plan.Marks) != 1 || plan.Marks[0].X != 0.25 {
		t.Fatalf("new version = %+v", plan)
	}
	tc.pin(first, note("舊版"), http.StatusConflict)
	tc.savePlanImage(second.ID, 2, "image/png", planPNG+"2", http.StatusOK)
	if hidden := crew.sharedPlans(link); len(hidden) != 0 {
		t.Errorf("crew sees unchecked pins: %+v", hidden)
	}
	var checked store.DrawingPlan
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/pins-checked", second.ID), nil, http.StatusOK, &checked)
	if checked.Unchecked {
		t.Error("pins are still unchecked after the designer confirmed them")
	}
	if again := crew.sharedPlans(link); len(again) != 1 || again[0].DocumentID != second.ID {
		t.Errorf("crew sees after the check: %+v", again)
	}
	if again := tc.savePlanImage(second.ID, 3, "image/png", planPNG+"3", http.StatusOK); !again.Unchecked {
		t.Error("another page needs another check")
	}
}

func TestEachRoleSeesOnlyItsOwnPins(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	visitor := tc.anonymous()
	caseID := tc.newCase("林宅")
	electrician := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-24", EndsOn: "2026-12-26"}))
	cabinetMaker := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "系統櫃", CrewName: "阿櫃", StartsOn: "2026-12-24", EndsOn: "2026-12-26"}))
	painter := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-24", EndsOn: "2026-12-26"}))
	client := tc.sharedProgressToken(caseID)
	everyone := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "image/png", planPNG, http.StatusCreated)
	electric := tc.uploadDocument(caseID, map[string]string{"title": "水電圖", "category": "drawing", "trades": "水電", "clientVisible": "false"}, "image/png", planPNG, http.StatusCreated)

	outletLink := tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, ""))
	tc.confirmOutlets(outletLink, store.OutletsReply{}, http.StatusOK)
	sentOutlet := tc.outlets(caseID).Outlets[0]
	cabinetLink := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.confirmCabinets(cabinetLink, store.CabinetsReply{}, http.StatusOK)
	cabinet := tc.cabinets(caseID).Cabinets[0]
	crack := tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "牆面裂痕", Trade: "油漆"})
	floor := tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "淺橡木", Trade: "木地板"})
	for _, drawing := range []store.CaseDocument{everyone, electric} {
		tc.pin(drawing, at(store.PlanOutlet, sentOutlet.ID), http.StatusCreated)
		tc.pin(drawing, at(store.PlanCabinet, cabinet.ID), http.StatusCreated)
		tc.pin(drawing, at(store.PlanPunch, crack.ID), http.StatusCreated)
		tc.pin(drawing, at(store.PlanSelection, floor.ID), http.StatusCreated)
		tc.pin(drawing, note("業主預算很緊"), http.StatusCreated)
	}

	for _, view := range []struct {
		name, token string
		documents   []int64
		titles      []string
	}{
		{"electrician", electrician, []int64{everyone.ID, electric.ID}, []string{"雙插 ×2", "雙插 ×2"}},
		{"cabinet maker", cabinetMaker, []int64{everyone.ID}, []string{"鞋櫃"}},
		{"painter", painter, []int64{everyone.ID}, []string{"牆面裂痕"}},
		{"client before choosing the floor", client, []int64{everyone.ID}, []string{"雙插 ×2", "鞋櫃"}},
	} {
		plans := visitor.sharedPlans(view.token)
		documents := []int64{}
		for _, plan := range plans {
			documents = append(documents, plan.DocumentID)
		}
		slices.Sort(documents)
		if !slices.Equal(documents, view.documents) || !slices.Equal(planTitles(plans), view.titles) {
			t.Errorf("%s sees %v on %v, want %v on %v", view.name, planTitles(plans), documents, view.titles, view.documents)
		}
	}

	unsent := tc.addOutlets(caseID, outletSpec("主臥", "網路", 1, 30, "")).Outlets[1]
	tc.pin(everyone, at(store.PlanOutlet, unsent.ID), http.StatusCreated)
	if titles := planTitles(visitor.sharedPlans(client)); slices.Contains(titles, "網路 ×1") {
		t.Errorf("client sees an outlet that was never sent: %v", titles)
	}
	plans := visitor.sharedPlans(electrician)
	if titles := planTitles(plans); slices.Contains(titles, "網路 ×1") || plans[0].Items[0].Caution != "設計師正在修改，先不要開槽配線" {
		t.Errorf("electrician while the designer edits: %+v", plans)
	}
}

func TestAPictureMadeForTheDrawingListNeverReplacesTheChosenPage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "施工圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	var before, after store.Case
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &before)
	filled := tc.sendPlanImage(drawing.ID, map[string]string{"page": "1", "pages": "12", "onlyMissing": "true"}, "image/png", planPNG, http.StatusOK)
	if filled.Image == "" || filled.Page != 1 || filled.Pages != 12 || filled.Unchecked {
		t.Fatalf("first picture = %+v", filled)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &after)
	if !after.UpdatedAt.Equal(before.UpdatedAt) {
		t.Error("looking at a drawing must not move the case to the top of the list")
	}
	tc.sendPlanImage(drawing.ID, map[string]string{"page": "1", "pages": "-1"}, "image/png", planPNG, http.StatusBadRequest)
	chosen := tc.savePlanImage(drawing.ID, 3, "image/png", planPNG+"3", http.StatusOK)
	tc.pin(drawing, note("樑下 238"), http.StatusCreated)
	late := tc.sendPlanImage(drawing.ID, map[string]string{"page": "1", "pages": "12", "onlyMissing": "true"}, "image/png", planPNG, http.StatusOK)
	if late.Image != chosen.Image || late.Page != 3 || late.Pages != 12 || late.Unchecked {
		t.Errorf("a late picture replaced the chosen page: %+v", late)
	}
	var documents []store.CaseDocument
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/documents", caseID), nil, http.StatusOK, &documents)
	if len(documents) != 1 || documents[0].Pages != 12 {
		t.Errorf("documents = %+v", documents)
	}
}

func (tc *testClient) earlierPins(documentID int64) store.EarlierPins {
	tc.t.Helper()
	var pins store.EarlierPins
	tc.do(http.MethodGet, fmt.Sprintf("/api/documents/%d/earlier-pins", documentID), nil, http.StatusOK, &pins)
	return pins
}

func TestAnOldVersionKeepsItsPinsAndSaysWhatChangedSince(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	fields := map[string]string{"title": "平面圖", "category": "drawing"}
	first := tc.uploadDocument(caseID, fields, "image/png", planPNG, http.StatusCreated)
	outlets := tc.addOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視"), outletSpec("主臥", "單插", 1, 30, ""), outletSpec("書房", "網路", 1, 30, "")).Outlets
	tc.pin(first, at(store.PlanOutlet, outlets[0].ID), http.StatusCreated)
	tc.pin(first, at(store.PlanOutlet, outlets[1].ID), http.StatusCreated)
	tc.pin(first, note("樑下 238"), http.StatusCreated)
	pins := tc.pin(first, note("不動"), http.StatusCreated).Marks

	fields["groupId"] = fmt.Sprint(first.GroupID)
	second := tc.uploadDocument(caseID, fields, "image/png", planPNG+"2", http.StatusCreated)
	if same := tc.earlierPins(first.ID); !same.Known || len(same.Marks) != 4 || len(same.Items) != 2 || len(same.Changes) != 0 {
		t.Fatalf("right after the new version: %+v", same)
	}

	move := func(pin store.PlanPin, text string, by float64) {
		tc.do(http.MethodPut, fmt.Sprintf("/api/plan-pins/%d", pin.ID), store.PlanPinChangeInput{Note: text, X: pin.X + by, Y: pin.Y}, http.StatusOK, nil)
	}
	move(pins[0], "", 0.2)
	move(pins[2], "樑下 235", 0)
	move(pins[3], "不動", 0.01)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/plan-pins/%d", pins[1].ID), nil, http.StatusOK, nil)
	tc.pin(second, at(store.PlanOutlet, outlets[2].ID), http.StatusCreated)

	earlier := tc.earlierPins(first.ID)
	got := []string{}
	for _, change := range earlier.Changes {
		got = append(got, fmt.Sprintf("%s %s %s", change.Change, change.Space, change.Title))
	}
	if want := []string{"moved 客廳 雙插 ×2", "relinked  樑下 235", "added 書房 網路 ×1", "removed 主臥 單插 ×1"}; !slices.Equal(got, want) {
		t.Errorf("changes = %q, want %q", got, want)
	}
	if earlier.Marks[0].X != 0.25 || earlier.Marks[2].Note != "樑下 238" {
		t.Errorf("the old version did not keep its own pins: %+v", earlier.Marks)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/documents/%d/earlier-pins", second.ID), nil, http.StatusBadRequest, nil)
}

func TestVersionsFromBeforePinHistorySayTheyDoNotKnow(t *testing.T) {
	t.Parallel()
	tc := newBackupTestEnv(t)
	tc.login()
	caseID := tc.newCase("林宅")
	first := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "image/png", planPNG, http.StatusCreated)
	tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing", "groupId": fmt.Sprint(first.GroupID)}, "image/png", planPNG+"2", http.StatusCreated)
	if _, err := tc.db.Exec(`UPDATE case_documents SET version_pins = '' WHERE id = $1`, first.ID); err != nil {
		t.Fatal(err)
	}
	if pins := tc.earlierPins(first.ID); pins.Known || pins.Marks == nil || pins.Changes == nil {
		t.Errorf("unknown history = %+v", pins)
	}
}
