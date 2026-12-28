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

func cabinetSpec(space, name string, widthCm int) store.CabinetSpec {
	depth := 40
	return store.CabinetSpec{Space: space, Name: name, Kind: store.CabinetSystem, Form: store.CabinetTall, WidthCm: &widthCm, DepthCm: &depth, ToCeiling: true,
		Door: "霧面白門板", Board: "E1 V313 塑合板", Hardware: "緩衝鉸鏈", Interior: "活動層板"}
}

func cabinetItem(kind string, feet, widthCm int64) map[string]any {
	line := item("系統櫃", kind, "尺", feet*1000, 5000)
	line["cabinetKind"], line["cabinetWidthCm"], line["listDetail"] = kind, widthCm, fmt.Sprintf("主臥衣櫃 寬 %d cm", widthCm)
	return line
}

func (tc *testClient) cabinets(caseID int64) store.CabinetList {
	tc.t.Helper()
	var list store.CabinetList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/cabinets", caseID), nil, http.StatusOK, &list)
	return list
}

func (tc *testClient) addCabinets(caseID int64, specs ...store.CabinetSpec) store.CabinetList {
	tc.t.Helper()
	var list store.CabinetList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/cabinets", caseID), store.CabinetsInput{Cabinets: specs}, http.StatusOK, &list)
	return list
}

func (tc *testClient) editCabinet(id int64, spec store.CabinetSpec) store.CabinetList {
	tc.t.Helper()
	var list store.CabinetList
	tc.do(http.MethodPut, fmt.Sprintf("/api/cabinets/%d", id), spec, http.StatusOK, &list)
	return list
}

func (tc *testClient) sentCabinets(caseID int64, specs ...store.CabinetSpec) string {
	tc.t.Helper()
	tc.addCabinets(caseID, specs...)
	var list store.CabinetList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/cabinets/share", caseID), nil, http.StatusOK, &list)
	tc.markShareSent(list.ShareToken)
	return list.ShareToken
}

func (tc *testClient) confirmCabinets(token string, reply store.CabinetsReply, wantStatus int) *store.ClientCabinets {
	tc.t.Helper()
	if reply.Seen == "" {
		reply.Seen = tc.anonymous().shareView(token).Cabinets.Seen
	}
	var view shareView
	target := any(&view)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/cabinets-confirm", confirmCabinetsRequest{Name: "王太太", CabinetsReply: reply}, wantStatus, target)
	return view.Cabinets
}

func (tc *testClient) seedConfirmedCabinets(caseID int64) {
	tc.t.Helper()
	shoes := cabinetSpec("玄關", "鞋櫃", 120)
	shoes.Holds = store.HoldsShoes
	token := tc.sentCabinets(caseID, shoes, store.CabinetSpec{Space: "客廳", Name: "電視櫃", Kind: store.CabinetCarpentry, Form: store.CabinetLow})
	tc.confirmCabinets(token, store.CabinetsReply{Added: []store.CabinetAddition{{Space: "陽台", Name: "放吸塵器的櫃子"}}}, http.StatusOK)
}

func TestAddingCabinetsSkipsOnesAlreadyListed(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	height := 85
	low := cabinetSpec("廚房", "下櫃", 240)
	low.Kind, low.Form, low.HeightCm, low.ToCeiling = store.CabinetKitchen, store.CabinetLow, &height, false
	list := tc.addCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120), cabinetSpec("玄關", "鞋 櫃", 90), low, cabinetSpec("", "書櫃", 150))
	if len(list.Cabinets) != 3 || !list.Awaiting || list.Cabinets[2].Space != "全室" || *list.Cabinets[1].HeightCm != 85 {
		t.Fatalf("cabinets = %+v", list.Cabinets)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cabinets/%d", list.Cabinets[1].ID), cabinetSpec("玄關", "鞋櫃", 100), http.StatusBadRequest, nil)
	low.ToCeiling = true
	if edited := tc.editCabinet(list.Cabinets[1].ID, low); edited.Cabinets[1].HeightCm != nil || !edited.Cabinets[1].ToCeiling {
		t.Fatalf("a cabinet to the ceiling keeps no height: %+v", edited.Cabinets[1])
	}
}

func TestCabinetInputLimits(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	path := fmt.Sprintf("/api/cases/%d/cabinets", caseID)
	long := strings.Repeat("長", 101)
	for name, spoil := range map[string]func(spec *store.CabinetSpec){
		"no name":        func(spec *store.CabinetSpec) { spec.Name = " " },
		"long name":      func(spec *store.CabinetSpec) { spec.Name = long[:93] },
		"unknown kind":   func(spec *store.CabinetSpec) { spec.Kind = "鐵件" },
		"client's kind":  func(spec *store.CabinetSpec) { spec.Kind = store.CabinetRequested },
		"unknown use":    func(spec *store.CabinetSpec) { spec.Holds = "wine" },
		"unknown form":   func(spec *store.CabinetSpec) { spec.Form = "" },
		"no width":       func(spec *store.CabinetSpec) { *spec.WidthCm = 0 },
		"too wide":       func(spec *store.CabinetSpec) { *spec.WidthCm = 2001 },
		"too deep":       func(spec *store.CabinetSpec) { *spec.DepthCm = 301 },
		"long door":      func(spec *store.CabinetSpec) { spec.Door = long[:183] },
		"long interior":  func(spec *store.CabinetSpec) { spec.Interior = long[:183] },
		"long note":      func(spec *store.CabinetSpec) { spec.Note = long },
		"long space":     func(spec *store.CabinetSpec) { spec.Space = long[:63] },
		"above ceilings": func(spec *store.CabinetSpec) { tall := 401; spec.HeightCm, spec.ToCeiling = &tall, false },
	} {
		t.Run(name, func(t *testing.T) {
			spec := cabinetSpec("玄關", "鞋櫃", 120)
			spoil(&spec)
			tc.do(http.MethodPost, path, store.CabinetsInput{Cabinets: []store.CabinetSpec{spec}}, http.StatusBadRequest, nil)
		})
	}
	tc.do(http.MethodPost, path, store.CabinetsInput{}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path+"/share", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path+"/reminded", nil, http.StatusConflict, nil)
	tc.do(http.MethodGet, "/api/cases/999999/cabinets", nil, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, "/api/cabinets/999999", nil, http.StatusNotFound, nil)
}

func TestClientConfirmsCabinetsWithNotesAndWishes(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120), cabinetSpec("主臥", "衣櫃", 240))
	before := tc.shareView(token).Cabinets
	if !before.Awaiting || before.Confirmed != nil || len(before.Lines) != 2 {
		t.Fatalf("before confirming = %+v", before)
	}
	tc.confirmCabinets(token, store.CabinetsReply{Added: []store.CabinetAddition{{Space: "客廳"}}}, http.StatusBadRequest)
	confirmed := tc.confirmCabinets(token, store.CabinetsReply{Seen: before.Seen, Notes: []store.ListNoteInput{{ID: before.Lines[0].ID, Note: "要放得下雨傘"}},
		Added: []store.CabinetAddition{{Space: "客廳", Name: "放吸塵器的櫃子"}}}, http.StatusOK)
	if confirmed.Awaiting || confirmed.Confirmed.Version != 1 || len(confirmed.Confirmed.Lines) != 3 || confirmed.Lines[0].ClientNote != "要放得下雨傘" || !confirmed.Lines[2].AddedByClient || confirmed.Lines[2].Kind != store.CabinetRequested {
		t.Fatalf("confirmed = %+v", confirmed)
	}
	summary := tc.listedCases()[caseID]
	if summary.ClientTodos != 0 || summary.CabinetsToReview != 2 || summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary after confirming = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityCabinetsConfirmed || activity[0].Title != "櫃體表第 1 版" {
		t.Fatalf("activity = %+v", activity)
	}
	progress := tc.anonymous().shareView(tc.progressToken(caseID)).Progress
	if progress.Cabinets == nil || progress.Cabinets.Title != "櫃體表 第 1 版" || progress.Cabinets.Token != token {
		t.Fatalf("progress cabinets document = %+v", progress.Cabinets)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/cabinets/reviewed", caseID), nil, http.StatusOK, nil)
	if left := tc.listedCases()[caseID].CabinetsToReview; left != 0 {
		t.Fatalf("%d cabinets still to review", left)
	}
}

func TestEveryCabinetDetailNeedsANewConfirmation(t *testing.T) {
	t.Parallel()
	other := 33
	for name, change := range map[string]func(spec *store.CabinetSpec){
		"space":    func(spec *store.CabinetSpec) { spec.Space = "客廳" },
		"name":     func(spec *store.CabinetSpec) { spec.Name = "展示櫃" },
		"kind":     func(spec *store.CabinetSpec) { spec.Kind = store.CabinetCarpentry },
		"form":     func(spec *store.CabinetSpec) { spec.Form = store.CabinetMid },
		"width":    func(spec *store.CabinetSpec) { spec.WidthCm = &other },
		"depth":    func(spec *store.CabinetSpec) { spec.DepthCm = nil },
		"ceiling":  func(spec *store.CabinetSpec) { spec.ToCeiling = false },
		"height":   func(spec *store.CabinetSpec) { spec.ToCeiling, spec.HeightCm = false, &other },
		"door":     func(spec *store.CabinetSpec) { spec.Door = "木紋" },
		"board":    func(spec *store.CabinetSpec) { spec.Board = "木心板" },
		"hardware": func(spec *store.CabinetSpec) { spec.Hardware = "拉籃" },
		"interior": func(spec *store.CabinetSpec) { spec.Interior = "吊桿" },
		"note":     func(spec *store.CabinetSpec) { spec.Note = "避開電箱" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			original := cabinetSpec("玄關", "鞋櫃", 120)
			token := tc.sentCabinets(caseID, original)
			seen := tc.shareView(token).Cabinets
			spec := original
			change(&spec)
			tc.editCabinet(seen.Lines[0].ID, spec)
			if shown := tc.anonymous().shareView(token).Cabinets; shown.Seen != seen.Seen {
				t.Fatalf("the client sees an edit nobody sent: %+v", shown.Lines)
			}
			tc.markShareSent(token)
			tc.confirmCabinets(token, store.CabinetsReply{Seen: seen.Seen}, http.StatusConflict)
			tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
			if list := tc.editCabinet(seen.Lines[0].ID, original); !list.Awaiting || !list.Unsent || len(list.SentLines) != 1 {
				t.Fatalf("editing a confirmed cabinet should ask again: %+v", list)
			}
			if list := tc.editCabinet(seen.Lines[0].ID, spec); list.Awaiting || list.Confirmations[0].Version != 1 {
				t.Fatalf("undoing the edit should leave the confirmation standing: %+v", list)
			}
		})
	}
}

func TestCabinetMakersBuildOnlyFromTheConfirmedVersion(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	links := map[string]string{}
	for _, trade := range []string{"木工", "系統家具", "廚具", "水電"} {
		links[trade] = tc.crewLink(caseID, trade)
	}
	crew := tc.anonymous()
	carpenter := func() *shareCrew { return crew.shareView(links["木工"]).Crew }
	if view := carpenter(); view.Cabinets != nil {
		t.Fatalf("no list yet, but the carpenter sees %+v", view.Cabinets)
	}
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	if waiting := carpenter(); waiting.Cabinets == nil || len(waiting.Cabinets.Lines) != 0 || waiting.Cabinets.ConfirmedAt != nil || !waiting.Cabinets.Revising || waiting.ContentUpdate != nil {
		t.Fatalf("before the client confirms = %+v, changes = %+v", waiting.Cabinets, waiting.ContentUpdate)
	}
	tc.confirmCabinets(token, store.CabinetsReply{Notes: []store.ListNoteInput{{ID: tc.cabinets(caseID).Cabinets[0].ID, Note: "業主私下的備註"}}}, http.StatusOK)
	for trade, link := range links {
		view := crew.shareView(link).Crew
		if trade == "水電" {
			if view.Cabinets != nil || view.ContentUpdate != nil {
				t.Fatalf("the electrician sees %+v, %+v", view.Cabinets, view.ContentUpdate)
			}
			continue
		}
		if view.Cabinets == nil || view.Cabinets.ConfirmedAt == nil || view.Cabinets.Revising || !view.Cabinets.Lines[0].Checking || *view.Cabinets.Lines[0].WidthCm != 120 || view.Cabinets.Version != 1 {
			t.Fatalf("%s sees %+v", trade, view.Cabinets)
		}
	}
	if _, body := crew.shareGet("/api/share/" + links["木工"]); strings.Contains(body, "業主私下的備註") || strings.Contains(body, "clientNote") || strings.Contains(body, "王太太") {
		t.Fatalf("the carpenter sees client data: %s", body)
	}

	update := carpenter().ContentUpdate
	if update == nil || len(update.Cabinets.Before) != 0 || len(update.Cabinets.After) != 1 {
		t.Fatalf("a list confirmed after the first look = %+v", update)
	}
	crew.do(http.MethodPost, "/api/share/"+links["木工"]+"/changes-seen", crewChangesSeenRequest{Seen: update.Seen}, http.StatusOK, nil)

	tc.editCabinet(tc.cabinets(caseID).Cabinets[0].ID, cabinetSpec("玄關", "鞋櫃", 150))
	for _, step := range []string{"unsent", "sent"} {
		if step == "sent" {
			tc.markShareSent(token)
		}
		if editing := carpenter(); !editing.Cabinets.Revising || *editing.Cabinets.Lines[0].WidthCm != 120 || editing.ContentUpdate != nil {
			t.Fatalf("%s edit: the carpenter sees %+v, changes %+v", step, editing.Cabinets, editing.ContentUpdate)
		}
	}
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	changed := carpenter()
	if changed.Cabinets.Revising || *changed.Cabinets.Lines[0].WidthCm != 150 || changed.ContentUpdate == nil || *changed.ContentUpdate.Cabinets.Before[0].WidthCm != 120 || *changed.ContentUpdate.Cabinets.After[0].WidthCm != 150 {
		t.Fatalf("after the new version was confirmed = %+v, changes %+v", changed.Cabinets, changed.ContentUpdate)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/cabinets/%d", tc.cabinets(caseID).Cabinets[0].ID), nil, http.StatusOK, nil)
	tc.markShareSent(token)
	if emptied := carpenter(); len(emptied.Cabinets.Lines) != 0 || emptied.Cabinets.Revising || len(emptied.ContentUpdate.Cabinets.After) != 0 {
		t.Fatalf("after everything was removed = %+v, changes %+v", emptied.Cabinets, emptied.ContentUpdate)
	}
}

func TestCabinetMakersHearOnlyAboutTheirOwn(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
	link, crew := tc.assignmentLink(assignment), tc.anonymous()
	crew.shareView(link)
	wood, wide := cabinetSpec("客廳", "電視櫃", 200), cabinetSpec("玄關", "鞋櫃", 150)
	wood.Kind = "木作"
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120), cabinetSpec("主臥", "衣櫃", 240), wood)
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	designer := cabinetCrewRow(tc, caseID, assignment).ContentChange
	update := crew.shareView(link).Crew.ContentUpdate
	for reader, change := range map[string]*store.BeforeAfter[[]store.CrewCabinetLine]{"designer": designer.Cabinets, "crew": update.Cabinets} {
		if len(change.Before) != 0 || len(change.After) != 1 || change.After[0].Name != "電視櫃" {
			t.Fatalf("%s: the carpenter's cabinets = %+v", reader, change)
		}
	}
	crew.do(http.MethodPost, "/api/share/"+link+"/changes-seen", crewChangesSeenRequest{Seen: update.Seen}, http.StatusOK, nil)
	tc.editCabinet(tc.cabinets(caseID).Cabinets[0].ID, wide)
	tc.markShareSent(token)
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	if change := cabinetCrewRow(tc, caseID, assignment).ContentChange; change != nil || len(tc.listedCases()[caseID].UnseenCrewChanges) != 0 {
		t.Fatalf("another maker's cabinet changed, but the carpenter is told %+v", change)
	}
}

func cabinetCrewRow(tc *testClient, caseID, assignmentID int64) caseCrewAssignment {
	tc.t.Helper()
	var rows []caseCrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &rows)
	return rows[slices.IndexFunc(rows, func(row caseCrewAssignment) bool { return row.ID == assignmentID })]
}

func TestCabinetsChangedAfterTheCarpenterFinished(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
	link, crew := tc.assignmentLink(assignment), tc.anonymous()
	token := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	crew.shareView(link)
	crew.do(http.MethodPost, "/api/share/"+link+"/done", map[string]any{"name": "阿木"}, http.StatusOK, nil)
	row := func() *store.CrewDoneChange { return cabinetCrewRow(tc, caseID, assignment).DoneChange }
	if change := row(); change != nil {
		t.Fatalf("nothing changed, but the designer is told %+v", change)
	}

	tc.addCabinets(caseID, cabinetSpec("客廳", "電視櫃", 200))
	if change := row(); change == nil || len(change.Cabinets.After) != 2 || change.CabinetsWaiting != store.ListNotSent {
		t.Fatalf("an unsent cabinet: the designer is told %+v", change)
	}
	tc.markShareSent(token)
	if change := row(); change.CabinetsWaiting != store.ListNotConfirmed {
		t.Fatalf("sent, but the designer is told %+v", change)
	}
	if update := crew.shareView(link).Crew.ContentUpdate; update != nil {
		t.Fatalf("not confirmed yet, but the carpenter is told %+v", update)
	}
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	if update := crew.shareView(link).Crew.ContentUpdate; update == nil || !update.AfterDone || len(update.Cabinets.After) != 2 || row().CabinetsWaiting != "" {
		t.Fatalf("the carpenter is told %+v", update)
	}
}

func TestACarpenterWhoFinishedBeforeTheListIsNotCalledBack(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	assignment := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-04", EndsOn: "2026-12-06"})
	link, crew := tc.assignmentLink(assignment), tc.anonymous()
	crew.shareView(link)
	crew.do(http.MethodPost, "/api/share/"+link+"/done", map[string]any{"name": "阿木"}, http.StatusOK, nil)
	tc.seedConfirmedCabinets(caseID)
	if change := cabinetCrewRow(tc, caseID, assignment).DoneChange; change != nil {
		t.Fatalf("the ceiling was done before the cabinets were listed, but the designer is told %+v", change)
	}
	if update := crew.shareView(link).Crew.ContentUpdate; update != nil {
		t.Fatalf("the carpenter is told %+v", update)
	}
}

func TestUnconfirmedCabinetsHoldUpTheirMakers(t *testing.T) {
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
				if gap.Kind == store.GapCabinets {
					found = append(found, fmt.Sprintf("%s sent=%v edited=%v", crew.Trade, gap.Sent, gap.Edited))
				}
			}
		}
		return found
	}
	tc.addCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	if got := gaps(); !slices.Equal(got, []string{"木作 sent=false edited=false"}) {
		t.Fatalf("unsent gaps = %v", got)
	}
	token := tc.sentCabinets(caseID, cabinetSpec("主臥", "衣櫃", 240))
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	if summary := tc.listedCases()[caseID]; !slices.Equal(gaps(), []string{"木作 sent=true edited=false"}) || summary.ClientRemindsDue != 1 || summary.CabinetRemindsDue != 1 {
		t.Fatalf("sent gaps = %v, reminders %d", gaps(), summary.CabinetRemindsDue)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/cabinets/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmCabinets(token, store.CabinetsReply{}, http.StatusOK)
	if got := gaps(); len(got) != 0 {
		t.Fatalf("confirmed, but gaps = %v", got)
	}
	tc.addCabinets(caseID, cabinetSpec("書房", "書櫃", 180))
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 0 || summary.UnsentEdits != 0 || summary.UnsentSharesBlocking != 1 || !slices.Equal(gaps(), []string{"木作 sent=false edited=true"}) {
		t.Fatalf("a changed list should be listed once, under readiness: unsent %d, blocking %d, gaps %v", summary.UnsentShares, summary.UnsentSharesBlocking, gaps())
	}
}

func TestCabinetsComeFromPastCasesAndLeaveWithTheCase(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	carpenter := tc.crewLink(caseID, "木作")
	tc.seedConfirmedCabinets(caseID)
	tc.anonymous().shareView(carpenter)
	next := tc.newCase("新宅")
	var sources []store.ListSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/cabinets/sources", next), nil, http.StatusOK, &sources)
	if len(sources) != 1 || sources[0] != (store.ListSource{CaseID: caseID, Name: "王宅", Count: 3}) {
		t.Fatalf("sources = %+v", sources)
	}
	if got := searchSummary(tc.search("王宅 緩衝鉸鏈")); got != "cabinet:王宅:玄關 鞋櫃" {
		t.Fatalf("search = %s", got)
	}
	var export struct {
		Cabinets             []store.Cabinet             `json:"cabinets"`
		CabinetConfirmations []store.CabinetConfirmation `json:"cabinetConfirmations"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Cabinets) != 3 || len(export.CabinetConfirmations) != 1 {
		t.Fatalf("export = %+v", export)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/cabinets", caseID), nil, http.StatusNotFound, nil)
}

func TestSentQuoteKeepsTheCabinetsItWasPricedFrom(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	line := cabinetItem("系統櫃 高櫃", 12, 360)
	line["listDetail"], line["unitCost"] = "主臥衣櫃 寬 240 cm、玄關鞋櫃 寬 120 cm", 3000
	quote := tc.editQuote(tc.newQuote(caseID).ID, 0, map[string]any{"items": []map[string]any{line}})
	tc.addCabinets(caseID, cabinetSpec("主臥", "衣櫃", 200))
	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	for step := range 2 {
		shown := tc.anonymous().shareView(sent.ShareToken).Quote.Items[0]
		if shown.ListDetail != line["listDetail"] || shown.CabinetKind != "" || shown.CabinetWidthCm != 0 || shown.UnitCost != 0 {
			t.Fatalf("step %d: the client sees %+v", step, shown)
		}
		sigDataURL, _ := signaturePNG(t)
		if step == 0 {
			tc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/confirm", map[string]string{"name": "王太太", "signature": sigDataURL}, http.StatusOK, nil)
		}
	}
	if revision := tc.newQuote(caseID); revision.Items[0].ListDetail != line["listDetail"] {
		t.Fatalf("revision = %+v", revision.Items[0])
	}
	line["listDetail"] = strings.Repeat("櫃", 9001)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", tc.newQuote(tc.newCase("太長")).ID), map[string]any{"items": []map[string]any{line}}, http.StatusBadRequest, nil)
	unlinked := item("木作", "天花板", "坪", 1000, 5000)
	unlinked["listDetail"] = "不該留下"
	if stray := tc.editQuote(tc.newQuote(tc.newCase("手填")).ID, 0, map[string]any{"items": []map[string]any{unlinked}}); stray.Items[0].ListDetail != "" {
		t.Fatalf("a hand-written line keeps %+v", stray.Items[0])
	}
}

func TestQuoteLinesRememberTheCabinetWidthTheyCameFrom(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	quote := tc.editQuote(tc.newQuote(caseID).ID, 0, map[string]any{"items": []map[string]any{cabinetItem("系統櫃 高櫃", 8, 240)}})
	if line := quote.Items[0]; line.CabinetKind != "系統櫃 高櫃" || line.CabinetWidthCm != 240 || line.Amount != 40000 {
		t.Fatalf("draft line = %+v", line)
	}
	for _, line := range []map[string]any{cabinetItem(strings.Repeat("櫃", 21), 1, 1), cabinetItem("系統櫃 高櫃", 1, -1), cabinetItem("系統櫃 高櫃", 1, 2000*150+1)} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{line}}, http.StatusBadRequest, nil)
	}
	copied := tc.newCase("複製")
	var copy store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", copied), map[string]any{"copyFromQuoteId": quote.ID}, http.StatusCreated, &copy)
	if copy.Items[0].ListDetail != "" || copy.Items[0].CabinetKind != "" || copy.Items[0].CabinetWidthCm != 0 {
		t.Fatalf("a quote copied to another case keeps the source: %+v", copy.Items[0])
	}
}
