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

func (tc *testClient) selectionInPerson(id int64, chosen bool, wantStatus int) store.Selection {
	tc.t.Helper()
	var selection store.Selection
	var out any = &selection
	if wantStatus != http.StatusOK {
		out = nil
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/selections/%d/in-person", id), store.SelectionInPersonInput{Chosen: chosen}, wantStatus, out)
	return selection
}

func (tc *testClient) startMeeting(caseID int64) store.MeetingChanges {
	tc.t.Helper()
	var changes store.MeetingChanges
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meeting-agenda/start", caseID), nil, http.StatusOK, &changes)
	return changes
}

func (tc *testClient) wrapUp(caseID int64, changes ...string) store.MeetingNote {
	tc.t.Helper()
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meeting-agenda/meetings", caseID), store.AgendaMinutesInput{Changes: changes}, http.StatusOK, &note)
	return note
}

func tilePair(sc selectionCase) (white, gray store.Selection) {
	white = sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "亮面白", Trade: "泥作", PriceDelta: delta(9000)})
	gray = sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "霧面灰", Trade: "泥作"})
	return white, gray
}

func TestAChoiceMadeInPersonCountsButIsNotTheClientsConfirmation(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	white, gray := tilePair(sc)
	crewLink := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-28", EndsOn: "2026-12-30"}))
	sc.markShareSent(sc.link)
	signed := sc.caseSummary().SignedDocumentsCount
	news := func() (activity []store.Activity) {
		sc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
		return activity
	}

	chosen := sc.selectionInPerson(white.ID, true, http.StatusOK)
	if chosen.Status != store.SelectionConfirmed || chosen.InPersonAt == nil || !chosen.InPersonAt.Equal(*sc.clock) || chosen.ConfirmedBy != "" {
		t.Fatalf("chosen = %+v", chosen)
	}
	listed := sc.selections()
	if !listed[white.ID].InPersonUndo || listed[gray.ID].Status != store.SelectionDeclined || listed[gray.ID].InPersonAt != nil {
		t.Fatalf("listed = %+v", listed)
	}
	summary := sc.caseSummary()
	if summary.PendingSelections != 0 || summary.SelectionsToPrice != 1 || len(summary.SelectionsToOrder) != 1 || summary.SignedDocumentsCount != signed {
		t.Fatalf("summary = %+v", summary)
	}
	if recent := news(); len(recent) != 0 {
		t.Fatalf("a choice she recorded herself is not news: %+v", recent)
	}
	assertCrewSelections(t, sc.crewSelections(crewLink), []shareCrewSelection{{Location: "客浴", Item: "壁磚", Spec: "亮面白", PhotoIDs: []int64{}, PriceUnsigned: true}})
	if todos := sc.designerTodos(sc.caseID); slices.ContainsFunc(todos, func(todo designerTodoResponse) bool { return todo.Kind == todoSelections }) {
		t.Fatalf("nothing waits for the client any more: %+v", todos)
	}
	if shown := sc.sharedSelection(white.ID); shown.InPersonAt == nil || shown.InPersonUndo || shown.ConfirmedBy != "" || shown.TakeBackUntil == nil {
		t.Fatalf("client sees %+v", shown)
	}

	if order := sc.toChangeOrder(http.StatusOK, white.ID); order.Total != 9000 || strings.Contains(order.Reason, "確認") {
		t.Fatalf("change order = %+v", order)
	}
	sc.selectionInPerson(gray.ID, true, http.StatusOK)
	listed = sc.selections()
	if listed[gray.ID].Status != store.SelectionConfirmed || listed[gray.ID].InPersonAt == nil || listed[white.ID].Status != store.SelectionDeclined || listed[white.ID].InPersonAt != nil || len(sc.changeOrders()) != 0 {
		t.Fatalf("switched = %+v", listed)
	}
	sc.selectionInPerson(gray.ID, false, http.StatusOK)
	listed = sc.selections()
	for _, id := range []int64{white.ID, gray.ID} {
		if s := listed[id]; s.Status != store.SelectionDraft || s.InPersonAt != nil || s.ConfirmedAt != nil {
			t.Fatalf("undone option = %+v", s)
		}
	}
	if sc.caseSummary().PendingSelections != 1 || len(sc.takeBacks()) != 0 {
		t.Fatal("undoing her own record leaves the place open without a client take back")
	}
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{white.ID}})
	sc.selectionInPerson(white.ID, false, http.StatusConflict)
	sc.selectionInPerson(gray.ID, true, http.StatusConflict)
	sc.selectionInPerson(999999, true, http.StatusNotFound)
	sc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/selections/%d/in-person", white.ID), store.SelectionInPersonInput{Chosen: true}, http.StatusUnauthorized, nil)
}

func TestAnAnswerInPersonRefusesTheClientsStalePage(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	white, gray := tilePair(sc)
	seen := sc.seenSelections(sc.link)
	sc.selectionInPerson(white.ID, true, http.StatusOK)
	sc.answer(http.StatusConflict, confirmRequest{Choices: []int64{gray.ID}, Seen: seen})
	*sc.clock = sc.clock.Add(time.Minute)
	sc.takeBack(white.ID)
	if record := sc.takeBacks()[0]; record.AnsweredBy != "" || record.TakenBackBy != "陳先生" || record.Spec != "亮面白" {
		t.Fatalf("history = %+v", record)
	}
	if listed := sc.selections(); listed[white.ID].Status != store.SelectionDraft || listed[white.ID].InPersonAt != nil {
		t.Fatalf("taken back = %+v", listed)
	}
}

func TestAChoiceInPersonCanBeUndoneUntilWorkFollowsIt(t *testing.T) {
	t.Parallel()
	tiler := store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-20", EndsOn: "2026-12-30"}
	for name, tt := range map[string]struct {
		before, after func(selectionCase, store.Selection)
		locked        bool
	}{
		"crew already at work, same day": {before: func(sc selectionCase, _ store.Selection) { sc.assign(sc.caseID, tiler) }},
		"crew already at work, next day": {locked: true, before: func(sc selectionCase, _ store.Selection) { sc.assign(sc.caseID, tiler) }, after: func(sc selectionCase, _ store.Selection) {
			*sc.clock = sc.clock.Add(24 * time.Hour)
			sc.login()
		}},
		"crew confirmed after": {locked: true, after: func(sc selectionCase, _ store.Selection) {
			link := sc.assignmentLink(sc.assign(sc.caseID, tiler))
			sc.anonymous().do(http.MethodPost, "/api/share/"+link+"/confirm", map[string]string{"name": "阿明"}, http.StatusOK, nil)
		}},
		"ordered": {locked: true, after: func(sc selectionCase, tile store.Selection) { sc.order(http.StatusCreated, orderOf(tile.ID)) }},
		"change order sent": {locked: true, after: func(sc selectionCase, tile store.Selection) {
			sc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", sc.toChangeOrder(http.StatusOK, tile.ID).ID), nil, http.StatusOK, nil)
		}},
		"days later": {after: func(sc selectionCase, _ store.Selection) {
			*sc.clock = sc.clock.Add(72 * time.Hour)
			sc.login()
		}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			sc := newOrderingCase(t)
			white, gray := tilePair(sc)
			if tt.before != nil {
				tt.before(sc, white)
			}
			*sc.clock = sc.clock.Add(time.Minute)
			sc.selectionInPerson(white.ID, true, http.StatusOK)
			*sc.clock = sc.clock.Add(time.Minute)
			if tt.after != nil {
				tt.after(sc, white)
			}
			if offered := sc.selections()[white.ID].InPersonUndo; offered == tt.locked {
				t.Fatalf("offered = %t", offered)
			}
			if !tt.locked {
				sc.selectionInPerson(white.ID, false, http.StatusOK)
				return
			}
			for id, chosen := range map[int64]bool{white.ID: false, gray.ID: true} {
				if message := sc.refusal(fmt.Sprintf("/api/selections/%d/in-person", id), store.SelectionInPersonInput{Chosen: chosen}); !strings.Contains(message, "不能改回") {
					t.Fatalf("message = %q", message)
				}
			}
			if sc.selections()[white.ID].Status != store.SelectionConfirmed {
				t.Fatal("the choice moved although work follows it")
			}
		})
	}
}

func TestTheAgendaShowsOptionsAndRecordsTheChoice(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	photo := sc.uploadPhoto(sc.caseID).ID
	white := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "亮面白", Trade: "泥作", PriceDelta: delta(9000), PhotoIDs: []int64{photo}})
	gray := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "霧面灰", Trade: "泥作"})
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "超耐磨", PriceDelta: delta(-3000)})
	line := agendaLine(t, sc.agenda(sc.caseID).Lines, "客浴 壁磚")
	if len(line.Options) != 2 || line.Options[0].ID != white.ID || *line.Options[0].PriceDelta != 9000 || !slices.Equal(line.Options[0].PhotoIDs, []int64{photo}) || line.InPersonAt != nil || line.Token != "" {
		t.Fatalf("open = %+v", line)
	}
	sc.markShareSent(sc.link)
	if line = agendaLine(t, sc.agenda(sc.caseID).Lines, "客浴 壁磚"); line.Token != sc.link {
		t.Fatalf("the list the client has = %+v", line)
	}

	sc.selectionInPerson(gray.ID, true, http.StatusOK)
	if lines := agendaTitles(sc.agenda(sc.caseID).Lines); slices.Contains(lines, "客浴 壁磚") {
		t.Fatalf("outside a meeting a choice needs no line: %v", lines)
	}
	sc.selectionInPerson(gray.ID, false, http.StatusOK)
	sc.startMeeting(sc.caseID)
	sc.selectionInPerson(white.ID, true, http.StatusOK)
	line = agendaLine(t, sc.agenda(sc.caseID).Lines, "客浴 壁磚")
	if !line.Picked || line.Outcome != store.AgendaTalked || line.Kind != "selections" || line.InPersonAt == nil || !line.InPersonUndo || len(line.Options) != 2 || !line.Options[0].Chosen || line.Options[1].Chosen {
		t.Fatalf("chosen = %+v", line)
	}
	sc.selectionInPerson(white.ID, false, http.StatusOK)
	if line = agendaLine(t, sc.agenda(sc.caseID).Lines, "客浴 壁磚"); line.Outcome != store.AgendaUntouched || line.InPersonAt != nil {
		t.Fatalf("undone = %+v", line)
	}
	sc.selectionInPerson(white.ID, true, http.StatusOK)
	sc.answerAgenda(sc.caseID, "客浴 壁磚", store.AgendaTalked, "貼到天花板")
	want := "1. 客浴 壁磚：選定「亮面白」，加 NT$9,000，簽了變更單才算數。貼到天花板"
	if note := sc.wrapUp(sc.caseID); note.Body != want {
		t.Fatalf("minutes = %q", note.Body)
	}
	if lines := agendaTitles(sc.agenda(sc.caseID).Lines); slices.Contains(lines, "客浴 壁磚") {
		t.Fatalf("a settled choice left the agenda: %v", lines)
	}
}

func TestAMaterialChosenInPersonKeepsItsPlaceOnTheAgenda(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2027-01-12", EndsOn: "2027-01-20"})
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2027-02-12", EndsOn: "2027-02-20"})
	ids := map[string]int64{}
	for _, input := range []store.SelectionInput{
		{Location: "書房", Item: "門片", Spec: "橡木", Trade: "木作"},
		{Location: "客浴", Item: "壁磚", Spec: "亮面白", Trade: "泥作", PriceDelta: delta(9000)},
		{Location: "客浴", Item: "壁磚", Spec: "霧面灰", Trade: "泥作"},
		{Location: "主浴", Item: "地磚", Spec: "洗石子", Trade: "泥作"},
		{Location: "玄關", Item: "壁紙", Spec: "米白", Trade: "壁紙"},
	} {
		ids[input.Spec] = sc.addSelection(sc.caseID, input).ID
	}
	sc.addNeeds(sc.caseID, needInput("主臥", "要梳妝台", store.NeedMust))
	placed := func() []string {
		return slices.DeleteFunc(agendaTitles(sc.agenda(sc.caseID).Lines), func(title string) bool { return strings.HasSuffix(title, "的價差") })
	}
	before := placed()
	if want := []string{"客浴 壁磚", "主浴 地磚", "書房 門片", "玄關 壁紙"}; !slices.Equal(slices.DeleteFunc(slices.Clone(before), func(title string) bool { return !slices.Contains(want, title) }), want) {
		t.Fatalf("before = %v", before)
	}
	sc.startMeeting(sc.caseID)
	for _, spec := range []string{"橡木", "亮面白", "霧面灰", "米白", "洗石子"} {
		sc.selectionInPerson(ids[spec], true, http.StatusOK)
		if after := placed(); !slices.Equal(after, before) {
			t.Fatalf("after choosing %s = %v, want %v", spec, after, before)
		}
	}
	sc.selectionInPerson(ids["橡木"], false, http.StatusOK)
	if after := placed(); !slices.Equal(after, before) {
		t.Fatalf("after undoing = %v, want %v", after, before)
	}
}

func TestTheMinutesListWhatChangedDuringTheMeeting(t *testing.T) {
	t.Parallel()
	tc, caseID := agendaCase(t)
	needs := tc.addNeeds(caseID, needInput("主臥", "要梳妝台", store.NeedWant), needInput("客廳", "放得下鋼琴", store.NeedWant))
	outlet := tc.addOutlets(caseID, outletSpec("客廳", "雙插", 1, 30, "電視")).Outlets[0]
	if started := tc.startMeeting(caseID); len(started.Before.Needs)+len(started.After.Needs)+len(started.Before.Outlets)+len(started.After.Outlets) != 0 || !started.StartedAt.Equal(*tc.clock) {
		t.Fatalf("a new meeting = %+v", started)
	}
	*tc.clock = tc.clock.Add(10 * time.Minute)
	tc.addNeeds(caseID, needInput("玄關", "要穿鞋椅", store.NeedMust))
	tc.do(http.MethodDelete, fmt.Sprintf("/api/needs/%d", needs.Needs[1].ID), nil, http.StatusOK, nil)
	tc.editOutlet(outlet.ID, outletSpec("客廳", "雙插", 2, 30, "電視"))
	tc.addCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.askedSizes(caseID, "冰箱")
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	tc.chooseInPerson(proposal.ID, proposal.Options[0].ID, http.StatusOK)
	changes := tc.startMeeting(caseID)
	if len(changes.Proposals) != 1 || changes.Proposals[0].Option != "木質" || changes.Proposals[0].Title == "" {
		t.Fatalf("proposals = %+v", changes.Proposals)
	}
	if !changes.StartedAt.Equal(tc.clock.Add(-10*time.Minute)) || len(changes.After.Needs) != 1 || changes.After.Needs[0].Text != "要穿鞋椅" || len(changes.Before.Needs) != 1 || changes.Before.Needs[0].Text != "放得下鋼琴" {
		t.Fatalf("needs = %+v", changes)
	}
	if len(changes.Before.Outlets) != 1 || changes.Before.Outlets[0].Quantity != 1 || changes.After.Outlets[0].Quantity != 2 || len(changes.Before.Cabinets) != 0 || changes.After.Cabinets[0].Name != "鞋櫃" || changes.After.Sizes[0].Name != "冰箱" {
		t.Fatalf("lists = %+v", changes)
	}

	tc.addAgendaLine(caseID, "窗簾")
	tc.addAgendaLine(caseID, "沙發")
	tc.answerAgenda(caseID, "窗簾", store.AgendaTalked, "不換")
	tc.answerAgenda(caseID, "沙發", store.AgendaLater, "")
	*tc.clock = tc.clock.Add(48 * time.Hour)
	tc.login()
	if resumed := tc.startMeeting(caseID); len(resumed.After.Cabinets) != 1 {
		t.Fatalf("minutes left for two days keep what changed: %+v", resumed)
	}
	note := tc.wrapUp(caseID, "需求清單：新增 玄關 要穿鞋椅", "  ", "開關插座表：客廳  雙插改成 2 個")
	want := "1. 窗簾：不換\n\n這次改了\n- 需求清單：新增 玄關 要穿鞋椅\n- 開關插座表：客廳 雙插改成 2 個\n\n下次再談\n- 沙發"
	if note.Body != want {
		t.Fatalf("minutes = %q", note.Body)
	}
	if next := tc.startMeeting(caseID); len(next.After.Cabinets) != 0 || !next.StartedAt.Equal(*tc.clock) {
		t.Fatalf("the next meeting starts from today's lists: %+v", next)
	}
	*tc.clock = tc.clock.Add(24 * time.Hour)
	tc.login()
	tc.addCabinets(caseID, cabinetSpec("主臥", "衣櫃", 240))
	if stale := tc.startMeeting(caseID); len(stale.After.Cabinets) != 0 {
		t.Fatalf("a record opened yesterday without notes is not this meeting: %+v", stale)
	}
	if only := tc.wrapUp(caseID, "櫃體表：新增 鞋櫃"); only.Body != "這次改了\n- 櫃體表：新增 鞋櫃" {
		t.Fatalf("changes alone = %q", only.Body)
	}

	long := make([]string, 200)
	for i := range long {
		long[i] = fmt.Sprintf("開關插座表：新增 第 %d 個 %s", i, strings.Repeat("長", 40))
	}
	if body := tc.wrapUp(caseID, long...).Body; len([]rune(body)) > 5000 || !strings.Contains(body, "- 另外還有 ") {
		t.Fatalf("long list = %q", body)
	}
	path := fmt.Sprintf("/api/cases/%d/meeting-agenda/", caseID)
	tc.do(http.MethodPost, path+"meetings", store.AgendaMinutesInput{Changes: append(long, "再一項")}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path+"meetings", store.AgendaMinutesInput{Changes: []string{strings.Repeat("長", 601)}}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPost, path+"start", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/cases/999/meeting-agenda/start", nil, http.StatusNotFound, nil)
}
