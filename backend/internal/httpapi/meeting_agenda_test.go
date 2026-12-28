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

func (tc *testClient) agenda(caseID int64) store.MeetingAgenda {
	tc.t.Helper()
	var agenda store.MeetingAgenda
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/meeting-agenda", caseID), nil, http.StatusOK, &agenda)
	return agenda
}

func (tc *testClient) saveAgendaLine(caseID int64, input store.AgendaLineInput) store.MeetingAgenda {
	tc.t.Helper()
	var agenda store.MeetingAgenda
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/meeting-agenda/lines", caseID), input, http.StatusOK, &agenda)
	return agenda
}

func (tc *testClient) pickAgenda(caseID int64, picked bool, titles ...string) store.MeetingAgenda {
	tc.t.Helper()
	input := store.AgendaPicksInput{Picked: picked}
	lines := tc.agenda(caseID).Lines
	for _, title := range titles {
		input.Lines = append(input.Lines, store.AgendaPick{Key: agendaLine(tc.t, lines, title).Key, Title: title})
	}
	var agenda store.MeetingAgenda
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/meeting-agenda/picks", caseID), input, http.StatusOK, &agenda)
	return agenda
}

func pickedLines(agenda store.MeetingAgenda) []store.AgendaLine {
	return slices.DeleteFunc(slices.Clone(agenda.Lines), func(line store.AgendaLine) bool { return !line.Picked })
}

func (tc *testClient) addAgendaLine(caseID int64, title string) store.MeetingAgenda {
	tc.t.Helper()
	var agenda store.MeetingAgenda
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meeting-agenda/lines", caseID), store.AgendaOwnLineInput{Title: title}, http.StatusOK, &agenda)
	return agenda
}

func (tc *testClient) meetingFromAgenda(caseID int64) store.MeetingNote {
	tc.t.Helper()
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meeting-agenda/meetings", caseID), nil, http.StatusOK, &note)
	return note
}

func agendaTitles(lines []store.AgendaLine) []string {
	titles := make([]string, len(lines))
	for i, line := range lines {
		titles[i] = line.Title
	}
	return titles
}

func agendaLine(t *testing.T, lines []store.AgendaLine, title string) store.AgendaLine {
	t.Helper()
	i := slices.IndexFunc(lines, func(line store.AgendaLine) bool { return line.Title == title })
	if i < 0 {
		t.Fatalf("no line %q in %v", title, agendaTitles(lines))
	}
	return lines[i]
}

func (tc *testClient) answerAgenda(caseID int64, title string, outcome store.AgendaOutcome, decision string) store.MeetingAgenda {
	tc.t.Helper()
	line := agendaLine(tc.t, tc.agenda(caseID).Lines, title)
	return tc.saveAgendaLine(caseID, store.AgendaLineInput{Key: line.Key, Title: line.Title, Outcome: outcome, Decision: decision})
}

func wantTitles(t *testing.T, what string, lines []store.AgendaLine, want ...string) {
	t.Helper()
	if got := agendaTitles(lines); !slices.Equal(got, want) {
		t.Fatalf("%s = %q, want %q", what, got, want)
	}
}

func agendaCase(t *testing.T) (*testClient, int64) {
	t.Helper()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2027-01-12", EndsOn: "2027-01-15"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-28", EndsOn: "2026-12-30"})
	return tc, caseID
}

func TestAgendaGathersWhatIsOpenByTheEarliestTrade(t *testing.T) {
	t.Parallel()
	tc, caseID := agendaCase(t)
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "灰", Trade: "泥作"})
	tc.askedSizes(caseID, "冰箱", "烘衣機")
	tc.addOutlets(caseID, outletSpec("客廳", "雙插", 1, 30, "電視"))
	tc.askCabinetsChange(tc.sentCabinets(caseID, cabinetSpec("客廳", "電視櫃", 240)), "太長了", store.CabinetsReply{}, http.StatusOK)
	tc.addNeeds(caseID, needInput("主臥", "更衣室", store.NeedMust), needInput("主臥", "化妝桌", store.NeedWant))
	tc.requestDrawingApproval(tc.drawing(caseID, "平面圖", map[string]string{"trades": "泥作"}).ID, http.StatusOK)
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.progressToken(caseID)+"/requests", map[string]any{"location": "客浴", "description": "想加暖風機", "name": "王太太"}, http.StatusCreated, nil)
	var answered store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{HeldOn: "2026-12-10", Title: "第一次", Body: "1. 廚房改 L 型\n\n待辦：\n1. 找霧面白的樣板\n- 量冰箱"}, http.StatusCreated, &answered)

	agenda := tc.agenda(caseID)
	wantTitles(t, "agenda", agenda.Lines, "需求清單", "開關插座表", "家電家具尺寸：冰箱、烘衣機", "圖面 平面圖 第 1 版", "主浴 壁磚", "客浴：想加暖風機", "櫃體表", "主臥 更衣室", "找霧面白的樣板", "量冰箱")
	if !agendaLine(t, agenda.Lines, "櫃體表").Gap.Asked || agendaLine(t, agenda.Lines, "開關插座表").Crew.Trade != "水電" {
		t.Fatalf("agenda = %+v", agenda.Lines)
	}
	for title, forClient := range map[string]bool{"主臥 更衣室": false, "圖面 平面圖 第 1 版": false, "找霧面白的樣板": false, "櫃體表": true, "客浴：想加暖風機": true} {
		if line := agendaLine(t, agenda.Lines, title); line.ForClient != forClient {
			t.Errorf("%s for client = %t", title, line.ForClient)
		}
	}
	if agenda.LastMeeting == nil || agenda.LastMeeting.ID != answered.ID {
		t.Fatalf("last meeting = %+v", agenda.LastMeeting)
	}
	var export store.CaseRecords
	_, body := tc.fetch(fmt.Sprintf("/api/cases/%d/export", caseID))
	if err := json.Unmarshal(body, &export); err != nil || export.MeetingAgenda == nil || len(export.MeetingAgenda) != 0 {
		t.Fatalf("reading the agenda stored %+v, %v", export.MeetingAgenda, err)
	}
}

func TestAgendaPicksOnlyWhatCannotWait(t *testing.T) {
	t.Parallel()
	tc, caseID := agendaCase(t)
	for item, decideBy := range map[string]string{"壁磚": "2027-01-01", "地磚": "2027-01-02"} {
		tile := tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: item, Spec: "灰", Trade: "泥作"})
		tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/decide-by", tile.ID), store.SelectionDecideByInput{DecideBy: onDay(decideBy)}, http.StatusNoContent, nil)
	}
	tc.addNeeds(caseID, needInput("主臥", "更衣室", store.NeedMust))
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.progressToken(caseID)+"/requests", map[string]any{"location": "客浴", "description": "想加暖風機", "name": "王太太"}, http.StatusCreated, nil)
	wantTitles(t, "before a meeting is planned", pickedLines(tc.agenda(caseID)), "客浴：想加暖風機")

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-25", StartsAt: "14:00", Title: "選材"}, http.StatusCreated, nil)
	wantTitles(t, "due within a week of the meeting", pickedLines(tc.agenda(caseID)), "主浴 壁磚", "客浴：想加暖風機")

	wantTitles(t, "a group added at once", pickedLines(tc.pickAgenda(caseID, true, "主浴 地磚", "主臥 更衣室")), "主浴 壁磚", "主浴 地磚", "客浴：想加暖風機", "主臥 更衣室")
	wantTitles(t, "a group taken out at once", pickedLines(tc.pickAgenda(caseID, false, "主浴 壁磚", "主浴 地磚", "客浴：想加暖風機")), "主臥 更衣室")

	path := fmt.Sprintf("/api/cases/%d/meeting-agenda/picks", caseID)
	for _, lines := range [][]store.AgendaPick{nil, {{Key: "", Title: "x"}}, {{Key: "outlets", Title: ""}}, {{Key: "outlets", Title: "x"}, {Key: "outlets", Title: "x"}}} {
		tc.do(http.MethodPut, path, store.AgendaPicksInput{Lines: lines, Picked: true}, http.StatusBadRequest, nil)
	}
	tc.anonymous().do(http.MethodPut, path, store.AgendaPicksInput{}, http.StatusUnauthorized, nil)
}

func TestAWrittenDecisionAlwaysReachesTheMinutes(t *testing.T) {
	t.Parallel()
	tc, caseID := agendaCase(t)
	tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 1, 30, "電視"))
	tc.addAgendaLine(caseID, "沙發")
	tc.addAgendaLine(caseID, "窗簾")
	tc.answerAgenda(caseID, "開關插座表", store.AgendaUntouched, "電視牆多一個雙插")
	tc.answerAgenda(caseID, "沙發", store.AgendaTalked, "換布沙發")
	tc.pickAgenda(caseID, false, "沙發")
	if line := agendaLine(t, tc.agenda(caseID).Lines, "沙發"); !line.Picked {
		t.Fatalf("a line with a written decision was left out: %+v", line)
	}
	if note := tc.meetingFromAgenda(caseID); note.Body != "1. 開關插座表：電視牆多一個雙插\n2. 沙發：換布沙發" {
		t.Fatalf("minutes = %q", note.Body)
	}
	next := tc.agenda(caseID)
	wantTitles(t, "after the meeting", next.Lines, "開關插座表", "窗簾")
	if outlets := next.Lines[0]; !outlets.Talked || outlets.LastNote != "電視牆多一個雙插" || outlets.Decision != "" {
		t.Fatalf("the written line = %+v", outlets)
	}
}

func TestAgendaPickSwitchesKeepWhatWasNoted(t *testing.T) {
	t.Parallel()
	tc, caseID := agendaCase(t)
	tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 1, 30, "電視"))
	tc.addAgendaLine(caseID, "沙發")
	tc.answerAgenda(caseID, "開關插座表", store.AgendaTalked, "多一個雙插")
	if kept := agendaLine(t, tc.pickAgenda(caseID, false, "開關插座表").Lines, "開關插座表"); !kept.Picked || kept.Outcome != store.AgendaTalked || kept.Decision != "多一個雙插" {
		t.Fatalf("taken out with a decision = %+v", kept)
	}
	tc.answerAgenda(caseID, "沙發", store.AgendaLater, "量尺寸")
	tc.meetingFromAgenda(caseID)

	for _, picked := range []bool{true, false} {
		lines := tc.pickAgenda(caseID, picked, "開關插座表", "沙發").Lines
		outlets, sofa := agendaLine(t, lines, "開關插座表"), agendaLine(t, lines, "沙發")
		if outlets.Picked != picked || !outlets.Talked || outlets.LastNote != "多一個雙插" || outlets.Outcome != store.AgendaUntouched {
			t.Fatalf("talked last time, picked %t = %+v", picked, outlets)
		}
		if sofa.Picked != picked || !sofa.Deferred || sofa.LastNote != "量尺寸" || sofa.Leaving == picked {
			t.Fatalf("put off last time, picked %t = %+v", picked, sofa)
		}
	}
	tc.addAgendaLine(caseID, "窗簾")
	tc.answerAgenda(caseID, "窗簾", store.AgendaTalked, "")
	if note := tc.meetingFromAgenda(caseID); note.Body != "1. 窗簾：這次有討論，還沒有決定，之後再跟您確認。" {
		t.Fatalf("minutes = %q", note.Body)
	}
	wantTitles(t, "her own line taken out is gone", tc.agenda(caseID).Lines, "開關插座表")
}

func TestAgendaKeepsHerOrderDropsAndOwnLines(t *testing.T) {
	t.Parallel()
	tc, caseID := agendaCase(t)
	tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 1, 30, "電視"))
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "灰", Trade: "泥作"})
	tc.addAgendaLine(caseID, " 沙發  要不要換 ")
	own := agendaLine(t, tc.agenda(caseID).Lines, "沙發 要不要換")
	outlets := agendaLine(t, tc.agenda(caseID).Lines, "開關插座表")

	wantTitles(t, "her line first", tc.saveAgendaLine(caseID, store.AgendaLineInput{Key: own.Key, Title: own.Title, Move: store.AgendaMoveFirst}).Lines, "沙發 要不要換", "開關插座表", "主浴 壁磚")
	wantTitles(t, "outlets last", tc.saveAgendaLine(caseID, store.AgendaLineInput{Key: outlets.Key, Title: outlets.Title, Move: store.AgendaMoveLast}).Lines, "沙發 要不要換", "主浴 壁磚", "開關插座表")
	wantTitles(t, "typing keeps the order", tc.answerAgenda(caseID, "沙發 要不要換", store.AgendaTalked, "換").Lines, "沙發 要不要換", "主浴 壁磚", "開關插座表")
	wantTitles(t, "left", pickedLines(tc.pickAgenda(caseID, false, "開關插座表", "主浴 壁磚")), "沙發 要不要換")
	tc.meetingFromAgenda(caseID)
	after := tc.agenda(caseID)
	wantTitles(t, "a dropped line comes back next time", after.Lines, "開關插座表", "主浴 壁磚")
	if len(pickedLines(after)) != 0 || after.Lines[0].Talked {
		t.Fatalf("after the meeting = %+v", after)
	}

	path := fmt.Sprintf("/api/cases/%d/meeting-agenda/lines", caseID)
	for _, invalid := range []store.AgendaLineInput{{Key: "", Title: "x"}, {Key: "outlets", Title: " "}, {Key: "outlets", Title: "x", Outcome: "agreed"}, {Key: "outlets", Title: "x", Move: "up"}, {Key: "outlets", Title: "x", Decision: strings.Repeat("字", 301)}} {
		tc.do(http.MethodPut, path, invalid, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPost, path, store.AgendaOwnLineInput{Title: ""}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/cases/999/meeting-agenda/lines", store.AgendaOwnLineInput{Title: "x"}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/meeting-agenda", caseID), nil, http.StatusUnauthorized, nil)
}

func TestAgendaBecomesADraftAndUnfinishedLinesComeBack(t *testing.T) {
	t.Parallel()
	tc, caseID := agendaCase(t)
	outlets := tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 1, 30, "電視"))
	cabinets := tc.sentCabinets(caseID, cabinetSpec("客廳", "電視櫃", 240))
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "灰", Trade: "泥作"})
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "地磚", Spec: "灰", Trade: "泥作"})
	for _, title := range []string{"沙發要不要換", "窗簾", "地毯"} {
		tc.addAgendaLine(caseID, title)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{HeldOn: "2026-12-10", Title: "第一次", Body: "待辦\n- 找樣板"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-21", StartsAt: "14:00", Title: "選材"}, http.StatusCreated, nil)
	minutes := fmt.Sprintf("/api/cases/%d/meeting-agenda/meetings", caseID)
	tc.do(http.MethodPost, minutes, nil, http.StatusBadRequest, nil)

	tc.answerAgenda(caseID, "開關插座表", store.AgendaTalked, "電視牆多一個雙插")
	tc.answerAgenda(caseID, "櫃體表", store.AgendaTalked, "")
	tc.answerAgenda(caseID, "主浴 壁磚", store.AgendaLater, "王太太帶樣品回去看")
	tc.answerAgenda(caseID, "沙發要不要換", store.AgendaTalked, "不換")
	tc.answerAgenda(caseID, "窗簾", store.AgendaLater, "")

	tc.confirmCabinets(cabinets, store.CabinetsReply{}, http.StatusOK)
	if line := agendaLine(t, tc.agenda(caseID).Lines, "櫃體表"); !line.Closed || line.Outcome != store.AgendaTalked {
		t.Fatalf("a talked line whose list was confirmed meanwhile = %+v", line)
	}

	note := tc.meetingFromAgenda(caseID)
	want := "1. 開關插座表：電視牆多一個雙插\n2. 沙發要不要換：不換\n3. 櫃體表：這次有討論，還沒有決定，之後再跟您確認。\n\n下次再談\n- 主浴 壁磚：王太太帶樣品回去看\n- 窗簾"
	if note.Body != want || note.Title != "選材" || note.HeldOn != "2026-12-21" || note.Status != store.MeetingDraft {
		t.Fatalf("note = %+v", note)
	}
	tc.do(http.MethodPost, minutes, nil, http.StatusBadRequest, nil)
	if view := tc.anonymous().shareView(outlets); !view.Outlets.Awaiting {
		t.Fatal("writing the minutes confirmed the outlet list for the client")
	}

	next := tc.agenda(caseID)
	wantTitles(t, "next time", next.Lines, "開關插座表", "主浴 壁磚", "主浴 地磚", "窗簾", "地毯", "找樣板")
	wantTitles(t, "picked for next time", pickedLines(next), "主浴 壁磚", "窗簾", "地毯")
	if tile := next.Lines[1]; !tile.Deferred || tile.LastNote != "王太太帶樣品回去看" || tile.Outcome != store.AgendaUntouched || !next.Lines[0].Talked || next.Lines[0].LastNote != "電視牆多一個雙插" {
		t.Fatalf("next = %+v", next)
	}

	edited := store.MeetingInput{HeldOn: note.HeldOn, Title: note.Title, Body: note.Body + "\n- 餐桌尺寸"}
	tc.do(http.MethodPut, fmt.Sprintf("/api/meetings/%d", note.ID), edited, http.StatusOK, nil)
	wantTitles(t, "with what she added to the minutes", tc.agenda(caseID).Lines, "開關插座表", "主浴 壁磚", "主浴 地磚", "窗簾", "地毯", "找樣板", "餐桌尺寸")

	*tc.clock = tc.clock.Add(24 * time.Hour)
	for _, title := range []string{"窗簾", "地毯", "找樣板", "餐桌尺寸"} {
		tc.answerAgenda(caseID, title, store.AgendaTalked, "好")
	}
	tc.meetingFromAgenda(caseID)
	wantTitles(t, "after the second meeting", tc.agenda(caseID).Lines, "開關插座表", "主浴 壁磚", "主浴 地磚")
}

func TestAgendaQueryCountDoesNotGrow(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	ran := func() int64 {
		before := counter.count.Load()
		tc.agenda(caseID)
		return counter.count.Load() - before
	}
	grow := func(round int) {
		tc.addAgendaLine(caseID, fmt.Sprintf("第%d件", round))
		tc.addNeeds(caseID, needInput("主臥", fmt.Sprintf("需求%d", round), store.NeedMust))
		tc.addSelection(caseID, store.SelectionInput{Location: fmt.Sprintf("房%d", round), Item: "壁磚", Spec: "灰", Trade: "泥作"})
	}
	grow(1)
	first := ran()
	grow(2)
	grow(3)
	if second := ran(); second != first || first > 18 {
		t.Fatalf("queries = %d, then %d", first, second)
	}
}
