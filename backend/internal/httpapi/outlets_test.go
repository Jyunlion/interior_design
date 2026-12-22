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

func outletSpec(space, kind string, quantity, heightCm int, purpose string) store.OutletSpec {
	return store.OutletSpec{Space: space, Kind: kind, Quantity: quantity, HeightCm: &heightCm, Purpose: purpose}
}

func (tc *testClient) outlets(caseID int64) store.OutletList {
	tc.t.Helper()
	var list store.OutletList
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/outlets", caseID), nil, http.StatusOK, &list)
	return list
}

func (tc *testClient) addOutlets(caseID int64, specs ...store.OutletSpec) store.OutletList {
	tc.t.Helper()
	var list store.OutletList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets", caseID), store.OutletsInput{Outlets: specs}, http.StatusOK, &list)
	return list
}

func (tc *testClient) editOutlet(id int64, spec store.OutletSpec) store.OutletList {
	tc.t.Helper()
	var list store.OutletList
	tc.do(http.MethodPut, fmt.Sprintf("/api/outlets/%d", id), spec, http.StatusOK, &list)
	return list
}

func (tc *testClient) sentOutlets(caseID int64, specs ...store.OutletSpec) string {
	tc.t.Helper()
	tc.addOutlets(caseID, specs...)
	var list store.OutletList
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/share", caseID), nil, http.StatusOK, &list)
	tc.markShareSent(list.ShareToken)
	return list.ShareToken
}

func (tc *testClient) confirmOutlets(token string, reply store.OutletsReply, wantStatus int) *store.ClientOutlets {
	tc.t.Helper()
	if reply.Seen == "" {
		reply.Seen = tc.anonymous().shareView(token).Outlets.Seen
	}
	var view shareView
	target := any(&view)
	if wantStatus != http.StatusOK {
		target = nil
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/outlets-confirm", confirmOutletsRequest{Name: "王太太", OutletsReply: reply}, wantStatus, target)
	return view.Outlets
}

func (tc *testClient) seedConfirmedOutlets(caseID int64) {
	tc.t.Helper()
	token := tc.sentOutlets(caseID, outletSpec("廚房", "專用迴路", 1, 110, "電鍋"), store.OutletSpec{Space: "客廳", Kind: "燈具出線", Quantity: 3})
	tc.confirmOutlets(token, store.OutletsReply{Added: []store.OutletAddition{{Space: "陽台", Purpose: "洗衣機"}}}, http.StatusOK)
}

func newOutletsCase(t *testing.T) (*testClient, int64) {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	return tc, tc.newCase("王宅")
}

func TestAddingOutletsSkipsOnesAlreadyListed(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	list := tc.addOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"), outletSpec("主臥", "雙插", 1, 60, "床 頭"), outletSpec("主臥", "雙插", 1, 30, "床頭"),
		store.OutletSpec{Kind: "單切開關", Quantity: 1})
	if len(list.Outlets) != 3 || !list.Awaiting || list.Outlets[2].Space != "全室" || list.Outlets[2].HeightCm != nil || *list.Outlets[1].HeightCm != 30 {
		t.Fatalf("outlets = %+v", list.Outlets)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/outlets/%d", list.Outlets[1].ID), outletSpec("主臥", "雙插", 1, 60, "床頭"), http.StatusBadRequest, nil)
}

func TestOutletInputLimits(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	path := fmt.Sprintf("/api/cases/%d/outlets", caseID)
	long := strings.Repeat("長", 101)
	for name, spec := range map[string]store.OutletSpec{
		"no kind":       outletSpec("客廳", " ", 1, 30, ""),
		"long kind":     outletSpec("客廳", long[:63], 1, 30, ""),
		"long space":    outletSpec(long[:63], "雙插", 1, 30, ""),
		"long purpose":  outletSpec("客廳", "雙插", 1, 30, long[:123]),
		"long note":     {Kind: "雙插", Quantity: 1, Note: long},
		"no quantity":   outletSpec("客廳", "雙插", 0, 30, ""),
		"too many":      outletSpec("客廳", "雙插", 100, 30, ""),
		"below ground":  outletSpec("客廳", "雙插", 1, -1, ""),
		"above ceiling": outletSpec("客廳", "雙插", 1, 401, ""),
	} {
		t.Run(name, func(t *testing.T) {
			tc.do(http.MethodPost, path, store.OutletsInput{Outlets: []store.OutletSpec{spec}}, http.StatusBadRequest, nil)
		})
	}
	tc.do(http.MethodPost, path, store.OutletsInput{}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path+"/share", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path+"/reminded", nil, http.StatusConflict, nil)
	tc.do(http.MethodGet, "/api/cases/999999/outlets", nil, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, "/api/outlets/999999", nil, http.StatusNotFound, nil)
}

func TestClientConfirmsOutletsWithNotesAndRequests(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"), outletSpec("廚房", "專用迴路", 1, 110, "電鍋"))
	before := tc.shareView(token).Outlets
	if !before.Awaiting || before.Confirmed != nil || len(before.Lines) != 2 {
		t.Fatalf("before confirming = %+v", before)
	}
	tc.confirmOutlets(token, store.OutletsReply{Added: []store.OutletAddition{{Space: "客廳"}}}, http.StatusBadRequest)
	confirmed := tc.confirmOutlets(token, store.OutletsReply{Seen: before.Seen, Notes: []store.ListNoteInput{{ID: before.Lines[0].ID, Note: "靠窗那側"}},
		Added: []store.OutletAddition{{Space: "客廳", Purpose: "沙發旁充電"}}}, http.StatusOK)
	if confirmed.Awaiting || confirmed.Confirmed.Version != 1 || len(confirmed.Confirmed.Lines) != 3 || confirmed.Lines[0].ClientNote != "靠窗那側" || !confirmed.Lines[2].AddedByClient || confirmed.Lines[2].Kind != "業主想加" {
		t.Fatalf("confirmed = %+v", confirmed)
	}
	summary := tc.listedCases()[caseID]
	if summary.ClientTodos != 0 || summary.OutletsToReview != 2 || summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary after confirming = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityOutletsConfirmed || activity[0].Title != "開關插座表第 1 版" {
		t.Fatalf("activity = %+v", activity)
	}
	progress := tc.anonymous().shareView(tc.progressToken(caseID)).Progress
	if progress.Outlets == nil || progress.Outlets.Title != "開關插座表 第 1 版" || progress.Outlets.Token != token {
		t.Fatalf("progress outlets document = %+v", progress.Outlets)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/reviewed", caseID), nil, http.StatusOK, nil)
	if left := tc.listedCases()[caseID].OutletsToReview; left != 0 {
		t.Fatalf("%d outlets still to review", left)
	}
}

func TestOutletsChangedAfterTheClientLookedAreNotConfirmed(t *testing.T) {
	t.Parallel()
	original := outletSpec("主臥", "雙插", 2, 60, "床頭")
	for name, change := range map[string]func(spec *store.OutletSpec){
		"space":    func(spec *store.OutletSpec) { spec.Space = "次臥" },
		"kind":     func(spec *store.OutletSpec) { spec.Kind = "單插" },
		"quantity": func(spec *store.OutletSpec) { spec.Quantity = 3 },
		"height":   func(spec *store.OutletSpec) { spec.HeightCm = nil },
		"purpose":  func(spec *store.OutletSpec) { spec.Purpose = "梳妝台" },
		"note":     func(spec *store.OutletSpec) { spec.Note = "防水蓋" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc, caseID := newOutletsCase(t)
			token := tc.sentOutlets(caseID, original)
			seen := tc.shareView(token).Outlets
			spec := original
			change(&spec)
			tc.editOutlet(seen.Lines[0].ID, spec)
			tc.markShareSent(token)
			tc.confirmOutlets(token, store.OutletsReply{Seen: seen.Seen}, http.StatusConflict)
			if list := tc.outlets(caseID); len(list.Confirmations) != 0 {
				t.Fatalf("a refused confirmation was saved: %+v", list)
			}

			tc.confirmOutlets(token, store.OutletsReply{}, http.StatusOK)
			if list := tc.editOutlet(seen.Lines[0].ID, original); !list.Awaiting || list.SentAt != nil {
				t.Fatalf("editing a confirmed outlet should ask again: %+v", list)
			}
			if list := tc.editOutlet(seen.Lines[0].ID, spec); list.Awaiting {
				t.Fatal("undoing the edit should leave the confirmation standing")
			}
		})
	}
}

func TestElectricianSeesTheLatestOutletsAndWhatChanged(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	electrician, carpenter := tc.crewLink(caseID, "水電工程"), tc.crewLink(caseID, "木作")
	crew := tc.anonymous()
	if view := crew.shareView(electrician).Crew; view.Outlets != nil {
		t.Fatalf("no list yet, but the electrician sees %+v", view.Outlets)
	}
	token := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	listed := crew.shareView(electrician).Crew
	first := listed.Outlets
	if first == nil || len(first.Lines) != 1 || first.ConfirmedAt != nil || listed.ContentUpdate == nil || len(listed.ContentUpdate.Outlets.Before) != 0 || len(listed.ContentUpdate.Outlets.After) != 1 {
		t.Fatalf("list made after the first look = %+v, changes = %+v", first, listed.ContentUpdate)
	}
	if view := crew.shareView(carpenter).Crew; view.Outlets != nil || view.ContentUpdate != nil {
		t.Fatalf("the carpenter sees %+v, %+v", view.Outlets, view.ContentUpdate)
	}
	seen := func(token, fingerprint string, wantStatus int) {
		t.Helper()
		crew.do(http.MethodPost, "/api/share/"+token+"/changes-seen", crewChangesSeenRequest{Seen: fingerprint}, wantStatus, nil)
	}
	seen(electrician, listed.ContentUpdate.Seen, http.StatusOK)
	tc.confirmOutlets(token, store.OutletsReply{Notes: []store.ListNoteInput{{ID: first.Lines[0].ID, Note: "再高一點"}}}, http.StatusOK)
	confirmed := crew.shareView(electrician).Crew
	if confirmed.Outlets.ConfirmedAt == nil || confirmed.ContentUpdate != nil || !confirmed.Outlets.Lines[0].Checking {
		t.Fatalf("after the client confirmed = %+v, changes = %+v", confirmed.Outlets, confirmed.ContentUpdate)
	}

	tc.editOutlet(first.Lines[0].ID, outletSpec("主臥", "雙插", 2, 75, "床頭"))
	tc.markShareSent(token)
	changed := crew.shareView(electrician).Crew
	change := changed.ContentUpdate.Outlets
	if changed.Outlets.ConfirmedAt != nil || len(change.Before) != 1 || *change.Before[0].HeightCm != 60 || *change.After[0].HeightCm != 75 || *changed.Outlets.Lines[0].HeightCm != 75 || changed.Outlets.Lines[0].Checking {
		t.Fatalf("after a change = %+v, changes = %+v", changed.Outlets, change)
	}
	seen(electrician, listed.ContentUpdate.Seen, http.StatusConflict)
	seen(carpenter, changed.ContentUpdate.Seen, http.StatusConflict)
	seen(electrician, changed.ContentUpdate.Seen, http.StatusOK)
	if again := crew.shareView(electrician).Crew.ContentUpdate; again != nil {
		t.Fatalf("the change was already seen, but still shown: %+v", again)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/outlets/%d", first.Lines[0].ID), nil, http.StatusOK, nil)
	tc.markShareSent(token)
	if emptied := crew.shareView(electrician).Crew; emptied.Outlets == nil || len(emptied.Outlets.Lines) != 0 || len(emptied.ContentUpdate.Outlets.Before) != 1 || len(emptied.ContentUpdate.Outlets.After) != 0 {
		t.Fatalf("after everything was removed = %+v", emptied)
	}
}

func TestDesignerPreviewDoesNotCountAsTheElectricianLooking(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	electrician := tc.crewLink(caseID, "水電")
	outlet := tc.addOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭")).Outlets[0]
	tc.shareView(electrician)
	tc.editOutlet(outlet.ID, outletSpec("主臥", "雙插", 2, 75, "床頭"))
	if first := tc.anonymous().shareView(electrician).Crew; first.ContentUpdate != nil {
		t.Fatalf("the electrician never saw the old height: %+v", first.ContentUpdate)
	}
}

func TestUnconfirmedOutletsHoldUpTheElectrician(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	day := func(days int) string { return tc.clock.AddDate(0, 0, days).Format(time.DateOnly) }
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: day(5), EndsOn: day(8)})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: day(6), EndsOn: day(9)})
	outletGaps := func() []string {
		found := []string{}
		for _, crew := range tc.crewReadiness(caseID) {
			for _, gap := range crew.Gaps {
				if gap.Kind == store.GapOutlets {
					found = append(found, fmt.Sprintf("%s sent=%v edited=%v", crew.Trade, gap.Sent, gap.Edited))
				}
			}
		}
		return found
	}
	if got := outletGaps(); len(got) != 0 {
		t.Fatalf("no list, but gaps = %v", got)
	}
	tc.addOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	if got := outletGaps(); !slices.Equal(got, []string{"水電 sent=false edited=false"}) {
		t.Fatalf("unsent gaps = %v", got)
	}
	token := tc.sentOutlets(caseID, outletSpec("客廳", "電視", 1, 110, ""))
	if got := outletGaps(); !slices.Equal(got, []string{"水電 sent=true edited=false"}) {
		t.Fatalf("sent gaps = %v", got)
	}
	tc.confirmOutlets(token, store.OutletsReply{}, http.StatusOK)
	if got := outletGaps(); len(got) != 0 {
		t.Fatalf("confirmed, but gaps = %v", got)
	}
	tc.addOutlets(caseID, outletSpec("客廳", "網路", 1, 30, ""))
	if summary := tc.listedCases()[caseID]; summary.UnsentShares != 0 || summary.UnsentEdits != 0 || summary.UnsentSharesBlocking != 1 || !slices.Equal(outletGaps(), []string{"水電 sent=false edited=true"}) {
		t.Fatalf("a changed list should be listed once, under readiness: unsent %d, blocking %d, gaps %v", summary.UnsentShares, summary.UnsentSharesBlocking, outletGaps())
	}
}

func TestUnansweredOutletsAreDueAReminder(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	token := tc.sentOutlets(caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	if summary := tc.listedCases()[caseID]; summary.ClientRemindsDue != 1 || summary.OutletRemindsDue != 1 {
		t.Fatalf("summary after three days = %+v", summary)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/reminded", caseID), nil, http.StatusOK, nil)
	if due := tc.listedCases()[caseID].ClientRemindsDue; due != 0 {
		t.Fatalf("%d reminders due right after reminding", due)
	}
	tc.confirmOutlets(token, store.OutletsReply{}, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/reminded", caseID), nil, http.StatusConflict, nil)
}

func TestOutletsOfferKnownSpacesAndPastCases(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	room := store.MeasurementInput{Name: "和室", LengthCm: 300, WidthCm: 300}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), measurementsRequest{Items: []store.MeasurementInput{room}}, http.StatusOK, nil)
	tc.addNeeds(caseID, needInput("", "收納", store.NeedMust), needInput("廚房", "洗碗機", store.NeedMust), needInput("和室", "睡客人", store.NeedWant))
	if list := tc.outlets(caseID); !slices.Equal(list.Rooms, []string{"和室", "廚房"}) || list.Awaiting {
		t.Fatalf("spaces = %+v", list)
	}
	past := tc.newCase("舊宅")
	tc.addOutlets(past, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	var sources []store.OutletSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/outlets/sources", caseID), nil, http.StatusOK, &sources)
	if len(sources) != 1 || sources[0] != (store.OutletSource{CaseID: past, Name: "舊宅", Count: 1}) {
		t.Fatalf("sources = %+v", sources)
	}
}

func TestOutletsAreExportedAndDeletedWithTheCase(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	electrician := tc.crewLink(caseID, "水電")
	tc.seedConfirmedOutlets(caseID)
	tc.anonymous().shareView(electrician)
	var export struct {
		Outlets             []store.Outlet             `json:"outlets"`
		OutletConfirmations []store.OutletConfirmation `json:"outletConfirmations"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Outlets) != 3 || len(export.OutletConfirmations) != 1 {
		t.Fatalf("export = %+v", export)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/outlets", caseID), nil, http.StatusNotFound, nil)
}

func outletItem(kind string, quantity, counted int64) map[string]any {
	line := item("水電", kind, "處", quantity*1000, 900)
	line["outletKind"], line["outletCount"] = kind, counted
	return line
}

func (tc *testClient) quoteWithOutlets(caseID, quantity, counted int64) store.Quote {
	tc.t.Helper()
	return tc.editQuote(tc.newQuote(caseID).ID, 0, map[string]any{"items": []map[string]any{outletItem("雙插", quantity, counted)}})
}

func TestQuoteLinesRememberTheOutletCountTheyCameFrom(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	quote := tc.quoteWithOutlets(caseID, 13, 12)
	if line := quote.Items[0]; line.OutletKind != "雙插" || line.OutletCount != 12 || line.Amount != 11700 || quote.Total != 11700 {
		t.Fatalf("draft line = %+v, total %d", line, quote.Total)
	}
	var listed []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &listed)
	if listed[0].Items[0].OutletCount != 12 {
		t.Fatalf("listed line = %+v", listed[0].Items[0])
	}
	for _, line := range []map[string]any{outletItem(strings.Repeat("插", 21), 1, 1), outletItem("雙插", 1, -1), outletItem("雙插", 1, 99*150+1)} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{line}}, http.StatusBadRequest, nil)
	}

	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	sigDataURL, _ := signaturePNG(t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/confirm", map[string]string{"name": "王太太", "signature": sigDataURL}, http.StatusOK, nil)
	tc.addOutlets(caseID, outletSpec("主臥", "雙插", 20, 60, "床頭"))
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{outletItem("雙插", 20, 20)}}, http.StatusConflict, nil)
	if revision := tc.newQuote(caseID); revision.Items[0].OutletKind != "雙插" || revision.Items[0].OutletCount != 12 || revision.Items[0].QuantityMilli != 13000 {
		t.Fatalf("revision = %+v", revision.Items)
	}
}

func TestOutletCountsStayWithTheirOwnCase(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	quote := tc.quoteWithOutlets(caseID, 12, 12)
	var copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", tc.newCase("李宅")), createQuoteRequest{CopyFromQuoteID: quote.ID}, http.StatusCreated, &copied)
	if line := copied.Items[0]; line.OutletKind != "" || line.OutletCount != 0 || line.QuantityMilli != 12000 || line.UnitPrice != 900 {
		t.Fatalf("copied line = %+v", line)
	}
	var bundle store.QuoteBundle
	tc.do(http.MethodPost, "/api/quote-bundles", map[string]any{"name": "插座", "items": []map[string]any{outletItem("雙插", 1, 1)}}, http.StatusCreated, &bundle)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "加插座", "items": []map[string]any{outletItem("雙插", 2, 2)}}, http.StatusCreated, &order)
	if bundle.Items[0].OutletKind != "" || order.Items[0].OutletKind != "" || order.Items[0].OutletCount != 0 {
		t.Fatalf("bundle = %+v, change order = %+v", bundle.Items, order.Items)
	}
}
