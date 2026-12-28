package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type undecidedRow struct {
	List    string         `json:"list"`
	Row     map[string]any `json:"row"`
	Missing []string       `json:"missing"`
}

func undecidedRows(t *testing.T) []undecidedRow {
	t.Helper()
	raw, err := os.ReadFile("../../../frontend/src/lib/undecided.cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var rows []undecidedRow
	if err := json.Unmarshal(raw, &rows); err != nil {
		t.Fatal(err)
	}
	return rows
}

func openGap(design store.FinalDesign, kind store.ReadinessGapKind) *store.OpenFinalItem {
	i := slices.IndexFunc(design.Open, func(item store.OpenFinalItem) bool { return item.Kind == kind })
	if i < 0 {
		return nil
	}
	return &design.Open[i]
}

func undecidedDoor() store.DoorSpec {
	door := doorSpec("浴室", "浴室門", 80)
	door.WidthCm, door.HeightCm = nil, nil
	return door
}

func unplacedAircon() store.AirconSpec {
	aircon := airconSpec("客廳", 6300)
	aircon.Place = ""
	return aircon
}

func TestServerAndScreensAgreeOnWhatIsUndecided(t *testing.T) {
	t.Parallel()
	tc := newBackupTestEnv(t)
	tc.login()
	for _, row := range undecidedRows(t) {
		caseID := tc.newCase("未定")
		askedByClient := row.List == "cabinets" && row.Row["kind"] == string(store.CabinetRequested)
		if askedByClient {
			row.Row["kind"] = store.CabinetSystem
		}
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/%s", caseID, row.List), map[string]any{row.List: []any{row.Row}}, http.StatusOK, nil)
		if askedByClient {
			if _, err := tc.db.Exec(`UPDATE case_cabinets SET kind = $1 WHERE case_id = $2`, store.CabinetRequested, caseID); err != nil {
				t.Fatal(err)
			}
		}
		want := 0
		if len(row.Missing) > 0 {
			want = 1
		}
		if gap := openGap(tc.finalDesign(caseID), store.ReadinessGapKind(row.List)); gap == nil || gap.Undecided != want {
			t.Errorf("%s %v: gap = %+v, want %d undecided", row.List, row.Row, gap, want)
		}
	}
}

func TestAConfirmedListWithAnOpenRowIsNotSettled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("還沒定")
	tc.confirmAircons(tc.sentAircons(caseID, airconSpec("主臥", 2800), unplacedAircon()), store.AirconsReply{}, http.StatusOK)

	design := tc.finalDesign(caseID)
	if settled := settledOf(design, store.FinalAircons); settled != nil {
		t.Errorf("an air-con without a place counts as settled: %+v", settled)
	}
	if gap := openGap(design, store.GapAircons); gap == nil || !gap.LeftOpen || gap.Undecided != 1 || gap.Sent || gap.Edited || gap.Asked {
		t.Fatalf("gap = %+v", gap)
	}
	progress := tc.anonymous().shareView(tc.progressToken(caseID)).Progress
	if progress.Aircons == nil || progress.Aircons.Undecided != 1 {
		t.Errorf("progress page = %+v", progress.Aircons)
	}

	unplaced := slices.IndexFunc(tc.aircons(caseID).Aircons, func(aircon store.Aircon) bool { return aircon.Place == "" })
	tc.editAircon(tc.aircons(caseID).Aircons[unplaced].ID, airconSpec("客廳", 6300))
	var list store.AirconList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/aircons/share", caseID), nil, http.StatusOK, &list)
	tc.markShareSent(list.ShareToken)
	tc.confirmAircons(list.ShareToken, store.AirconsReply{}, http.StatusOK)
	if design := tc.finalDesign(caseID); settledOf(design, store.FinalAircons) == nil || openGap(design, store.GapAircons) != nil {
		t.Errorf("once every row is decided and confirmed the list is settled: %+v", design)
	}
}

func TestTheDesignStageWaitsForOpenRows(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("階段")
	token := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90), undecidedDoor())
	if stage := tc.boardEntry(caseID).Stage; stage.step(store.StageChoices).State != stepWaiting {
		t.Fatalf("the client can confirm what is decided: %+v", stage.step(store.StageChoices))
	}
	tc.confirmDoors(token, store.DoorsReply{}, http.StatusOK)
	entry := tc.boardEntry(caseID)
	if step := entry.Stage.step(store.StageChoices); step.State != stepTodo {
		t.Errorf("choices = %+v", step)
	}
	if entry.WaitingFor != leadWaitsForDesigner || len(entry.LeftOpen) != 1 || entry.LeftOpen[0] != (openListBrief{Kind: todoDoors, Undecided: 1}) {
		t.Errorf("board entry waits for %s with %+v", entry.WaitingFor, entry.LeftOpen)
	}
}

func TestASignedCaseStaysOnTheBoardWhileRowsAreOpen(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.confirmAircons(tc.sentAircons(caseID, airconSpec("主臥", 2800), unplacedAircon()), store.AirconsReply{}, http.StatusOK)
	if entry := tc.boardEntry(caseID); entry.Group != boardDesigner || len(entry.LeftOpen) != 1 || entry.LeftOpen[0].Kind != todoAircons {
		t.Fatalf("board entry = %s %+v", entry.Group, entry.LeftOpen)
	}
}

func TestAListWithNothingDecidedIsNotTheClientsTurn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("全都還沒定")
	tc.sentAircons(caseID, unplacedAircon())
	if waiting := tc.listedCases()[caseID].ClientTodos; waiting != 0 {
		t.Errorf("the designer is told to wait for %d answers", waiting)
	}
	todos := tc.progressTodos(tc.progressToken(caseID))
	if len(todos) != 1 || todos[0].Kind != todoAircons || !todos[0].Revising {
		t.Errorf("client todos = %+v", todos)
	}
	if gap := openGap(tc.finalDesign(caseID), store.GapAircons); gap == nil || !gap.LeftOpen {
		t.Errorf("gap = %+v", gap)
	}
}

func TestCrewReadinessNamesConfirmedListsWithOpenRows(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("進場前")
	tc.confirmDoors(tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90), undecidedDoor()), store.DoorsReply{}, http.StatusOK)
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作工程", StartsOn: tc.dayFromNow(3), EndsOn: tc.dayFromNow(5)})
	gaps := tc.crewReadiness(caseID)[0].Gaps
	i := slices.IndexFunc(gaps, func(gap store.ReadinessGap) bool { return gap.Kind == store.GapDoors })
	if i < 0 || !gaps[i].LeftOpen || gaps[i].Undecided != 1 {
		t.Fatalf("gaps = %+v", gaps)
	}
}

func TestClientsAskOnEveryListWithoutSendingItBack(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("清單提問")
	client := tc.anonymous()
	links := map[store.ShareKind]string{
		store.ShareDoors:    tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90)),
		store.ShareAircons:  tc.sentAircons(caseID, airconSpec("主臥", 2800)),
		store.ShareLights:   tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 4, 9)),
		store.ShareOutlets:  tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視櫃")),
		store.ShareCabinets: tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120)),
		store.ShareNeeds:    tc.sentNeeds(caseID, store.NeedInput{Space: "書房", Text: "要大桌子", Priority: store.NeedMust}),
	}
	before := tc.finalDesign(caseID)
	for kind, token := range links {
		if view := client.shareView(token); view.Questions == nil || !view.Questions.CanAsk {
			t.Fatalf("%s takes no questions: %+v", kind, view.Questions)
		}
		var view shareView
		client.do(http.MethodPost, "/api/share/"+token+"/requests", store.ClientRequestInput{Name: "王太太", Description: "這樣會不會太吵？"}, http.StatusCreated, &view)
		if items := view.Questions.Items; len(items) != 1 || items[0].Description != "這樣會不會太吵？" || items[0].SourceToken != "" {
			t.Errorf("%s shows %+v", kind, items)
		}
	}
	if after := tc.finalDesign(caseID); openLines(after) != openLines(before) {
		t.Errorf("asking changed the lists:\n%s\nwant\n%s", openLines(after), openLines(before))
	}
	if asked := tc.listedCases()[caseID].ListsAsked; len(asked) != 0 {
		t.Errorf("asking sent lists back: %v", asked)
	}
	var requests []store.ClientRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", caseID), nil, http.StatusOK, &requests)
	for _, request := range requests {
		if links[request.SourceKind] == "" || request.SourceToken != links[request.SourceKind] {
			t.Errorf("designer sees %+v", request)
		}
	}
	if open := tc.caseSummary(caseID).OpenClientRequests; len(requests) != 6 || open != 6 {
		t.Errorf("%d requests, %d open", len(requests), open)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if !slices.ContainsFunc(activity, func(entry store.Activity) bool { return entry.Title == "室內門表的問題" }) {
		t.Errorf("activity = %+v", activity)
	}
}

func TestListQuestionsStopAfterAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("驗收後")
	token := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90))
	tc.acceptCase(caseID)
	client := tc.anonymous()
	if view := client.shareView(token); view.Questions == nil || view.Questions.CanAsk {
		t.Fatalf("questions = %+v", view.Questions)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/requests", store.ClientRequestInput{Name: "王太太", Description: "還能問嗎"}, http.StatusConflict, nil)
}
