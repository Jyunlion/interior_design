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

func airconSpec(space string, coolingW int) store.AirconSpec {
	return store.AirconSpec{Space: space, Kind: "壁掛式", Place: "窗戶上方", Quantity: 1, CoolingW: &coolingW, Outdoor: "後陽台", Drain: "自然排水", Power: "220V 專用迴路"}
}

func airconItem(kind string, count int64) map[string]any {
	line := item("空調", kind, "台", count*1000, 32000)
	line["airconKind"], line["airconCount"], line["listDetail"] = kind, count, fmt.Sprintf("主臥 %d 台", count)
	return line
}

func (tc *testClient) aircons(caseID int64) store.AirconList {
	tc.t.Helper()
	var list store.AirconList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/aircons", caseID), nil, http.StatusOK, &list)
	return list
}

func (tc *testClient) addAircons(caseID int64, specs ...store.AirconSpec) store.AirconList {
	tc.t.Helper()
	var list store.AirconList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/aircons", caseID), store.AirconsInput{Aircons: specs}, http.StatusOK, &list)
	return list
}

func (tc *testClient) editAircon(id int64, spec store.AirconSpec) store.AirconList {
	tc.t.Helper()
	var list store.AirconList
	tc.do(http.MethodPut, fmt.Sprintf("/api/aircons/%d", id), spec, http.StatusOK, &list)
	return list
}

func (tc *testClient) sentAircons(caseID int64, specs ...store.AirconSpec) string {
	tc.t.Helper()
	tc.addAircons(caseID, specs...)
	var list store.AirconList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/aircons/share", caseID), nil, http.StatusOK, &list)
	tc.markShareSent(list.ShareToken)
	return list.ShareToken
}

func (tc *testClient) confirmAircons(token string, reply store.AirconsReply, wantStatus int) *store.ClientAircons {
	tc.t.Helper()
	if reply.Seen == "" {
		reply.Seen = tc.anonymous().shareView(token).Aircons.Seen
	}
	var view shareView
	target := any(&view)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/aircons-confirm", confirmAirconsRequest{Name: "王太太", AirconsReply: reply}, wantStatus, target)
	return view.Aircons
}

func (tc *testClient) seedConfirmedAircons(caseID int64) {
	tc.t.Helper()
	token := tc.sentAircons(caseID, airconSpec("主臥", 3600), airconSpec("次臥", 2800))
	tc.confirmAircons(token, store.AirconsReply{Added: []store.AirconAddition{{Space: "書房", Place: "想加一台"}}}, http.StatusOK)
}

func TestAirconInputLimits(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	path := fmt.Sprintf("/api/cases/%d/aircons", caseID)
	long := strings.Repeat("長", 101)
	for name, spoil := range map[string]func(spec *store.AirconSpec){
		"no kind":          func(spec *store.AirconSpec) { spec.Kind = " " },
		"long kind":        func(spec *store.AirconSpec) { spec.Kind = long[:63] },
		"no units":         func(spec *store.AirconSpec) { spec.Quantity = 0 },
		"too many":         func(spec *store.AirconSpec) { spec.Quantity = 21 },
		"too weak":         func(spec *store.AirconSpec) { *spec.CoolingW = 999 },
		"too strong":       func(spec *store.AirconSpec) { *spec.CoolingW = 30001 },
		"long position":    func(spec *store.AirconSpec) { spec.Place = long[:123] },
		"long outdoor":     func(spec *store.AirconSpec) { spec.Outdoor = long[:183] },
		"long drain":       func(spec *store.AirconSpec) { spec.Drain = long[:63] },
		"long power":       func(spec *store.AirconSpec) { spec.Power = long[:63] },
		"long other rooms": func(spec *store.AirconSpec) { spec.AlsoCools = long[:183] },
		"long note":        func(spec *store.AirconSpec) { spec.Note = long },
	} {
		t.Run(name, func(t *testing.T) {
			spec := airconSpec("主臥", 3600)
			spoil(&spec)
			tc.do(http.MethodPost, path, store.AirconsInput{Aircons: []store.AirconSpec{spec}}, http.StatusBadRequest, nil)
		})
	}
	other := airconSpec("主臥", 2800)
	other.Place = "更衣室門上"
	list := tc.addAircons(caseID, airconSpec("主臥", 3600), airconSpec("主臥", 4100), other, store.AirconSpec{Kind: "吊隱式", Quantity: 1})
	if len(list.Aircons) != 3 || list.Aircons[2].Space != "全室" || list.Aircons[2].CoolingW != nil {
		t.Fatalf("one unit per place, whatever its capacity: %+v", list.Aircons)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/aircons/%d", list.Aircons[1].ID), airconSpec("主臥", 3600), http.StatusBadRequest, nil)
}

func TestAirconListKnowsTheRoomsAndTheirCircuits(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	tc.measureRooms(caseID, store.MeasurementInput{Name: "主臥", LengthCm: 500, WidthCm: 400, HeightCm: 280}, store.MeasurementInput{Name: "客廳", LengthCm: 300, WidthCm: 300})
	if list := tc.aircons(caseID); !slices.Equal(list.Areas, []store.AirconArea{{Space: "主臥", AreaCm2: 200000, HeightCm: 280}, {Space: "客廳", AreaCm2: 90000}}) || list.WiringListed {
		t.Fatalf("areas = %+v, wiring %v", list.Areas, list.WiringListed)
	}
	tc.addOutlets(caseID, outletSpec("主臥", "專用迴路", 1, 220, "冷氣"), outletSpec("廚房", "專用迴路", 2, 110, "電鍋、烤箱"), outletSpec("客廳", "雙插", 2, 220, "冷氣旁"))
	if list := tc.aircons(caseID); !slices.Equal(list.Circuits, []store.AirconCircuit{{Space: "主臥", Quantity: 1}}) || !list.WiringListed {
		t.Fatalf("circuits = %+v, wiring %v", list.Circuits, list.WiringListed)
	}
	shared := airconSpec("次臥", 2800)
	shared.Power = "跟別台共用室外機"
	twoUnits := airconSpec("客廳", 5000)
	twoUnits.Quantity = 2
	tc.addAircons(caseID, airconSpec("主臥", 3600), shared, twoUnits)
	var outlets store.OutletList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/outlets", caseID), nil, http.StatusOK, &outlets)
	if !slices.Equal(outlets.AirconCircuits, []store.AirconCircuit{{Space: "主臥", Quantity: 1}, {Space: "客廳", Quantity: 2}}) {
		t.Fatalf("the outlet list should know which circuits the air conditioners need: %+v", outlets.AirconCircuits)
	}
}

func TestClientConfirmsAirconsWithNotesAndWishes(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentAircons(caseID, airconSpec("主臥", 3600), airconSpec("次臥", 2800))
	before := tc.shareView(token).Aircons
	tc.confirmAircons(token, store.AirconsReply{Added: []store.AirconAddition{{Space: "客廳"}}}, http.StatusBadRequest)
	confirmed := tc.confirmAircons(token, store.AirconsReply{Seen: before.Seen, Notes: []store.ListNoteInput{{ID: before.Lines[0].ID, Note: "不要對著床吹"}},
		Added: []store.AirconAddition{{Space: "書房", Place: "想加一台"}}}, http.StatusOK)
	if confirmed.Awaiting || confirmed.Confirmed.Version != 1 || len(confirmed.Confirmed.Lines) != 3 || !confirmed.Lines[2].AddedByClient || confirmed.Lines[2].Kind != "業主想加" {
		t.Fatalf("confirmed = %+v", confirmed)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 0 || summary.AirconsToReview != 2 || summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary after confirming = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityAirconsConfirmed || activity[0].Title != "冷氣配置表第 1 版" {
		t.Fatalf("activity = %+v", activity)
	}
	if document := tc.anonymous().shareView(tc.progressToken(caseID)).Progress.Aircons; document == nil || document.Title != "冷氣配置表 第 1 版" || document.Token != token {
		t.Fatalf("progress aircons document = %+v", document)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/aircons-ask-change", askAirconsChangeRequest{Message: "主臥想換到另一面牆",
		confirmAirconsRequest: confirmAirconsRequest{Name: "王太太", AirconsReply: store.AirconsReply{Seen: tc.shareView(token).Aircons.Seen}}}, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.ListsAsked, []store.ShareKind{store.ShareAircons}) || summary.AirconsToReview != 0 {
		t.Fatalf("summary after the client asked for a change = %+v", summary)
	}
}

func TestEveryAirconDetailNeedsANewConfirmation(t *testing.T) {
	t.Parallel()
	stronger := 4100
	for name, change := range map[string]func(spec *store.AirconSpec){
		"space":       func(spec *store.AirconSpec) { spec.Space = "次臥" },
		"kind":        func(spec *store.AirconSpec) { spec.Kind = "吊隱式" },
		"place":       func(spec *store.AirconSpec) { spec.Place = "床尾牆上" },
		"quantity":    func(spec *store.AirconSpec) { spec.Quantity = 2 },
		"capacity":    func(spec *store.AirconSpec) { spec.CoolingW = &stronger },
		"no capacity": func(spec *store.AirconSpec) { spec.CoolingW = nil },
		"outdoor":     func(spec *store.AirconSpec) { spec.Outdoor = "頂樓" },
		"drain":       func(spec *store.AirconSpec) { spec.Drain = "排水器抽水" },
		"power":       func(spec *store.AirconSpec) { spec.Power = "110V 專用迴路" },
		"other rooms": func(spec *store.AirconSpec) { spec.AlsoCools = "更衣室" },
		"west sun":    func(spec *store.AirconSpec) { spec.WestSun = true },
		"top floor":   func(spec *store.AirconSpec) { spec.TopFloor = true },
		"note":        func(spec *store.AirconSpec) { spec.Note = "管線走天花" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			original := airconSpec("主臥", 3600)
			token := tc.sentAircons(caseID, original)
			tc.confirmAircons(token, store.AirconsReply{}, http.StatusOK)
			spec := original
			change(&spec)
			id := tc.aircons(caseID).Aircons[0].ID
			if list := tc.editAircon(id, spec); !list.Awaiting || !list.Unsent || len(list.SentLines) != 1 {
				t.Fatalf("editing a confirmed air conditioner should ask again: %+v", list)
			}
			if list := tc.editAircon(id, original); list.Awaiting {
				t.Fatalf("undoing the edit should leave the confirmation standing: %+v", list)
			}
		})
	}
}

func TestCrewsInstallOnlyTheConfirmedAircons(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	links := map[string]string{}
	for _, trade := range []string{"空調", "冷氣安裝", "木作", "水電"} {
		links[trade] = tc.crewLink(caseID, trade)
	}
	crew := tc.anonymous()
	installer := func() *shareCrew { return crew.shareView(links["空調"]).Crew }
	if view := installer(); view.Aircons != nil {
		t.Fatalf("no list yet, but the installer sees %+v", view.Aircons)
	}
	token := tc.sentAircons(caseID, airconSpec("主臥", 3600))
	if waiting := installer(); waiting.Aircons == nil || len(waiting.Aircons.Lines) != 0 || !waiting.Aircons.Revising || waiting.ContentUpdate != nil {
		t.Fatalf("before the client confirms = %+v, changes = %+v", waiting.Aircons, waiting.ContentUpdate)
	}
	tc.confirmAircons(token, store.AirconsReply{Notes: []store.ListNoteInput{{ID: tc.aircons(caseID).Aircons[0].ID, Note: "業主私下的備註"}}}, http.StatusOK)
	for trade, link := range links {
		view := crew.shareView(link).Crew
		if trade == "木作" {
			if view.Aircons != nil || view.ContentUpdate != nil {
				t.Fatalf("%s sees %+v, %+v", trade, view.Aircons, view.ContentUpdate)
			}
			continue
		}
		if view.Aircons == nil || view.Aircons.ConfirmedAt == nil || view.Aircons.Revising || !view.Aircons.Lines[0].Checking || view.Aircons.Lines[0].Quantity != 1 || view.Aircons.Version != 1 {
			t.Fatalf("%s sees %+v", trade, view.Aircons)
		}
	}
	if _, body := crew.shareGet("/api/share/" + links["空調"]); strings.Contains(body, "業主私下的備註") || strings.Contains(body, "clientNote") {
		t.Fatalf("the installer sees client data: %s", body)
	}
	update := installer().ContentUpdate
	if update == nil || len(update.Aircons.Before) != 0 || len(update.Aircons.After) != 1 || update.Cabinets != nil {
		t.Fatalf("a list confirmed after the first look = %+v", update)
	}
	crew.do(http.MethodPost, "/api/share/"+links["空調"]+"/changes-seen", crewChangesSeenRequest{Seen: update.Seen}, http.StatusOK, nil)
	tc.editAircon(tc.aircons(caseID).Aircons[0].ID, airconSpec("主臥", 4100))
	tc.markShareSent(token)
	if editing := installer(); !editing.Aircons.Revising || *editing.Aircons.Lines[0].CoolingW != 3600 || editing.ContentUpdate != nil {
		t.Fatalf("during an edit the installer sees %+v, changes %+v", editing.Aircons, editing.ContentUpdate)
	}
	tc.confirmAircons(token, store.AirconsReply{}, http.StatusOK)
	if changed := installer(); changed.Aircons.Revising || changed.ContentUpdate == nil || changed.ContentUpdate.Aircons.Before[0].Kind != "壁掛式" || *changed.ContentUpdate.Aircons.After[0].CoolingW != 4100 {
		t.Fatalf("after the new version was confirmed = %+v, changes %+v", changed.Aircons, changed.ContentUpdate)
	}
	if unseen := tc.listedCases()[caseID].UnseenCrewChanges; len(unseen) > 0 && !slices.Contains(unseen[0].Sections, store.CrewSectionAircons) {
		t.Fatalf("unseen changes = %+v", unseen)
	}
}

func TestAirconsChangedAfterTheInstallerFinished(t *testing.T) {
	t.Parallel()
	for name, listedFirst := range map[string]bool{"list came after the work": false, "list was confirmed before": true} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "空調", CrewName: "阿冷", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
			link, crew := tc.assignmentLink(assignment), tc.anonymous()
			if listedFirst {
				tc.confirmAircons(tc.sentAircons(caseID, airconSpec("主臥", 3600)), store.AirconsReply{}, http.StatusOK)
			}
			crew.shareView(link)
			crew.do(http.MethodPost, "/api/share/"+link+"/done", map[string]any{"name": "阿冷"}, http.StatusOK, nil)
			token := tc.sentAircons(caseID, airconSpec("書房", 2800))
			change := cabinetCrewRow(tc, caseID, assignment).DoneChange
			if (change != nil) != listedFirst || (listedFirst && (len(change.Aircons.After) != 2 || change.AirconsWaiting != store.ListNotConfirmed)) {
				t.Fatalf("the designer is told %+v", change)
			}
			tc.confirmAircons(token, store.AirconsReply{}, http.StatusOK)
			if update := crew.shareView(link).Crew.ContentUpdate; (update != nil) != listedFirst || (listedFirst && !update.AfterDone) {
				t.Fatalf("the installer is told %+v", update)
			}
		})
	}
}

func TestUnconfirmedAirconsHoldUpBothCrews(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	day := func(days int) string { return tc.clock.AddDate(0, 0, days).Format(time.DateOnly) }
	for _, trade := range []string{"水電", "木作", "空調"} {
		tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, StartsOn: day(5), EndsOn: day(8)})
	}
	gaps := func() []string {
		found := []string{}
		for _, crew := range tc.crewReadiness(caseID) {
			for _, gap := range crew.Gaps {
				if gap.Kind == store.GapAircons {
					found = append(found, fmt.Sprintf("%s sent=%v edited=%v", crew.Trade, gap.Sent, gap.Edited))
				}
			}
		}
		return found
	}
	token := tc.sentAircons(caseID, airconSpec("主臥", 3600))
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	if summary := tc.listedCases()[caseID]; !slices.Equal(gaps(), []string{"水電 sent=true edited=false", "空調 sent=true edited=false"}) || summary.ClientRemindsDue != 1 || summary.AirconRemindsDue != 1 {
		t.Fatalf("sent gaps = %v, reminders %d", gaps(), summary.AirconRemindsDue)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/aircons/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmAircons(token, store.AirconsReply{}, http.StatusOK)
	tc.addAircons(caseID, airconSpec("書房", 2800))
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 0 || summary.UnsentEdits != 0 || summary.UnsentSharesBlocking != 1 || !slices.Equal(gaps(), []string{"水電 sent=false edited=true", "空調 sent=false edited=true"}) {
		t.Fatalf("a changed list should be listed once, under readiness: unsent %d, blocking %d, gaps %v", summary.UnsentShares, summary.UnsentSharesBlocking, gaps())
	}
}

func TestAirconsComeFromPastCasesAndLeaveWithTheCase(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	installer := tc.crewLink(caseID, "空調")
	tc.seedConfirmedAircons(caseID)
	tc.anonymous().shareView(installer)
	next := tc.newCase("新宅")
	var sources []store.ListSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/aircons/sources", next), nil, http.StatusOK, &sources)
	if len(sources) != 1 || sources[0] != (store.ListSource{CaseID: caseID, Name: "王宅", Count: 3}) {
		t.Fatalf("sources = %+v", sources)
	}
	if got := searchSummary(tc.search("王宅 次臥 2.8")); got != "aircon:王宅:次臥 壁掛式 ×1" {
		t.Fatalf("search = %s", got)
	}
	var export struct {
		Aircons             []store.Aircon             `json:"aircons"`
		AirconConfirmations []store.AirconConfirmation `json:"airconConfirmations"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Aircons) != 3 || len(export.AirconConfirmations) != 1 {
		t.Fatalf("export = %+v", export)
	}
	var spaces store.CaseSpaces
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/spaces", caseID), nil, http.StatusOK, &spaces)
	if len(spaces.Spaces) != 3 || len(spaces.Spaces[0].Aircons) != 1 || spaces.Spaces[2].Name != "書房" {
		t.Fatalf("spaces = %+v", spaces.Spaces)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/aircons", caseID), nil, http.StatusNotFound, nil)
}

func TestQuoteLinesRememberTheAirconsTheyWereCountedFrom(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	quote := tc.editQuote(tc.newQuote(caseID).ID, 0, map[string]any{"items": []map[string]any{airconItem("壁掛式 3.6 kW", 3)}})
	if line := quote.Items[0]; line.AirconKind != "壁掛式 3.6 kW" || line.AirconCount != 3 || line.ListDetail != "主臥 3 台" {
		t.Fatalf("draft line = %+v", line)
	}
	for _, line := range []map[string]any{airconItem(strings.Repeat("冷", 31), 1), airconItem("壁掛式", -1), airconItem("壁掛式", 3001)} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{line}}, http.StatusBadRequest, nil)
	}
	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	if shown := tc.anonymous().shareView(sent.ShareToken).Quote.Items[0]; shown.AirconKind != "" || shown.AirconCount != 0 || shown.ListDetail != "主臥 3 台" {
		t.Fatalf("the client sees %+v", shown)
	}
}

func TestSiteWallAndHistoryShowTheAirconsTheClientConfirmed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	aircons := tc.sentAircons(caseID, airconSpec("主臥", 3600))
	if waiting := tc.siteWall(caseID).Trades[0]; len(waiting.Aircons) != 0 || !waiting.AirconsOpen {
		t.Fatalf("unconfirmed air conditioners = %+v, open %v", waiting.Aircons, waiting.AirconsOpen)
	}
	tc.confirmAircons(aircons, store.AirconsReply{}, http.StatusOK)
	confirmed := tc.siteWall(caseID)
	if electric := confirmed.Trades[0]; len(electric.Aircons) != 1 || electric.AirconsOpen {
		t.Errorf("confirmed air conditioners = %+v, open %v", electric.Aircons, electric.AirconsOpen)
	}
	if wood := confirmed.Trades[1]; len(wood.Aircons) != 0 || wood.AirconsOpen {
		t.Errorf("carpenter got %+v", wood)
	}
	var history store.CaseHistory
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/history", caseID), nil, http.StatusOK, &history)
	at := slices.IndexFunc(history.Events, func(event store.CaseEvent) bool {
		return event.Kind == store.EventConfirmed && event.Document.Kind == string(store.ShareAircons)
	})
	if at < 0 || len(history.Events[at].Lines) != 1 || !strings.Contains(history.Events[at].Lines[0].Text, "×1，3.6 kW，室外機 後陽台，自然排水，220V 專用迴路") {
		t.Fatalf("history = %+v", history.Events)
	}
}

func TestConfirmedAirconsAreInTheAgreedDesignAndTheAgenda(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentAircons(caseID, airconSpec("主臥", 3600))
	var agenda store.MeetingAgenda
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/meeting-agenda", caseID), nil, http.StatusOK, &agenda)
	if !slices.ContainsFunc(agenda.Lines, func(line store.AgendaLine) bool { return line.Title == "冷氣配置表" }) {
		t.Fatalf("agenda = %+v", agenda.Lines)
	}
	tc.confirmAircons(token, store.AirconsReply{}, http.StatusOK)
	var design store.FinalDesign
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/final-design", caseID), nil, http.StatusOK, &design)
	if !slices.ContainsFunc(design.Settled, func(group store.FinalGroup) bool { return group.Kind == store.FinalAircons }) || slices.Contains(design.Absent, store.FinalAircons) {
		t.Fatalf("settled = %+v, absent = %v", design.Settled, design.Absent)
	}
}
