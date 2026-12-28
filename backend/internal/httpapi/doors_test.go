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

func doorSpec(space, kind string, widthCm int) store.DoorSpec {
	height := 210
	return store.DoorSpec{Space: space, Kind: kind, Quantity: 1, WidthCm: &widthCm, HeightCm: &height, Opening: "單開", Swing: "往內開，鉸鏈在左", Finish: "橡木皮染色", Lock: "水平把手鎖", Stopper: "地面門擋"}
}

func doorItem(kind string, count int64) map[string]any {
	line := item("木作", kind, "樘", count*1000, 12000)
	line["doorKind"], line["doorCount"], line["listDetail"] = kind, count, fmt.Sprintf("主臥 %d 樘", count)
	return line
}

func (tc *testClient) doors(caseID int64) store.DoorList {
	tc.t.Helper()
	var list store.DoorList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/doors", caseID), nil, http.StatusOK, &list)
	return list
}

func (tc *testClient) addDoors(caseID int64, specs ...store.DoorSpec) store.DoorList {
	tc.t.Helper()
	var list store.DoorList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/doors", caseID), store.DoorsInput{Doors: specs}, http.StatusOK, &list)
	return list
}

func (tc *testClient) editDoor(id int64, spec store.DoorSpec) store.DoorList {
	tc.t.Helper()
	var list store.DoorList
	tc.do(http.MethodPut, fmt.Sprintf("/api/doors/%d", id), spec, http.StatusOK, &list)
	return list
}

func (tc *testClient) sentDoors(caseID int64, specs ...store.DoorSpec) string {
	tc.t.Helper()
	tc.addDoors(caseID, specs...)
	var list store.DoorList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/doors/share", caseID), nil, http.StatusOK, &list)
	tc.markShareSent(list.ShareToken)
	return list.ShareToken
}

func (tc *testClient) confirmDoors(token string, reply store.DoorsReply, wantStatus int) *store.ClientDoors {
	tc.t.Helper()
	if reply.Seen == "" {
		reply.Seen = tc.anonymous().shareView(token).Doors.Seen
	}
	var view shareView
	target := any(&view)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/doors-confirm", confirmDoorsRequest{Name: "王太太", DoorsReply: reply}, wantStatus, target)
	return view.Doors
}

func (tc *testClient) seedConfirmedDoors(caseID int64) {
	tc.t.Helper()
	token := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90), doorSpec("主浴", "浴室門", 80))
	tc.confirmDoors(token, store.DoorsReply{Added: []store.DoorAddition{{Space: "廚房", Place: "想加一扇拉門"}}}, http.StatusOK)
}

func TestDoorInputLimits(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	path := fmt.Sprintf("/api/cases/%d/doors", caseID)
	long := strings.Repeat("長", 101)
	for name, spoil := range map[string]func(spec *store.DoorSpec){
		"no kind":       func(spec *store.DoorSpec) { spec.Kind = " " },
		"long kind":     func(spec *store.DoorSpec) { spec.Kind = long[:63] },
		"no doors":      func(spec *store.DoorSpec) { spec.Quantity = 0 },
		"too many":      func(spec *store.DoorSpec) { spec.Quantity = 21 },
		"too narrow":    func(spec *store.DoorSpec) { *spec.WidthCm = 29 },
		"too tall":      func(spec *store.DoorSpec) { *spec.HeightCm = 601 },
		"long position": func(spec *store.DoorSpec) { spec.Place = long[:123] },
		"long opening":  func(spec *store.DoorSpec) { spec.Opening = long[:63] },
		"long swing":    func(spec *store.DoorSpec) { spec.Swing = long[:63] },
		"long finish":   func(spec *store.DoorSpec) { spec.Finish = long[:183] },
		"long lock":     func(spec *store.DoorSpec) { spec.Lock = long[:183] },
		"long stopper":  func(spec *store.DoorSpec) { spec.Stopper = long[:183] },
		"long note":     func(spec *store.DoorSpec) { spec.Note = long },
	} {
		t.Run(name, func(t *testing.T) {
			spec := doorSpec("主臥", "房間門", 90)
			spoil(&spec)
			tc.do(http.MethodPost, path, store.DoorsInput{Doors: []store.DoorSpec{spec}}, http.StatusBadRequest, nil)
		})
	}
	list := tc.addDoors(caseID, doorSpec("主臥", "房間門", 90), doorSpec("主臥", "房 間 門", 90), doorSpec("主臥", "房間門", 80), store.DoorSpec{Kind: "推拉門", Quantity: 1})
	if len(list.Doors) != 3 || list.Doors[2].Space != "全室" || list.Doors[2].WidthCm != nil {
		t.Fatalf("doors = %+v", list.Doors)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/doors/%d", list.Doors[1].ID), doorSpec("主臥", "房間門", 90), http.StatusBadRequest, nil)
}

func TestDoorListKnowsTheMeasuredDoorways(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	tc.measureRooms(caseID, store.MeasurementInput{Name: "主臥", LengthCm: 500, WidthCm: 400, Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningDoor, WidthCm: 92, HeightCm: 212, Count: 1}, {Kind: store.OpeningWindow, WidthCm: 180, HeightCm: 150, Count: 1}}},
		store.MeasurementInput{Name: "客廳", LengthCm: 300, WidthCm: 300})
	if got := tc.doors(caseID).Doorways; !slices.Equal(got, []store.Doorway{{Space: "主臥", WidthCm: 92, HeightCm: 212, Count: 1}}) {
		t.Fatalf("doorways = %+v", got)
	}
}

func TestClientConfirmsDoorsWithNotesAndWishes(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90), doorSpec("主浴", "浴室門", 80))
	before := tc.shareView(token).Doors
	tc.confirmDoors(token, store.DoorsReply{Added: []store.DoorAddition{{Space: "客廳"}}}, http.StatusBadRequest)
	confirmed := tc.confirmDoors(token, store.DoorsReply{Seen: before.Seen, Notes: []store.ListNoteInput{{ID: before.Lines[0].ID, Note: "想要靜音"}},
		Added: []store.DoorAddition{{Space: "廚房", Place: "想加拉門"}}}, http.StatusOK)
	if confirmed.Awaiting || confirmed.Confirmed.Version != 1 || len(confirmed.Confirmed.Lines) != 3 || !confirmed.Lines[2].AddedByClient || confirmed.Lines[2].Kind != "業主想加" {
		t.Fatalf("confirmed = %+v", confirmed)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 0 || summary.DoorsToReview != 2 || summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary after confirming = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityDoorsConfirmed || activity[0].Title != "室內門表第 1 版" {
		t.Fatalf("activity = %+v", activity)
	}
	if document := tc.anonymous().shareView(tc.progressToken(caseID)).Progress.Doors; document == nil || document.Title != "室內門表 第 1 版" || document.Token != token {
		t.Fatalf("progress doors document = %+v", document)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/doors-ask-change", askDoorsChangeRequest{Message: "主臥想改往外開",
		confirmDoorsRequest: confirmDoorsRequest{Name: "王太太", DoorsReply: store.DoorsReply{Seen: tc.shareView(token).Doors.Seen}}}, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.ListsAsked, []store.ShareKind{store.ShareDoors}) || summary.DoorsToReview != 0 {
		t.Fatalf("summary after the client asked for a change = %+v", summary)
	}
}

func TestEveryDoorDetailNeedsANewConfirmation(t *testing.T) {
	t.Parallel()
	size := 85
	for name, change := range map[string]func(spec *store.DoorSpec){
		"space":    func(spec *store.DoorSpec) { spec.Space = "次臥" },
		"kind":     func(spec *store.DoorSpec) { spec.Kind = "隱藏門" },
		"place":    func(spec *store.DoorSpec) { spec.Place = "更衣室入口" },
		"quantity": func(spec *store.DoorSpec) { spec.Quantity = 2 },
		"width":    func(spec *store.DoorSpec) { spec.WidthCm = &size },
		"height":   func(spec *store.DoorSpec) { spec.HeightCm = nil },
		"opening":  func(spec *store.DoorSpec) { spec.Opening = "推拉" },
		"swing":    func(spec *store.DoorSpec) { spec.Swing = "往外開，鉸鏈在左" },
		"finish":   func(spec *store.DoorSpec) { spec.Finish = "白色噴漆" },
		"lock":     func(spec *store.DoorSpec) { spec.Lock = "靜音磁吸鎖" },
		"stopper":  func(spec *store.DoorSpec) { spec.Stopper = "隱藏式門擋" },
		"note":     func(spec *store.DoorSpec) { spec.Note = "避開開關" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			original := doorSpec("主臥", "房間門", 90)
			token := tc.sentDoors(caseID, original)
			tc.confirmDoors(token, store.DoorsReply{}, http.StatusOK)
			spec := original
			change(&spec)
			id := tc.doors(caseID).Doors[0].ID
			if list := tc.editDoor(id, spec); !list.Awaiting || !list.Unsent || len(list.SentLines) != 1 {
				t.Fatalf("editing a confirmed door should ask again: %+v", list)
			}
			if list := tc.editDoor(id, original); list.Awaiting {
				t.Fatalf("undoing the edit should leave the confirmation standing: %+v", list)
			}
		})
	}
}

func TestCrewsBuildOnlyTheConfirmedDoors(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	links := map[string]string{}
	for _, trade := range []string{"木作", "室內門", "鋁門窗", "水電"} {
		links[trade] = tc.crewLink(caseID, trade)
	}
	crew := tc.anonymous()
	carpenter := func() *shareCrew { return crew.shareView(links["木作"]).Crew }
	if view := carpenter(); view.Doors != nil {
		t.Fatalf("no list yet, but the carpenter sees %+v", view.Doors)
	}
	token := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90))
	if waiting := carpenter(); waiting.Doors == nil || len(waiting.Doors.Lines) != 0 || !waiting.Doors.Revising || waiting.ContentUpdate != nil {
		t.Fatalf("before the client confirms = %+v, changes = %+v", waiting.Doors, waiting.ContentUpdate)
	}
	tc.confirmDoors(token, store.DoorsReply{Notes: []store.ListNoteInput{{ID: tc.doors(caseID).Doors[0].ID, Note: "業主私下的備註"}}}, http.StatusOK)
	for trade, link := range links {
		view := crew.shareView(link).Crew
		if trade == "水電" || trade == "鋁門窗" {
			if view.Doors != nil || view.ContentUpdate != nil {
				t.Fatalf("%s sees %+v, %+v", trade, view.Doors, view.ContentUpdate)
			}
			continue
		}
		if view.Doors == nil || view.Doors.ConfirmedAt == nil || view.Doors.Revising || !view.Doors.Lines[0].Checking || view.Doors.Lines[0].Quantity != 1 || view.Doors.Version != 1 {
			t.Fatalf("%s sees %+v", trade, view.Doors)
		}
	}
	if _, body := crew.shareGet("/api/share/" + links["木作"]); strings.Contains(body, "業主私下的備註") || strings.Contains(body, "clientNote") {
		t.Fatalf("the carpenter sees client data: %s", body)
	}
	update := carpenter().ContentUpdate
	if update == nil || len(update.Doors.Before) != 0 || len(update.Doors.After) != 1 || update.Cabinets != nil {
		t.Fatalf("a list confirmed after the first look = %+v", update)
	}
	crew.do(http.MethodPost, "/api/share/"+links["木作"]+"/changes-seen", crewChangesSeenRequest{Seen: update.Seen}, http.StatusOK, nil)
	tc.editDoor(tc.doors(caseID).Doors[0].ID, doorSpec("主臥", "房間門", 80))
	tc.markShareSent(token)
	if editing := carpenter(); !editing.Doors.Revising || *editing.Doors.Lines[0].WidthCm != 90 || editing.ContentUpdate != nil {
		t.Fatalf("during an edit the carpenter sees %+v, changes %+v", editing.Doors, editing.ContentUpdate)
	}
	tc.confirmDoors(token, store.DoorsReply{}, http.StatusOK)
	if changed := carpenter(); changed.Doors.Revising || changed.ContentUpdate == nil || changed.ContentUpdate.Doors.Before[0].Kind != "房間門" || *changed.ContentUpdate.Doors.After[0].WidthCm != 80 {
		t.Fatalf("after the new version was confirmed = %+v, changes %+v", changed.Doors, changed.ContentUpdate)
	}
	if unseen := tc.listedCases()[caseID].UnseenCrewChanges; len(unseen) > 0 && !slices.Contains(unseen[0].Sections, store.CrewSectionDoors) {
		t.Fatalf("unseen changes = %+v", unseen)
	}
}

func TestDoorsChangedAfterTheCarpenterFinished(t *testing.T) {
	t.Parallel()
	for name, listedFirst := range map[string]bool{"list came after the work": false, "list was confirmed before": true} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
			link, crew := tc.assignmentLink(assignment), tc.anonymous()
			if listedFirst {
				tc.confirmDoors(tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90)), store.DoorsReply{}, http.StatusOK)
			}
			crew.shareView(link)
			crew.do(http.MethodPost, "/api/share/"+link+"/done", map[string]any{"name": "阿木"}, http.StatusOK, nil)
			token := tc.sentDoors(caseID, doorSpec("書房", "推拉門", 120))
			change := cabinetCrewRow(tc, caseID, assignment).DoneChange
			if (change != nil) != listedFirst || (listedFirst && (len(change.Doors.After) != 2 || change.DoorsWaiting != store.ListNotConfirmed)) {
				t.Fatalf("the designer is told %+v", change)
			}
			tc.confirmDoors(token, store.DoorsReply{}, http.StatusOK)
			if update := crew.shareView(link).Crew.ContentUpdate; (update != nil) != listedFirst || (listedFirst && !update.AfterDone) {
				t.Fatalf("the carpenter is told %+v", update)
			}
		})
	}
}

func TestUnconfirmedDoorsHoldUpTheCarpenter(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	day := func(days int) string { return tc.clock.AddDate(0, 0, days).Format(time.DateOnly) }
	for _, trade := range []string{"水電", "木作"} {
		tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, StartsOn: day(5), EndsOn: day(8)})
	}
	gaps := func() []string {
		found := []string{}
		for _, crew := range tc.crewReadiness(caseID) {
			for _, gap := range crew.Gaps {
				if gap.Kind == store.GapDoors {
					found = append(found, fmt.Sprintf("%s sent=%v edited=%v", crew.Trade, gap.Sent, gap.Edited))
				}
			}
		}
		return found
	}
	token := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90))
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	if summary := tc.listedCases()[caseID]; !slices.Equal(gaps(), []string{"木作 sent=true edited=false"}) || summary.ClientRemindsDue != 1 || summary.DoorRemindsDue != 1 {
		t.Fatalf("sent gaps = %v, reminders %d", gaps(), summary.DoorRemindsDue)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/doors/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmDoors(token, store.DoorsReply{}, http.StatusOK)
	tc.addDoors(caseID, doorSpec("書房", "推拉門", 120))
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 0 || summary.UnsentEdits != 0 || summary.UnsentSharesBlocking != 1 || !slices.Equal(gaps(), []string{"木作 sent=false edited=true"}) {
		t.Fatalf("a changed list should be listed once, under readiness: unsent %d, blocking %d, gaps %v", summary.UnsentShares, summary.UnsentSharesBlocking, gaps())
	}
}

func TestDoorsComeFromPastCasesAndLeaveWithTheCase(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	carpenter := tc.crewLink(caseID, "木作")
	tc.seedConfirmedDoors(caseID)
	tc.anonymous().shareView(carpenter)
	next := tc.newCase("新宅")
	var sources []store.ListSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/doors/sources", next), nil, http.StatusOK, &sources)
	if len(sources) != 1 || sources[0] != (store.ListSource{CaseID: caseID, Name: "王宅", Count: 3}) {
		t.Fatalf("sources = %+v", sources)
	}
	if got := searchSummary(tc.search("王宅 浴室門")); got != "door:王宅:主浴 浴室門 ×1" {
		t.Fatalf("search = %s", got)
	}
	var export struct {
		Doors             []store.Door             `json:"doors"`
		DoorConfirmations []store.DoorConfirmation `json:"doorConfirmations"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Doors) != 3 || len(export.DoorConfirmations) != 1 {
		t.Fatalf("export = %+v", export)
	}
	var spaces store.CaseSpaces
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/spaces", caseID), nil, http.StatusOK, &spaces)
	if len(spaces.Spaces) != 3 || len(spaces.Spaces[0].Doors) != 1 || spaces.Spaces[2].Name != "廚房" {
		t.Fatalf("spaces = %+v", spaces.Spaces)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/doors", caseID), nil, http.StatusNotFound, nil)
}

func TestQuoteLinesRememberTheDoorsTheyWereCountedFrom(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	quote := tc.editQuote(tc.newQuote(caseID).ID, 0, map[string]any{"items": []map[string]any{doorItem("房間門", 3)}})
	if line := quote.Items[0]; line.DoorKind != "房間門" || line.DoorCount != 3 || line.ListDetail != "主臥 3 樘" {
		t.Fatalf("draft line = %+v", line)
	}
	for _, line := range []map[string]any{doorItem(strings.Repeat("門", 31), 1), doorItem("房間門", -1), doorItem("房間門", 3001)} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{line}}, http.StatusBadRequest, nil)
	}
	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	if shown := tc.anonymous().shareView(sent.ShareToken).Quote.Items[0]; shown.DoorKind != "" || shown.DoorCount != 0 || shown.ListDetail != "主臥 3 樘" {
		t.Fatalf("the client sees %+v", shown)
	}
}

func TestSiteWallAndHistoryShowTheDoorsTheClientConfirmed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	doors := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90))
	if waiting := tc.siteWall(caseID).Trades[1]; len(waiting.Doors) != 0 || !waiting.DoorsOpen {
		t.Fatalf("unconfirmed doors = %+v, open %v", waiting.Doors, waiting.DoorsOpen)
	}
	tc.confirmDoors(doors, store.DoorsReply{}, http.StatusOK)
	confirmed := tc.siteWall(caseID)
	if wood := confirmed.Trades[1]; len(wood.Doors) != 1 || wood.DoorsOpen {
		t.Errorf("confirmed doors = %+v, open %v", wood.Doors, wood.DoorsOpen)
	}
	if electric := confirmed.Trades[0]; len(electric.Doors) != 0 || electric.DoorsOpen {
		t.Errorf("electrician got %+v", electric)
	}
	var history store.CaseHistory
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/history", caseID), nil, http.StatusOK, &history)
	at := slices.IndexFunc(history.Events, func(event store.CaseEvent) bool {
		return event.Kind == store.EventConfirmed && event.Document.Kind == string(store.ShareDoors)
	})
	if at < 0 || len(history.Events[at].Lines) != 1 || !strings.Contains(history.Events[at].Lines[0].Text, "房間門 ×1，門洞 90 × 210 公分，單開，往內開，鉸鏈在左") {
		t.Fatalf("history = %+v", history.Events)
	}
}

func TestConfirmedDoorsAreInTheAgreedDesignAndTheAgenda(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90))
	var agenda store.MeetingAgenda
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/meeting-agenda", caseID), nil, http.StatusOK, &agenda)
	if !slices.ContainsFunc(agenda.Lines, func(line store.AgendaLine) bool { return line.Title == "室內門表" }) {
		t.Fatalf("agenda = %+v", agenda.Lines)
	}
	tc.confirmDoors(token, store.DoorsReply{}, http.StatusOK)
	var design store.FinalDesign
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/final-design", caseID), nil, http.StatusOK, &design)
	if !slices.ContainsFunc(design.Settled, func(group store.FinalGroup) bool { return group.Kind == store.FinalDoors }) || slices.Contains(design.Absent, store.FinalDoors) {
		t.Fatalf("settled = %+v, absent = %v", design.Settled, design.Absent)
	}
}
