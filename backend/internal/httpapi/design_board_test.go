package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) designBoard() []boardEntry {
	tc.t.Helper()
	var board designBoard
	tc.do(http.MethodGet, "/api/design-board", nil, http.StatusOK, &board)
	return board.Cases
}

func (tc *testClient) boardEntry(caseID int64) boardEntry {
	tc.t.Helper()
	board := tc.designBoard()
	at := slices.IndexFunc(board, func(entry boardEntry) bool { return entry.Case.ID == caseID })
	if at < 0 {
		tc.t.Fatalf("case %d is not on the design board", caseID)
	}
	return board[at]
}

func (tc *testClient) onDesignBoard(caseID int64) bool {
	tc.t.Helper()
	return slices.ContainsFunc(tc.designBoard(), func(entry boardEntry) bool { return entry.Case.ID == caseID })
}

func (tc *testClient) plannedCase(name, startOn string) int64 {
	tc.t.Helper()
	caseID := tc.newCase(name)
	tc.updateCase(caseID, func(input *store.CaseInput) { input.StartOn = startOn })
	return caseID
}

func (tc *testClient) updateCase(caseID int64, change func(*store.CaseInput)) {
	tc.t.Helper()
	input := tc.caseDetail(caseID).CaseInput
	change(&input)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), input, http.StatusOK, nil)
}

func (tc *testClient) dayFromNow(days int) string {
	return tc.clock.In(taipei).AddDate(0, 0, days).Format(time.DateOnly)
}

func boardNames(board []boardEntry) []string {
	names := make([]string, len(board))
	for i, entry := range board {
		names[i] = string(entry.Group) + ":" + entry.Case.Name
	}
	return names
}

func TestDesignBoardAgreesWithTheCasePageAndTheLeads(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	untouched := tc.newCase("剛建案")
	needs := tc.newCase("等需求")
	tc.sentNeeds(needs, needInput("廚房", "洗碗機", store.NeedMust))
	proposal := tc.newCase("等提案")
	photo := tc.uploadPhoto(proposal).ID
	tc.sentProposal(proposal, proposalInput(proposalOption("木質", photo), proposalOption("純白", photo)))
	quoted := tc.newCase("等報價")
	sent := tc.draftQuoteVersion(quoted, item("木作", "系統櫃", "式", 1000, 120000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", sent.ID), nil, http.StatusOK, nil)
	tc.passDays(5)

	leads := map[int64]lead{}
	for _, l := range tc.leadBoard().Leads {
		leads[l.ID] = l
	}
	board := tc.designBoard()
	if len(board) != len(leads) || len(board) != 4 {
		t.Fatalf("board = %v, %d leads", boardNames(board), len(leads))
	}
	for _, entry := range board {
		detail := tc.caseDetail(entry.Case.ID)
		listed := leads[entry.Case.ID]
		if entry.WaitingFor != listed.WaitingFor || entry.Lead.Action != listed.Action {
			t.Errorf("%s waits for %s %+v, the leads page says %s %+v", entry.Case.Name, entry.WaitingFor, entry.Lead.Action, listed.WaitingFor, listed.Action)
		}
		if entry.Stage.Next != detail.DesignStage.Next || stageStates(*entry.Stage) != stageStates(*detail.DesignStage) {
			t.Errorf("%s: stage %s next %s, the case page says %s next %s", entry.Case.Name, stageStates(*entry.Stage), entry.Stage.Next, stageStates(*detail.DesignStage), detail.DesignStage.Next)
		}
	}
	if entry := tc.boardEntry(untouched); !entry.Idle || entry.Days != 5 || entry.Waiting != nil {
		t.Errorf("untouched case = %+v", entry)
	}
	for caseID, kind := range map[int64]clientTodoKind{proposal: todoProposal, quoted: todoQuote} {
		entry := tc.boardEntry(caseID)
		if entry.Group != boardClient || entry.Idle || entry.Days != 5 || entry.Waiting == nil || entry.Waiting.Kind != kind || entry.Waiting.Token == "" {
			t.Errorf("%s = %+v, waiting %+v", entry.Case.Name, entry.Group, entry.Waiting)
		}
	}
}

func TestDesignBoardPutsCasesThatHoldUpTheStartFirst(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.newCase("等業主")
	sent := tc.draftQuoteVersion(client, item("木作", "系統櫃", "式", 1000, 120000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", sent.ID), nil, http.StatusOK, nil)
	tc.newCase("等我")
	tc.plannedCase("還早", tc.dayFromNow(120))
	tc.plannedCase("晚一點開工", tc.dayFromNow(20))
	tc.plannedCase("快開工", tc.dayFromNow(10))
	due := tc.newCase("快到期")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", due), store.DesignStepInput{Name: "平面配置", DueOn: tc.dayFromNow(4)}, http.StatusCreated, nil)

	board := tc.designBoard()
	want := []string{"holds_up:快開工", "holds_up:晚一點開工", "designer:快到期", "designer:等我", "designer:還早", "client:等業主"}
	if got := boardNames(board); !slices.Equal(got, want) {
		t.Fatalf("order = %v, want %v", got, want)
	}
	if held := board[0].HoldUp; held.Kind != holdUpDesign || held.StartOn != tc.dayFromNow(10) || held.ReadyOn <= held.StartOn {
		t.Errorf("held up by %+v", held)
	}
	if next := board[2].Deadline; next == nil || next.Kind != boardDesignStep || next.On != tc.dayFromNow(4) || next.Name != "平面配置" {
		t.Errorf("next deadline = %+v", next)
	}
	if next := board[4].Deadline; next == nil || next.Kind != boardStart || next.On != tc.dayFromNow(120) {
		t.Errorf("next deadline = %+v", next)
	}
}

func TestDesignBoardFollowsTheCasesOwnDesignSchedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.plannedCase("林宅", tc.dayFromNow(12))
	if tc.boardEntry(caseID).Group != boardHoldsUp {
		t.Fatal("a case at the first step cannot start in twelve days")
	}
	var schedule store.DesignSchedule
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", caseID), store.DesignStepInput{Name: "施工圖", DueOn: tc.dayFromNow(9)}, http.StatusCreated, &schedule)
	if entry := tc.boardEntry(caseID); entry.Group != boardDesigner || entry.Deadline.On != tc.dayFromNow(9) {
		t.Fatalf("the own schedule ends before the start: %s %+v", entry.Group, entry.HoldUp)
	}
	tc.changeDesignStep(schedule.Steps[0], tc.dayFromNow(12), false)
	if entry := tc.boardEntry(caseID); entry.HoldUp == nil || entry.HoldUp.ReadyOn != tc.dayFromNow(12) || entry.HoldUp.StartOn != tc.dayFromNow(12) {
		t.Fatalf("held up by %+v", entry.HoldUp)
	}
}

func TestDesignBoardTurnsToTheDesignerWhenTheClientReplied(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	sent := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 120000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", sent.ID), nil, http.StatusOK, &sent)
	if entry := tc.boardEntry(caseID); entry.Group != boardClient {
		t.Fatalf("group = %s", entry.Group)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/requests", map[string]any{"name": "林先生", "description": "櫃子可以改淺色嗎"}, http.StatusCreated, nil)
	tc.passDays(3)
	if entry := tc.boardEntry(caseID); entry.Group != boardDesigner || entry.Idle || entry.Days != 3 || entry.Waiting != nil {
		t.Fatalf("after a question = %s, %d days, idle %v", entry.Group, entry.Days, entry.Idle)
	}
}

func TestDesignBoardKeepsASignedCaseUntilItsDesignIsDoneOrWorkBegins(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	if tc.onDesignBoard(caseID) {
		t.Fatal("a signed case with nothing left to design is listed")
	}
	var schedule store.DesignSchedule
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", caseID), store.DesignStepInput{Name: "施工圖", DueOn: tc.dayFromNow(10)}, http.StatusCreated, &schedule)
	entry := tc.boardEntry(caseID)
	if !entry.Signed || entry.Stage != nil || entry.Lead != nil || entry.Group != boardDesigner || entry.Deadline.Name != "施工圖" {
		t.Fatalf("signed case = %+v", entry)
	}
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: tc.dayFromNow(7), EndsOn: tc.dayFromNow(8)})
	if entry := tc.boardEntry(caseID); entry.HoldUp == nil || entry.HoldUp.Kind != holdUpDesign || entry.StartOn != tc.dayFromNow(7) {
		t.Fatalf("crew enters before the drawings are done: %+v", entry.HoldUp)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", visit), store.CrewAssignmentInput{Trade: "拆除", StartsOn: tc.dayFromNow(0), EndsOn: tc.dayFromNow(1)}, http.StatusOK, nil)
	if tc.onDesignBoard(caseID) {
		t.Fatal("a case under construction is still listed")
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", visit), store.CrewAssignmentInput{Trade: "拆除", StartsOn: tc.dayFromNow(30), EndsOn: tc.dayFromNow(31)}, http.StatusOK, nil)
	tc.markDesignSteps(caseID, true, schedule.Steps[0])
	if tc.onDesignBoard(caseID) {
		t.Fatal("a signed case whose design is done is still listed")
	}
}

func TestDesignBoardWarnsWhenMaterialsAreTooLateForTheCrew(t *testing.T) {
	t.Parallel()
	sc, _ := newDecidingCase(t)
	selection := sc.addSelection(sc.caseID, store.SelectionInput{Location: "玄關", Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
	entry := sc.boardEntry(sc.caseID)
	if entry.Deadline == nil || entry.Deadline.Kind != boardDecide || entry.Deadline.On != "2027-01-10" || entry.Deadline.Name != "玄關 地磚" {
		t.Fatalf("deadline = %+v", entry.Deadline)
	}
	sc.confirmSelections(sc.caseID, selection.ID)
	if next := sc.boardEntry(sc.caseID).Deadline; next == nil || next.Kind != boardOrder || next.On != "2027-01-13" {
		t.Fatalf("deadline after the choice = %+v", next)
	}
	*sc.clock = time.Date(2027, 1, 14, 2, 0, 0, 0, time.UTC)
	sc.login()
	for _, step := range []store.DesignStepInput{{Name: "施工圖", DueOn: "2027-01-15"}} {
		sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", sc.caseID), step, http.StatusCreated, nil)
	}
	held := sc.boardEntry(sc.caseID).HoldUp
	if held == nil || held.Kind != holdUpOrder || held.OrderBy != "2027-01-13" || held.StartOn != "2027-01-27" || held.Name != "玄關 地磚" {
		t.Fatalf("held up by %+v", held)
	}
}

func TestDesignBoardQueriesDoNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	add := func(name string) {
		caseID := tc.plannedCase(name, tc.dayFromNow(30))
		tc.sentNeeds(caseID, needInput("廚房", "洗碗機", store.NeedMust))
		tc.startDesignSteps(caseID, tc.dayFromNow(0))
		tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
		tc.confirmSelections(caseID)
		tc.addSelection(caseID, store.SelectionInput{Item: "壁磚", Spec: "白", Trade: "泥作"})
		tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: tc.dayFromNow(30), EndsOn: tc.dayFromNow(32)})
	}
	queries := func() int64 {
		before := counter.count.Load()
		tc.designBoard()
		return counter.count.Load() - before
	}
	add("甲")
	few := queries()
	for _, name := range []string{"乙", "丙", "丁", "戊"} {
		add(name)
	}
	if many := queries(); many != few || many > 28 {
		t.Fatalf("the design board ran %d queries with 1 case and %d with 5", few, many)
	}
	counter.latency.Store(int64(simulatedDatabaseRoundTrip))
	tc.checkRoundTrips(counter, "/api/design-board", 5)
}

func TestDesignBoardKeepsAnUnsentLinkOnTheDesignerUntilItIsSent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.askedSizes(caseID, "冰箱")
	token := tc.progressToken(caseID)
	if entry := tc.boardEntry(caseID); entry.Group != boardDesigner || entry.Unsent == nil || entry.Unsent.Kind != todoItemSizes || entry.Waiting != nil {
		t.Fatalf("before sending = %s, unsent %+v, waiting %+v", entry.Group, entry.Unsent, entry.Waiting)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items/sizes-asked", caseID), nil, http.StatusOK, nil)
	tc.passDays(3)
	entry := tc.boardEntry(caseID)
	if entry.Group != boardClient || entry.Unsent != nil || entry.Days != 3 || entry.Waiting == nil || entry.Waiting.Token != token {
		t.Fatalf("after sending = %s, %d days, waiting %+v", entry.Group, entry.Days, entry.Waiting)
	}
}

func TestLeadsAndDesignBoardAgreeWhoseTurnItIsAfterTheClientReplied(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	waiting := func(name string) int64 {
		caseID, _ := tc.sentQuote(name)
		return caseID
	}
	client := tc.anonymous()

	asked := waiting("請你改清單")
	needs := tc.sentNeeds(asked, needInput("客廳", "大收納櫃", store.NeedMust))
	client.do(http.MethodPost, "/api/share/"+needs+"/needs-ask-change", map[string]any{"name": "王太太", "seen": client.shareView(needs).Needs.Seen, "message": "沙發旁邊也要"}, http.StatusOK, nil)

	added := waiting("補充清單")
	tc.confirmNeeds(tc.sentNeeds(added, needInput("客廳", "大收納櫃", store.NeedMust)), store.NeedsReply{Added: []store.NeedAddition{{Space: "陽台", Text: "曬衣桿", Priority: store.NeedWant}}}, http.StatusOK)

	moved := waiting("想改時間")
	var visit store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", moved), store.AppointmentInput{StartsOn: tc.dayFromNow(5), Title: "選材"}, http.StatusCreated, &visit)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", tc.progressToken(moved), visit.ID), store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: tc.dayFromNow(7)}, http.StatusOK, nil)

	resized := waiting("改尺寸")
	fridge := tc.askedSizes(resized, "冰箱")[0]
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-items/%d/size", fridge.ID), store.ClientItemSizeInput{ClientItemSpec: fridgeSpec()}, http.StatusOK, nil)
	tc.markSizesUsed(resized, true, http.StatusOK, store.SeenClientItemSize{ID: fridge.ID, Seen: 1})
	wider := fridgeSpec()
	wider.WidthMm = 910
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/size", tc.progressToken(resized), fridge.ID), store.ClientItemSizeReplyInput{ClientItemSpec: wider, Seen: 1}, http.StatusOK, nil)

	redone := waiting("選材都不要")
	floor := tc.addSelection(redone, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "橡木"})
	choices := tc.sentShareLink("/api/cases/%d/selections-link", redone).Token
	client.do(http.MethodPost, "/api/share/"+choices+"/confirm", map[string]any{"name": "王太太", "seen": tc.seenSelections(choices), "replies": []store.SelectionReply{{SelectionID: floor.ID, None: true}}}, http.StatusOK, nil)

	silent := waiting("還沒回")
	leads := map[int64]lead{}
	for _, listed := range tc.leadBoard().Leads {
		leads[listed.ID] = listed
	}
	for caseID, about := range map[int64]leadReplyAbout{asked: "needs", added: "needs", moved: replyOnAppointments, resized: replyOnItemSizes, redone: replyOnSelections} {
		listed, entry := leads[caseID], tc.boardEntry(caseID)
		if listed.WaitingFor != leadWaitsForDesigner || listed.Action != (leadAction{Kind: leadAnswerClient, About: about}) || listed.Reminder != nil {
			t.Errorf("%s waits for %s, action %+v", listed.Name, listed.WaitingFor, listed.Action)
		}
		if entry.WaitingFor != listed.WaitingFor {
			t.Errorf("%s waits for %s on the design board, %s on the leads page", listed.Name, entry.WaitingFor, listed.WaitingFor)
		}
	}
	if listed := leads[silent]; listed.WaitingFor != leadWaitsForClient || tc.boardEntry(silent).WaitingFor != leadWaitsForClient {
		t.Errorf("a client who has not replied waits for %s", listed.WaitingFor)
	}
}
