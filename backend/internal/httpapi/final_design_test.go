package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) finalDesign(caseID int64) store.FinalDesign {
	tc.t.Helper()
	var design store.FinalDesign
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/final-design", caseID), nil, http.StatusOK, &design)
	return design
}

func (tc *testClient) agreedDesign(token string) store.AgreedDesign {
	tc.t.Helper()
	var agreed store.AgreedDesign
	tc.anonymous().do(http.MethodGet, "/api/share/"+token+"/final", nil, http.StatusOK, &agreed)
	return agreed
}

func (tc *testClient) signDrawing(documentID int64) {
	tc.t.Helper()
	signature, _ := signaturePNG(tc.t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.requestDrawingApproval(documentID, http.StatusOK)+"/confirm", map[string]string{"name": "王太太", "signature": signature}, http.StatusOK, nil)
}

func (tc *testClient) drawing(caseID int64, title string, fields map[string]string) store.CaseDocument {
	tc.t.Helper()
	form := map[string]string{"title": title, "category": "drawing", "clientVisible": "true"}
	for name, value := range fields {
		form[name] = value
	}
	return tc.uploadDocument(caseID, form, "application/pdf", "%PDF-1.4", http.StatusCreated)
}

func openLines(design store.FinalDesign) string {
	lines := make([]string, len(design.Open))
	for i, item := range design.Open {
		crew := "-"
		if item.Crew != nil {
			crew = item.Crew.Trade + " " + item.Crew.StartsOn
		}
		lines[i] = fmt.Sprintf("%s: %s %s sent=%t edited=%t count=%d", crew, item.Kind, strings.Join(item.Names, "、"), item.Sent, item.Edited, item.Count)
	}
	return strings.Join(lines, "\n")
}

func settledOf(design store.FinalDesign, kind store.FinalKind) []store.FinalRecord {
	for _, group := range design.Settled {
		if group.Kind == kind {
			return group.Records
		}
	}
	return nil
}

func seedOpenFinalCase(t *testing.T) (*testClient, int64) {
	t.Helper()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("王宅")
	for _, visit := range []store.CrewAssignmentInput{
		{Trade: "保護工程", StartsOn: "2026-12-01", EndsOn: "2026-12-03"},
		{Trade: "拆除", StartsOn: "2026-12-20", EndsOn: "2026-12-22"},
		{Trade: "木作工程", StartsOn: "2027-01-12", EndsOn: "2027-01-20"},
		{Trade: "泥作工程", StartsOn: "2027-01-05", EndsOn: "2027-01-08"},
		{Trade: "水電", StartsOn: "2026-12-26", EndsOn: "2026-12-28"},
	} {
		tc.assign(caseID, visit)
	}
	tc.draftQuoteVersion(caseID, item("木作", "天花板", "坪", 1000, 5000))
	tc.sentChangeOrder(caseID, "加插座", 0)
	tc.addOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視櫃"))
	tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "灰", Trade: "泥作"})
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "白", Trade: "泥作"})
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "地磚", Spec: "黑", Trade: "泥作"})
	tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "窗簾", Spec: "米"})
	tc.askedSizes(caseID, "冰箱", "洗衣機")
	return tc, caseID
}

func TestFinalDesignSortsWhatIsOpenByTheFirstCrewThatNeedsIt(t *testing.T) {
	t.Parallel()
	tc, caseID := seedOpenFinalCase(t)
	want := strings.Join([]string{
		"拆除 2026-12-21: quote 報價單 第 1 版 sent=false edited=false count=0",
		"水電 2026-12-26: change_order #1 加插座 sent=true edited=false count=0",
		"水電 2026-12-26: outlets  sent=false edited=false count=0",
		"水電 2026-12-26: sizes 冰箱、洗衣機 sent=false edited=false count=0",
		"泥作工程 2027-01-05: selections 主浴 壁磚、主浴 地磚 sent=false edited=false count=0",
		"木作工程 2027-01-12: cabinets  sent=true edited=false count=0",
		"-: selections 客廳 窗簾 sent=false edited=false count=0",
	}, "\n")
	design := tc.finalDesign(caseID)
	if got := openLines(design); got != want {
		t.Fatalf("open =\n%s\nwant\n%s", got, want)
	}
	if len(design.Settled) != 0 || !slices.Equal(design.Absent, []store.FinalKind{store.FinalNeeds, store.FinalProposal, store.FinalDrawings, store.FinalLights, store.FinalDoors, store.FinalAircons}) {
		t.Fatalf("settled = %+v, absent = %v", design.Settled, design.Absent)
	}
}

func TestFinalDesignListsEverythingEntryReadinessAsksTheClientFor(t *testing.T) {
	t.Parallel()
	tc, caseID := seedOpenFinalCase(t)
	tc.requestDrawingApproval(tc.drawing(caseID, "水電圖", map[string]string{"trades": "水電"}).ID, http.StatusOK)
	var detail store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	open := tc.finalDesign(caseID).Open
	asked := []store.ReadinessGapKind{store.GapSelections, store.GapSelectionOptions, store.GapOutlets, store.GapCabinets, store.GapDrawing}
	compared := 0
	for _, crew := range detail.Summary.CrewReadiness {
		for _, gap := range crew.Gaps {
			if !slices.Contains(asked, gap.Kind) {
				continue
			}
			compared++
			if !slices.ContainsFunc(open, func(item store.OpenFinalItem) bool {
				return fmt.Sprintf("%+v", item.ReadinessGap) == fmt.Sprintf("%+v", gap) && item.Crew.AssignmentID == crew.AssignmentID
			}) {
				t.Errorf("%s still lacks %+v, but the overview lists\n%s", crew.Trade, gap, openLines(store.FinalDesign{Open: open}))
			}
		}
	}
	if compared != 4 {
		t.Fatalf("compared %d gaps: %+v", compared, detail.Summary.CrewReadiness)
	}
}

func TestFinalDesignTellsWhatWasSettledByWhomAndWhen(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(caseID, "加燈", 1000, 3000)
	tc.confirmOutlets(tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視櫃")), store.OutletsReply{}, http.StatusOK)
	tile := tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "灰", Trade: "泥作"})
	extra := int64(5000)
	pricey := tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "龍頭", Spec: "金", Trade: "水電", PriceDelta: &extra})
	tc.confirmSelections(caseID, tile.ID, pricey.ID)
	fridge := tc.askedSizes(caseID, "冰箱")[0]
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d/size", fridge.ID), store.ClientItemSizeInput{ClientItemSpec: fridgeSpec()}, http.StatusOK, nil)
	plan := tc.drawing(caseID, "平面圖", nil)
	tc.signDrawing(plan.ID)
	tc.drawing(caseID, "立面圖", nil)

	design := tc.finalDesign(caseID)
	if got, want := openLines(design), "-: selection_price 主浴 龍頭 sent=false edited=false count=0"; got != want {
		t.Fatalf("open =\n%s\nwant\n%s", got, want)
	}
	titles := map[store.FinalKind]string{}
	for _, group := range design.Settled {
		for _, record := range group.Records {
			titles[group.Kind] += fmt.Sprintf("%s|%s|%d|%s|%t;", record.Title, record.Detail, record.Version, record.By, record.At != nil)
		}
	}
	quote := settledOf(design, store.FinalQuote)
	want := map[store.FinalKind]string{
		store.FinalQuote:        fmt.Sprintf("報價單||1|%s|true;", quote[0].By),
		store.FinalChangeOrders: fmt.Sprintf("#1 加燈||0|%s|true;", settledOf(design, store.FinalChangeOrders)[0].By),
		store.FinalOutlets:      "||1|王太太|true;",
		store.FinalSelections:   "主浴 壁磚|灰|0|陳小姐|true;",
		store.FinalSizes:        "冰箱|寬 68.5 cm 深 70 cm 高 180 cm 110V|0|designer|true;",
		store.FinalDrawings:     "平面圖||1|王太太|true;",
	}
	if fmt.Sprint(titles) != fmt.Sprint(want) || quote[0].By == "" {
		t.Fatalf("settled = %v\nwant %v", titles, want)
	}
	if len(design.Unsigned) != 1 || design.Unsigned[0].Title != "立面圖 第 1 版" || !slices.Equal(design.Absent, []store.FinalKind{store.FinalNeeds, store.FinalProposal, store.FinalLights, store.FinalCabinets, store.FinalDoors, store.FinalAircons}) {
		t.Fatalf("unsigned = %+v, absent = %v", design.Unsigned, design.Absent)
	}

	tc.drawing(caseID, "平面圖", map[string]string{"groupId": fmt.Sprint(plan.GroupID)})
	tc.do(http.MethodPut, fmt.Sprintf("/api/outlets/%d", tc.outlets(caseID).Outlets[0].ID), outletSpec("客廳", "雙插", 3, 30, "電視櫃"), http.StatusOK, nil)
	reopened := tc.finalDesign(caseID)
	if len(settledOf(reopened, store.FinalOutlets))+len(settledOf(reopened, store.FinalDrawings)) != 0 || !strings.Contains(openLines(reopened), "outlets  sent=false edited=true") {
		t.Fatalf("a changed list is open again: %+v", reopened)
	}
	if !strings.Contains(openLines(reopened), "drawing 平面圖 第 2 版 sent=false edited=true") || len(reopened.Unsigned) != 1 || reopened.Unsigned[0].Title != "立面圖 第 1 版" {
		t.Fatalf("a new version of a signed drawing is not open: %+v", reopened)
	}
}

func TestFinalDesignListsSurfacesThatStillMoveThePrice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), map[string]any{"items": []map[string]any{
		{"name": "客廳", "lengthCm": 500, "widthCm": 400, "heightCm": 0, "note": ""}, {"name": "主臥", "lengthCm": 400, "widthCm": 300, "heightCm": 270, "note": ""},
	}}, http.StatusOK, nil)
	if got := openLines(tc.finalDesign(caseID)); got != "" {
		t.Fatalf("an untouched schedule is not open: %s", got)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/surfaces", caseID), map[string]any{"surfaces": []map[string]any{
		{"space": "客廳", "surface": "floor", "finishes": []map[string]any{{"material": "木地板"}}},
		{"space": "客廳", "surface": "wall", "finishes": []map[string]any{{"material": "乳膠漆"}}},
	}}, http.StatusOK, nil)
	open := tc.finalDesign(caseID).Open
	if len(open) != 1 || open[0].Kind != store.GapSurfaces || open[0].Undecided != 3 || !open[0].LeftOpen {
		t.Fatalf("open = %+v, want the bedroom floor and wall and the living room wall without a height", open)
	}
	var overview store.DesignOverview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", caseID), nil, http.StatusOK, &overview)
	if len(overview.Final.Open) != 1 || overview.Final.Open[0].Undecided != 3 {
		t.Fatalf("the design tab counts something else: %+v", overview.Final.Open)
	}
}

func TestFinalDesignKeepsClientAdditionsOpenUntilReviewed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.seedConfirmedCabinets(caseID)
	if got, want := openLines(tc.finalDesign(caseID)), "-: cabinets_review  sent=false edited=false count=1"; got != want {
		t.Fatalf("open = %q, want %q", got, want)
	}
}

func TestClientSeesOnlyConfirmedDesignBySpace(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	progress := tc.progressToken(caseID)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), map[string]any{"items": []map[string]any{{"name": "主浴", "lengthCm": 200, "widthCm": 200, "heightCm": 240, "note": ""}}}, http.StatusOK, nil)
	outlets := tc.sentOutlets(caseID, outletSpec("", "網路", 1, 30, ""), outletSpec("客廳", "雙插", 2, 30, "電視櫃"))
	tc.confirmOutlets(outlets, store.OutletsReply{}, http.StatusOK)
	tc.confirmCabinets(tc.sentCabinets(caseID, cabinetSpec("客 廳", "電視櫃", 240)), store.CabinetsReply{}, http.StatusOK)
	extra := int64(5000)
	tile := tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "灰", Note: "霧面", PriceDelta: &extra})
	tc.confirmSelections(caseID, tile.ID)
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "門檻", Spec: "未傳黑石"})
	signed := tc.drawing(caseID, "平面圖", nil)
	tc.signDrawing(signed.ID)
	tc.drawing(caseID, "未簽立面圖", nil)
	sizes := tc.askedSizes(caseID, "冰箱", "未填洗衣機")
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d/size", sizes[0].ID), store.ClientItemSizeInput{ClientItemSpec: fridgeSpec()}, http.StatusOK, nil)
	tc.editOutlet(tc.outlets(caseID).Outlets[1].ID, outletSpec("客廳", "雙插", 9, 30, "未傳的修改"))

	agreed := tc.agreedDesign(progress)
	got := []string{}
	for _, space := range agreed.Spaces {
		got = append(got, fmt.Sprintf("%s %d %d %d", space.Space, len(space.Selections), len(space.Cabinets), len(space.Outlets)))
	}
	if want := []string{"主浴 1 0 0", "客 廳 0 1 1", "全室 0 0 1"}; !slices.Equal(got, want) {
		t.Fatalf("spaces = %v, want %v", got, want)
	}
	if living := agreed.Spaces[1]; living.Outlets[0].Quantity != 2 || !agreed.Spaces[0].Selections[0].PriceOpen {
		t.Fatalf("spaces = %+v", agreed.Spaces)
	}
	documents := []string{}
	for _, document := range agreed.Documents {
		documents = append(documents, fmt.Sprintf("%s %d %t", document.Title, document.Version, document.Reopened))
	}
	if want := []string{"報價單 1 false", "開關插座表 1 false", "櫃體表 1 false", "平面圖 1 false"}; !slices.Equal(documents, want) {
		t.Fatalf("documents = %v, want %v", documents, want)
	}
	if len(agreed.Sizes) != 1 || agreed.Sizes[0].Size != "寬 68.5 cm 深 70 cm 高 180 cm 110V" {
		t.Fatalf("sizes = %+v", agreed.Sizes)
	}

	_, body := tc.anonymous().fetch("/api/share/" + progress + "/final")
	for _, private := range []string{"未傳", "未簽", "未填", "5000", "100000", "priceDelta", "total", "amount", "oken", "trade", "國際牌"} {
		if strings.Contains(string(body), private) {
			t.Errorf("the client page shows %q: %s", private, body)
		}
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+outlets+"/final", nil, http.StatusNotFound, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/share", caseID), nil, http.StatusOK, nil)
	tc.markShareSent(outlets)
	for _, document := range tc.agreedDesign(progress).Documents {
		if document.Reopened != (document.Kind == store.FinalOutlets) {
			t.Errorf("%s reopened = %t", document.Title, document.Reopened)
		}
	}
}

func TestFinalDesignQueryCountsDoNotGrow(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	paths := map[string]int64{
		fmt.Sprintf("/api/cases/%d/final-design", caseID):   12,
		"/api/share/" + tc.progressToken(caseID) + "/final": 14,
	}
	grow := func(round int) {
		name := fmt.Sprintf("第%d輪", round)
		tc.sentChangeOrder(caseID, name, 0)
		selection := tc.addSelection(caseID, store.SelectionInput{Location: name, Item: "壁磚", Spec: "灰", Trade: "泥作"})
		tc.confirmSelections(caseID, selection.ID)
		tc.addSelection(caseID, store.SelectionInput{Location: name, Item: "地磚", Spec: "灰", Trade: "泥作"})
		tc.signDrawing(tc.drawing(caseID, name, nil).ID)
		tc.confirmCabinets(tc.sentCabinets(caseID, cabinetSpec(name, "鞋櫃", 120)), store.CabinetsReply{}, http.StatusOK)
		tc.askedSizes(caseID, name)
		tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: name, StartsOn: "2027-01-05", EndsOn: "2027-01-08"})
	}
	grow(1)
	first := map[string]int64{}
	for _, round := range []int{1, 2, 3} {
		for path, budget := range paths {
			before := counter.count.Load()
			tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
			ran := counter.count.Load() - before
			if round == 1 {
				first[path] = ran
				t.Logf("%s ran %d queries", path, ran)
			}
			if ran != first[path] || ran > budget {
				t.Errorf("round %d: GET %s ran %d queries, first %d, budget %d", round, path, ran, first[path], budget)
			}
		}
		grow(round + 1)
	}
}
