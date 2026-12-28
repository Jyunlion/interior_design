package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (sc selectionCase) takeBackPath(id int64) string {
	return fmt.Sprintf("/api/share/%s/selections/%d/take-back", sc.link, id)
}

func (sc selectionCase) takeBack(id int64) shareView {
	sc.t.Helper()
	var view shareView
	sc.anonymous().do(http.MethodPost, sc.takeBackPath(id), store.SelectionTakeBackInput{Name: "陳先生"}, http.StatusOK, &view)
	return view
}

func (sc selectionCase) takeBacks() []store.SelectionTakeBack {
	sc.t.Helper()
	var listed []store.SelectionTakeBack
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-take-backs", sc.caseID), nil, http.StatusOK, &listed)
	return listed
}

func takeBackIDs(view shareView) []int64 {
	ids := []int64{}
	for _, selection := range view.Selections {
		if selection.TakeBackUntil != nil {
			ids = append(ids, selection.ID)
		}
	}
	return slices.Sorted(slices.Values(ids))
}

func TestTakenBackConfirmationReopensTheItemEverywhere(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	white := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "亮面白", Note: "錯縫", Trade: "泥作", PriceDelta: delta(9000)})
	gray := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "霧面灰", Trade: "泥作"})
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "超耐磨", Trade: "木作"})
	crewLink := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-24", EndsOn: "2026-12-26"}))
	sc.markShareSent(sc.link)
	*sc.clock = sc.clock.Add(26 * time.Hour)
	sc.login()
	view := sc.answer(http.StatusOK, confirmRequest{Choices: []int64{white.ID, floor.ID}, Replies: []store.SelectionReply{{SelectionID: white.ID, Comment: "縫隙深灰"}}})
	answeredAt := *sc.clock
	if ids := takeBackIDs(view); !slices.Equal(ids, []int64{white.ID, floor.ID}) {
		t.Fatalf("answers that can be taken back = %v", ids)
	}
	if summary := sc.caseSummary(); summary.PendingSelections != 0 || summary.SelectionsToPrice != 1 || len(summary.SelectionsToOrder) != 1 || summary.CrewReadiness[0].Gaps[0].Kind == store.GapSelections {
		t.Fatalf("before = %+v", summary)
	}

	*sc.clock = sc.clock.Add(time.Hour)
	takenBackAt := *sc.clock
	view = sc.takeBack(white.ID)
	if ids := takeBackIDs(view); !slices.Equal(ids, []int64{floor.ID}) {
		t.Fatalf("after = %v", ids)
	}
	listed := sc.selections()
	for _, id := range []int64{white.ID, gray.ID} {
		if s := listed[id]; s.Status != store.SelectionDraft || s.ConfirmedAt != nil || s.ConfirmedBy != "" || s.ClientComment != "" {
			t.Fatalf("option %d = %+v", id, s)
		}
	}
	sc.sendsDrawingsOnLine(sc.caseID)
	summary := sc.caseSummary()
	if summary.PendingSelections != 1 || summary.SelectionsToPrice != 0 || len(summary.SelectionsToOrder) != 0 || len(sc.selectionOrders().ToOrder) != 1 {
		t.Fatalf("summary = %+v", summary)
	}
	if gap := summary.CrewReadiness[0].Gaps[0]; gap.Kind != store.GapSelections || !slices.Equal(gap.Names, []string{"客浴 壁磚"}) {
		t.Fatalf("readiness = %+v", gap)
	}
	assertCrewSelections(t, sc.crewSelections(crewLink), []shareCrewSelection{{Location: "客浴", Item: "壁磚", PhotoIDs: []int64{}, Waiting: true}})
	todo := todoOfKind(t, sc.designerTodos(sc.caseID), todoSelections)
	if todo.Count != 1 || todo.Since == nil || !todo.Since.Equal(takenBackAt) || summary.SelectionRemindsDue != 0 {
		t.Fatalf("the wait starts when the answer was taken back: %+v", todo)
	}
	sc.toChangeOrder(http.StatusConflict, white.ID)
	sc.order(http.StatusConflict, orderOf(white.ID))

	if activity := sc.latestActivity(); activity.Kind != store.ActivitySelectionTakenBack || activity.Title != "客浴 壁磚的確認（亮面白）" || activity.By != "陳先生" || activity.Detail != "縫隙深灰" {
		t.Fatalf("activity = %+v", activity)
	}
	record := sc.takeBacks()[0]
	if record.SelectionID == nil || *record.SelectionID != white.ID || record.Answer != store.SelectionConfirmed || record.Spec != "亮面白" || record.Note != "錯縫" || *record.PriceDelta != 9000 ||
		record.Comment != "縫隙深灰" || record.AnsweredBy != "陳小姐" || !record.AnsweredAt.Equal(answeredAt) || record.TakenBackBy != "陳先生" || !record.TakenBackAt.Equal(takenBackAt) {
		t.Fatalf("history = %+v", record)
	}

	if message := sc.anonymous().refusal(sc.takeBackPath(white.ID), store.SelectionTakeBackInput{Name: "陳先生"}); !strings.Contains(message, "已經收回") {
		t.Fatalf("second tap = %q", message)
	}
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{gray.ID}})
	if listed = sc.selections(); listed[gray.ID].Status != store.SelectionConfirmed || listed[white.ID].Status != store.SelectionDeclined || len(sc.takeBacks()) != 1 {
		t.Fatalf("after answering again = %+v", listed)
	}
}

func TestTakingBackADislikeKeepsATraceAfterTheOptionsAreGone(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	earlier := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "白橡木"})
	earlierOther := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "柚木"})
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{earlier.ID}})
	walnut := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "胡桃木", PriceDelta: delta(100)})
	ash := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "梣木"})
	view := sc.answer(http.StatusOK, confirmRequest{Replies: []store.SelectionReply{{SelectionID: ash.ID, None: true, Comment: "太深"}}})
	if ids := takeBackIDs(view); !slices.Equal(ids, []int64{walnut.ID, ash.ID}) {
		t.Fatalf("only the latest answer can be taken back: %v", ids)
	}
	*sc.clock = sc.clock.Add(time.Minute)
	sc.takeBack(ash.ID)
	listed := sc.selections()
	if listed[walnut.ID].Status != store.SelectionDraft || listed[ash.ID].Status != store.SelectionDraft || listed[earlier.ID].Status != store.SelectionConfirmed || listed[earlierOther.ID].Status != store.SelectionDeclined {
		t.Fatalf("selections = %+v", listed)
	}
	if summary := sc.caseSummary(); summary.SelectionsToRedo != 0 || summary.PendingSelections != 1 {
		t.Fatalf("summary = %+v", summary)
	}
	if activity := sc.latestActivity(); activity.Title != "主臥 地板的「維持原本的」" {
		t.Fatalf("activity = %+v", activity)
	}
	for _, id := range []int64{walnut.ID, ash.ID} {
		sc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", id), nil, http.StatusNoContent, nil)
	}
	record := sc.takeBacks()[0]
	if record.SelectionID != nil || record.Location != "主臥" || record.Item != "地板" || record.Answer != store.SelectionDeclined || record.Spec != "胡桃木、梣木" || record.Comment != "太深" || record.PriceDelta != nil {
		t.Fatalf("history = %+v", record)
	}
	var export caseExport
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", sc.caseID), nil, http.StatusOK, &export)
	if len(export.SelectionTakeBacks) != 1 {
		t.Fatalf("export = %+v", export.SelectionTakeBacks)
	}
}

func TestAnAnswerSomeoneReliesOnCannotBeTakenBack(t *testing.T) {
	t.Parallel()
	crew := func(trade, startsOn string) store.CrewAssignmentInput {
		return store.CrewAssignmentInput{Trade: trade, StartsOn: startsOn, EndsOn: "2026-12-30"}
	}
	confirmCrew := func(sc selectionCase, id int64) {
		sc.anonymous().do(http.MethodPost, "/api/share/"+sc.assignmentLink(id)+"/confirm", map[string]string{"name": "阿明"}, http.StatusOK, nil)
	}
	nothing := func(selectionCase) {}
	for name, tt := range map[string]struct {
		before  func(selectionCase)
		after   func(selectionCase, store.Selection)
		message string

		explained bool
		expired   bool
	}{
		"nothing built":       {before: nothing, after: func(selectionCase, store.Selection) {}},
		"another trade works": {before: func(sc selectionCase) { confirmCrew(sc, sc.assign(sc.caseID, crew("木作", "2026-12-20"))) }, after: func(selectionCase, store.Selection) {}},
		"crew not confirmed":  {before: func(sc selectionCase) { sc.assign(sc.caseID, crew("泥作", "2026-12-24")) }, after: func(selectionCase, store.Selection) {}},
		"crew confirmed before the answer": {before: func(sc selectionCase) { confirmCrew(sc, sc.assign(sc.caseID, crew("泥作", "2026-12-24"))) },
			after: func(selectionCase, store.Selection) {}},
		"crew confirmed": {before: nothing, explained: true, message: "直接跟設計師說", after: func(sc selectionCase, _ store.Selection) {
			confirmCrew(sc, sc.assign(sc.caseID, crew(" 泥作 ", "2026-12-24")))
		}},
		"crew started": {before: func(sc selectionCase) { sc.assign(sc.caseID, crew("泥作", "2026-12-21")) }, message: "直接跟設計師說", explained: true, after: func(selectionCase, store.Selection) {}},
		"material ordered": {before: nothing, explained: true, message: "直接跟設計師說", after: func(sc selectionCase, tile store.Selection) {
			sc.order(http.StatusCreated, orderOf(tile.ID))
		}},
		"change order drafted": {before: nothing, after: func(sc selectionCase, tile store.Selection) { sc.toChangeOrder(http.StatusOK, tile.ID) }},
		"price settled": {before: nothing, explained: true, message: "直接跟設計師說", after: func(sc selectionCase, tile store.Selection) {
			sc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/selection-price-settled", sc.caseID), store.SelectionPriceSettledInput{SelectionIDs: []int64{tile.ID}, Settled: true}, http.StatusOK, nil)
		}},
		"new option offered": {before: nothing, message: "直接跟設計師說", after: func(sc selectionCase, tile store.Selection) {
			sc.addSelection(sc.caseID, store.SelectionInput{Location: tile.Location, Item: tile.Item, Spec: "再一款"})
		}},
		"a day later": {before: nothing, expired: true, message: "超過 24 小時", after: func(sc selectionCase, _ store.Selection) {
			*sc.clock = sc.clock.Add(24 * time.Hour)
			sc.login()
		}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			sc := newOrderingCase(t)
			tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "亮面白", Trade: "泥作", PriceDelta: delta(500)})
			tt.before(sc)
			*sc.clock = sc.clock.Add(time.Minute)
			sc.answer(http.StatusOK, confirmRequest{Choices: []int64{tile.ID}})
			*sc.clock = sc.clock.Add(time.Minute)
			tt.after(sc, tile)
			_, body := sc.anonymous().fetch("/api/share/" + sc.link)
			var view shareView
			if err := json.Unmarshal(body, &view); err != nil {
				t.Fatal(err)
			}
			if offered := len(takeBackIDs(view)) == 1; offered != (tt.message == "") {
				t.Fatalf("offered = %v", offered)
			}
			if index := slices.IndexFunc(view.Selections, func(s store.Selection) bool { return s.ID == tile.ID }); index >= 0 && (view.Selections[index].TakeBackBlocked == store.TakeBackBlockedByWork) != tt.explained {
				t.Fatalf("reason = %q", view.Selections[index].TakeBackBlocked)
			}
			if index := slices.IndexFunc(view.Selections, func(s store.Selection) bool { return s.ID == tile.ID }); index >= 0 && (view.Selections[index].TakeBackBlocked == "expired") != tt.expired {
				t.Fatalf("expired reason = %q", view.Selections[index].TakeBackBlocked)
			}
			if tt.message == "" {
				sc.takeBack(tile.ID)
				return
			}
			if message := sc.anonymous().refusal(sc.takeBackPath(tile.ID), store.SelectionTakeBackInput{Name: "陳先生"}); !strings.Contains(message, tt.message) || strings.Contains(message, "變更單") {
				t.Fatalf("message = %q", message)
			}
			if status := sc.selections()[tile.ID].Status; status != store.SelectionConfirmed || len(sc.takeBacks()) != 0 {
				t.Fatalf("status = %s", status)
			}
		})
	}
}

func TestTakeBackStaysInsideItsCaseAndLink(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Item: "壁磚", Spec: "亮面白"})
	otherCase := sc.newCase("別案")
	other := sc.addSelection(otherCase, store.SelectionInput{Item: "地板", Spec: "超耐磨"})
	sc.confirmSelections(otherCase)
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{tile.ID}})
	client := sc.anonymous()
	named := store.SelectionTakeBackInput{Name: "陳先生"}
	client.do(http.MethodPost, sc.takeBackPath(other.ID), named, http.StatusNotFound, nil)
	client.do(http.MethodPost, sc.takeBackPath(tile.ID), store.SelectionTakeBackInput{Name: " "}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/selections/%d/take-back", sc.progressToken(sc.caseID), tile.ID), named, http.StatusBadRequest, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-take-backs", sc.caseID), nil, http.StatusUnauthorized, nil)
	tap := shareWrite{method: http.MethodPost, path: sc.takeBackPath(tile.ID), body: `{"name":"陳先生"}`}
	if statuses := client.statusesAtOnce(tap, tap); !slices.Equal(statuses, []int{http.StatusOK, http.StatusConflict}) {
		t.Fatalf("statuses = %v", statuses)
	}
	if len(sc.takeBacks()) != 1 {
		t.Fatalf("history = %+v", sc.takeBacks())
	}
}

func TestTakingBackADislikeOfTheFirstOptionsSaysSo(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	walnut := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "胡桃木"})
	sc.answer(http.StatusOK, confirmRequest{Replies: []store.SelectionReply{{SelectionID: walnut.ID, None: true, Comment: "太深"}}})
	*sc.clock = sc.clock.Add(time.Minute)
	sc.takeBack(walnut.ID)
	if status := sc.selections()[walnut.ID].Status; status != store.SelectionDraft {
		t.Fatalf("status = %s", status)
	}
	if activity := sc.latestActivity(); activity.Title != "主臥 地板的「都不喜歡」" {
		t.Fatalf("activity = %+v", activity)
	}
	if record := sc.takeBacks()[0]; record.Answer != store.SelectionRejected || record.Comment != "太深" {
		t.Fatalf("history = %+v", record)
	}
}
