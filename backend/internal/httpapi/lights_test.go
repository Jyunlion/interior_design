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

func lightSpec(space, kind string, quantity, watts int) store.LightSpec {
	kelvin := 3000
	return store.LightSpec{Space: space, Kind: kind, Quantity: quantity, Watts: &watts, Kelvin: &kelvin, Purpose: "天花"}
}

func lightStripSpec(space string, lengthCm int) store.LightSpec {
	strip := lightSpec(space, "燈條", 1, 10)
	strip.LengthCm, strip.Purpose = &lengthCm, "燈溝"
	return strip
}

func lightItem(kind string, count int64) map[string]any {
	line := item("燈具", kind, "盞", count*1000, 650)
	line["lightKind"], line["lightAmount"], line["listDetail"] = kind, count, fmt.Sprintf("客廳 %d 盞", count)
	return line
}

func (tc *testClient) lights(caseID int64) store.LightList {
	tc.t.Helper()
	var list store.LightList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/lights", caseID), nil, http.StatusOK, &list)
	return list
}

func (tc *testClient) addLights(caseID int64, specs ...store.LightSpec) store.LightList {
	tc.t.Helper()
	var list store.LightList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/lights", caseID), store.LightsInput{Lights: specs}, http.StatusOK, &list)
	return list
}

func (tc *testClient) editLight(id int64, spec store.LightSpec) store.LightList {
	tc.t.Helper()
	var list store.LightList
	tc.do(http.MethodPut, fmt.Sprintf("/api/lights/%d", id), spec, http.StatusOK, &list)
	return list
}

func (tc *testClient) sentLights(caseID int64, specs ...store.LightSpec) string {
	tc.t.Helper()
	tc.addLights(caseID, specs...)
	var list store.LightList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/lights/share", caseID), nil, http.StatusOK, &list)
	tc.markShareSent(list.ShareToken)
	return list.ShareToken
}

func (tc *testClient) confirmLights(token string, reply store.LightsReply, wantStatus int) *store.ClientLights {
	tc.t.Helper()
	if reply.Seen == "" {
		reply.Seen = tc.anonymous().shareView(token).Lights.Seen
	}
	var view shareView
	target := any(&view)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/lights-confirm", confirmLightsRequest{Name: "王太太", LightsReply: reply}, wantStatus, target)
	return view.Lights
}

func (tc *testClient) seedConfirmedLights(caseID int64) {
	tc.t.Helper()
	token := tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 6, 9), lightStripSpec("客廳", 320))
	tc.confirmLights(token, store.LightsReply{Added: []store.LightAddition{{Space: "陽台", Purpose: "晾衣服看得到"}}}, http.StatusOK)
}

func TestLightInputLimits(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	path := fmt.Sprintf("/api/cases/%d/lights", caseID)
	long := strings.Repeat("長", 101)
	for name, spoil := range map[string]func(spec *store.LightSpec){
		"no kind":       func(spec *store.LightSpec) { spec.Kind = " " },
		"long kind":     func(spec *store.LightSpec) { spec.Kind = long[:63] },
		"no lamps":      func(spec *store.LightSpec) { spec.Quantity = 0 },
		"too many":      func(spec *store.LightSpec) { spec.Quantity = 100 },
		"no length":     func(spec *store.LightSpec) { none := 0; spec.LengthCm = &none },
		"too long":      func(spec *store.LightSpec) { far := 5001; spec.LengthCm = &far },
		"too strong":    func(spec *store.LightSpec) { *spec.Watts = 501 },
		"too warm":      func(spec *store.LightSpec) { *spec.Kelvin = 1700 },
		"too cold":      func(spec *store.LightSpec) { *spec.Kelvin = 7001 },
		"long position": func(spec *store.LightSpec) { spec.Purpose = long[:123] },
		"long model":    func(spec *store.LightSpec) { spec.Model = long[:183] },
		"long hole":     func(spec *store.LightSpec) { spec.Hole = long[:63] },
		"long note":     func(spec *store.LightSpec) { spec.Note = long },
	} {
		t.Run(name, func(t *testing.T) {
			spec := lightSpec("客廳", "嵌燈", 6, 9)
			spoil(&spec)
			tc.do(http.MethodPost, path, store.LightsInput{Lights: []store.LightSpec{spec}}, http.StatusBadRequest, nil)
		})
	}
	undecided := store.LightSpec{Kind: "吊燈", Quantity: 1}
	strip := lightStripSpec("客廳", 320)
	strip.Quantity = 7
	list := tc.addLights(caseID, lightSpec("客廳", "嵌燈", 6, 9), lightSpec("客廳", "嵌 燈", 2, 9), lightSpec("客廳", "嵌燈", 2, 12), undecided, strip)
	if len(list.Lights) != 4 || list.Lights[2].Space != "全室" || list.Lights[2].Watts != nil || list.Lights[3].Quantity != 1 {
		t.Fatalf("lights = %+v", list.Lights)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/lights/%d", list.Lights[1].ID), lightSpec("客廳", "嵌燈", 4, 9), http.StatusBadRequest, nil)
}

func TestLightListKnowsTheAreaAndWiringOfEachSpace(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	tc.measureRooms(caseID, store.MeasurementInput{Name: "客廳", LengthCm: 500, WidthCm: 400}, store.MeasurementInput{Name: "書房", LengthCm: 300, WidthCm: 300})
	if list := tc.addLights(caseID, lightSpec("客 廳", "嵌燈", 6, 9), lightSpec("主臥", "嵌燈", 4, 7), lightSpec("", "緊急照明", 1, 3)); list.WiringListed {
		t.Fatalf("no outlet list yet: %+v", list)
	}
	list := tc.addOutlets(caseID, outletSpec("客廳", "燈具出線", 5, 0, "天花"), outletSpec("客廳", "燈具出線", 1, 0, "壁燈"), outletSpec("客廳", "雙切開關", 1, 120, "主燈"), outletSpec("陽台", "燈具出線", 1, 0, "天花"))
	if len(list.Outlets) != 4 {
		t.Fatalf("outlets = %+v", list.Outlets)
	}
	got := []string{}
	lights := tc.lights(caseID)
	for _, space := range lights.Spaces {
		got = append(got, fmt.Sprintf("%s %d %d %v", strings.Join(space.Names, "/"), space.AreaCm2, space.Outlets, space.Switch))
	}
	if want := []string{"客廳 200000 6 true", "書房 90000 0 false", "陽台 0 1 false", "主臥 0 0 false"}; !lights.WiringListed || !slices.Equal(got, want) {
		t.Fatalf("spaces = %q, want %q", got, want)
	}
}

func TestClientConfirmsLightsWithNotesAndWishes(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 6, 9), lightStripSpec("客廳", 320))
	before := tc.shareView(token).Lights
	tc.confirmLights(token, store.LightsReply{Added: []store.LightAddition{{Space: "客廳"}}}, http.StatusBadRequest)
	confirmed := tc.confirmLights(token, store.LightsReply{Seen: before.Seen, Notes: []store.ListNoteInput{{ID: before.Lines[0].ID, Note: "想要可以調亮度"}},
		Added: []store.LightAddition{{Space: "陽台", Purpose: "晾衣服"}}}, http.StatusOK)
	if confirmed.Awaiting || confirmed.Confirmed.Version != 1 || len(confirmed.Confirmed.Lines) != 3 || !confirmed.Lines[2].AddedByClient || confirmed.Lines[2].Kind != "業主想加" {
		t.Fatalf("confirmed = %+v", confirmed)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 0 || summary.LightsToReview != 2 || summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary after confirming = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityLightsConfirmed || activity[0].Title != "燈具表第 1 版" {
		t.Fatalf("activity = %+v", activity)
	}
	if document := tc.anonymous().shareView(tc.progressToken(caseID)).Progress.Lights; document == nil || document.Title != "燈具表 第 1 版" || document.Token != token {
		t.Fatalf("progress lights document = %+v", document)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/lights-ask-change", askLightsChangeRequest{Message: "客廳想再亮一點",
		confirmLightsRequest: confirmLightsRequest{Name: "王太太", LightsReply: store.LightsReply{Seen: tc.shareView(token).Lights.Seen}}}, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.ListsAsked, []store.ShareKind{store.ShareLights}) || summary.LightsToReview != 0 {
		t.Fatalf("summary after the client asked for a change = %+v", summary)
	}
}

func TestEveryLightDetailNeedsANewConfirmation(t *testing.T) {
	t.Parallel()
	other := 4000
	watts := 12
	for name, change := range map[string]func(spec *store.LightSpec){
		"space":    func(spec *store.LightSpec) { spec.Space = "餐廳" },
		"kind":     func(spec *store.LightSpec) { spec.Kind = "吊燈" },
		"quantity": func(spec *store.LightSpec) { spec.Quantity = 8 },
		"length":   func(spec *store.LightSpec) { spec.Quantity, spec.LengthCm = 1, &other },
		"watts":    func(spec *store.LightSpec) { spec.Watts = &watts },
		"kelvin":   func(spec *store.LightSpec) { spec.Kelvin = &other },
		"purpose":  func(spec *store.LightSpec) { spec.Purpose = "沙發上方" },
		"model":    func(spec *store.LightSpec) { spec.Model = "AR111" },
		"hole":     func(spec *store.LightSpec) { spec.Hole = "9.5 公分" },
		"note":     func(spec *store.LightSpec) { spec.Note = "避開樑" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			original := lightSpec("客廳", "嵌燈", 1, 9)
			token := tc.sentLights(caseID, original)
			tc.confirmLights(token, store.LightsReply{}, http.StatusOK)
			spec := original
			change(&spec)
			id := tc.lights(caseID).Lights[0].ID
			if list := tc.editLight(id, spec); !list.Awaiting || !list.Unsent || len(list.SentLines) != 1 {
				t.Fatalf("editing a confirmed light should ask again: %+v", list)
			}
			if list := tc.editLight(id, original); list.Awaiting {
				t.Fatalf("undoing the edit should leave the confirmation standing: %+v", list)
			}
		})
	}
}

func TestCrewsInstallOnlyTheConfirmedLights(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	links := map[string]string{}
	for _, trade := range []string{"水電", "燈具", "木作"} {
		links[trade] = tc.crewLink(caseID, trade)
	}
	crew := tc.anonymous()
	electrician := func() *shareCrew { return crew.shareView(links["水電"]).Crew }
	if view := electrician(); view.Lights != nil {
		t.Fatalf("no list yet, but the electrician sees %+v", view.Lights)
	}
	token := tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 6, 9))
	if waiting := electrician(); waiting.Lights == nil || len(waiting.Lights.Lines) != 0 || !waiting.Lights.Revising || waiting.ContentUpdate != nil {
		t.Fatalf("before the client confirms = %+v, changes = %+v", waiting.Lights, waiting.ContentUpdate)
	}
	tc.confirmLights(token, store.LightsReply{Notes: []store.ListNoteInput{{ID: tc.lights(caseID).Lights[0].ID, Note: "業主私下的備註"}}}, http.StatusOK)
	for trade, link := range links {
		view := crew.shareView(link).Crew
		if trade == "木作" {
			if view.Lights != nil || view.ContentUpdate != nil {
				t.Fatalf("the carpenter sees %+v, %+v", view.Lights, view.ContentUpdate)
			}
			continue
		}
		if view.Lights == nil || view.Lights.ConfirmedAt == nil || view.Lights.Revising || !view.Lights.Lines[0].Checking || view.Lights.Lines[0].Quantity != 6 || view.Lights.Version != 1 {
			t.Fatalf("%s sees %+v", trade, view.Lights)
		}
	}
	if _, body := crew.shareGet("/api/share/" + links["水電"]); strings.Contains(body, "業主私下的備註") || strings.Contains(body, "clientNote") {
		t.Fatalf("the electrician sees client data: %s", body)
	}
	update := electrician().ContentUpdate
	if update == nil || len(update.Lights.Before) != 0 || len(update.Lights.After) != 1 || update.Outlets != nil {
		t.Fatalf("a list confirmed after the first look = %+v", update)
	}
	crew.do(http.MethodPost, "/api/share/"+links["水電"]+"/changes-seen", crewChangesSeenRequest{Seen: update.Seen}, http.StatusOK, nil)
	tc.editLight(tc.lights(caseID).Lights[0].ID, lightSpec("客廳", "嵌燈", 8, 9))
	tc.markShareSent(token)
	if editing := electrician(); !editing.Lights.Revising || editing.Lights.Lines[0].Quantity != 6 || editing.ContentUpdate != nil {
		t.Fatalf("during an edit the electrician sees %+v, changes %+v", editing.Lights, editing.ContentUpdate)
	}
	tc.confirmLights(token, store.LightsReply{}, http.StatusOK)
	if changed := electrician(); changed.Lights.Revising || changed.ContentUpdate == nil || changed.ContentUpdate.Lights.Before[0].Quantity != 6 || changed.ContentUpdate.Lights.After[0].Quantity != 8 {
		t.Fatalf("after the new version was confirmed = %+v, changes %+v", changed.Lights, changed.ContentUpdate)
	}
	if unseen := tc.listedCases()[caseID].UnseenCrewChanges; len(unseen) > 0 && !slices.Contains(unseen[0].Sections, store.CrewSectionLights) {
		t.Fatalf("unseen changes = %+v", unseen)
	}
}

func TestLightsChangedAfterTheElectricianFinished(t *testing.T) {
	t.Parallel()
	for name, listedFirst := range map[string]bool{"list came after the work": false, "list was confirmed before": true} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿電", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
			link, crew := tc.assignmentLink(assignment), tc.anonymous()
			if listedFirst {
				tc.confirmLights(tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 6, 9)), store.LightsReply{}, http.StatusOK)
			}
			crew.shareView(link)
			crew.do(http.MethodPost, "/api/share/"+link+"/done", map[string]any{"name": "阿電"}, http.StatusOK, nil)
			token := tc.sentLights(caseID, lightSpec("書房", "嵌燈", 2, 12))
			change := cabinetCrewRow(tc, caseID, assignment).DoneChange
			if (change != nil) != listedFirst || (listedFirst && (len(change.Lights.After) != 2 || change.LightsWaiting != store.ListNotConfirmed)) {
				t.Fatalf("the designer is told %+v", change)
			}
			tc.confirmLights(token, store.LightsReply{}, http.StatusOK)
			if update := crew.shareView(link).Crew.ContentUpdate; (update != nil) != listedFirst || (listedFirst && !update.AfterDone) {
				t.Fatalf("the electrician is told %+v", update)
			}
		})
	}
}

func TestUnconfirmedLightsHoldUpTheElectrician(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	day := func(days int) string { return tc.clock.AddDate(0, 0, days).Format(time.DateOnly) }
	for _, trade := range []string{"木作", "水電"} {
		tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, StartsOn: day(5), EndsOn: day(8)})
	}
	gaps := func() []string {
		found := []string{}
		for _, crew := range tc.crewReadiness(caseID) {
			for _, gap := range crew.Gaps {
				if gap.Kind == store.GapLights {
					found = append(found, fmt.Sprintf("%s sent=%v edited=%v", crew.Trade, gap.Sent, gap.Edited))
				}
			}
		}
		return found
	}
	token := tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 6, 9))
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	if summary := tc.listedCases()[caseID]; !slices.Equal(gaps(), []string{"水電 sent=true edited=false"}) || summary.ClientRemindsDue != 1 || summary.LightRemindsDue != 1 {
		t.Fatalf("sent gaps = %v, reminders %d", gaps(), summary.LightRemindsDue)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/lights/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmLights(token, store.LightsReply{}, http.StatusOK)
	tc.addLights(caseID, lightSpec("書房", "嵌燈", 2, 12))
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 0 || summary.UnsentEdits != 0 || summary.UnsentSharesBlocking != 1 || !slices.Equal(gaps(), []string{"水電 sent=false edited=true"}) {
		t.Fatalf("a changed list should be listed once, under readiness: unsent %d, blocking %d, gaps %v", summary.UnsentShares, summary.UnsentSharesBlocking, gaps())
	}
}

func TestLightsComeFromPastCasesAndLeaveWithTheCase(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	electrician := tc.crewLink(caseID, "水電")
	tc.seedConfirmedLights(caseID)
	tc.anonymous().shareView(electrician)
	next := tc.newCase("新宅")
	var sources []store.ListSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/lights/sources", next), nil, http.StatusOK, &sources)
	if len(sources) != 1 || sources[0] != (store.ListSource{CaseID: caseID, Name: "王宅", Count: 3}) {
		t.Fatalf("sources = %+v", sources)
	}
	if got := searchSummary(tc.search("王宅 燈溝")); got != "light:王宅:客廳 燈條 320 cm" {
		t.Fatalf("search = %s", got)
	}
	var export struct {
		Lights             []store.Light             `json:"lights"`
		LightConfirmations []store.LightConfirmation `json:"lightConfirmations"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Lights) != 3 || len(export.LightConfirmations) != 1 {
		t.Fatalf("export = %+v", export)
	}
	var spaces store.CaseSpaces
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/spaces", caseID), nil, http.StatusOK, &spaces)
	if len(spaces.Spaces) != 2 || len(spaces.Spaces[0].Lights) != 2 || spaces.Spaces[1].Name != "陽台" {
		t.Fatalf("spaces = %+v", spaces.Spaces)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/lights", caseID), nil, http.StatusNotFound, nil)
}

func TestQuoteLinesRememberTheLightsTheyWereCountedFrom(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	quote := tc.editQuote(tc.newQuote(caseID).ID, 0, map[string]any{"items": []map[string]any{lightItem("嵌燈 9W", 6)}})
	if line := quote.Items[0]; line.LightKind != "嵌燈 9W" || line.LightAmount != 6 || line.ListDetail != "客廳 6 盞" {
		t.Fatalf("draft line = %+v", line)
	}
	for _, line := range []map[string]any{lightItem(strings.Repeat("燈", 31), 1), lightItem("嵌燈", -1)} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{line}}, http.StatusBadRequest, nil)
	}
	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	if shown := tc.anonymous().shareView(sent.ShareToken).Quote.Items[0]; shown.LightKind != "" || shown.LightAmount != 0 || shown.ListDetail != "客廳 6 盞" {
		t.Fatalf("the client sees %+v", shown)
	}
}
