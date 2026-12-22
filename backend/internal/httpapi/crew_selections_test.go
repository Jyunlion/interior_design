package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) addSelection(caseID int64, input store.SelectionInput) store.Selection {
	tc.t.Helper()
	var selection store.Selection
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), input, http.StatusCreated, &selection)
	return selection
}

func (tc *testClient) confirmSelections(caseID int64, choices ...int64) {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	if len(choices) == 0 {
		choices = tc.waitingSelections(caseID)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]any{"name": "陳小姐", "choices": choices, "priceTotal": tc.priceTotalOf(caseID, choices)}, http.StatusOK, nil)
}

func (tc *testClient) priceTotalOf(caseID int64, choices []int64) *int64 {
	tc.t.Helper()
	var listed []store.Selection
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selections", caseID), nil, http.StatusOK, &listed)
	var total int64
	for _, selection := range listed {
		if selection.PriceDelta != nil && slices.Contains(choices, selection.ID) {
			total += *selection.PriceDelta
		}
	}
	return &total
}

func (tc *testClient) waitingSelections(caseID int64) []int64 {
	tc.t.Helper()
	var listed []store.Selection
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selections", caseID), nil, http.StatusOK, &listed)
	waiting := []int64{}
	for _, selection := range listed {
		if selection.Status == store.SelectionDraft {
			waiting = append(waiting, selection.ID)
		}
	}
	return waiting
}

func (tc *testClient) crewSelections(token string) []shareCrewSelection {
	tc.t.Helper()
	var view shareView
	tc.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view.Crew.Selections
}

func assertCrewSelections(t *testing.T, got, want []shareCrewSelection) {
	t.Helper()
	if fmt.Sprintf("%+v", got) != fmt.Sprintf("%+v", want) {
		t.Fatalf("crew selections = %+v, want %+v", got, want)
	}
}

func TestCrewLinkShowsOnlySelectionsOfItsTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	sample, declined, waiting, untraded := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID), tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	gray := tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Note: "錯縫", Trade: " 泥作 ", PhotoIDs: []int64{sample.ID}})
	tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "亮面白", Trade: "泥作", PhotoIDs: []int64{declined.ID}})
	paint := tc.addSelection(caseID, store.SelectionInput{Location: "主臥", Item: "牆面漆", Spec: "雲霧白", Trade: "油漆"})
	threshold := tc.addSelection(caseID, store.SelectionInput{Item: "門檻石", Spec: "黑金石", PhotoIDs: []int64{untraded.ID}})
	tc.confirmSelections(caseID, gray.ID, paint.ID, threshold.ID)
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "還在挑", Note: "別外傳", Trade: "泥作", PhotoIDs: []int64{waiting.ID}})
	link := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作工程", CrewName: "阿土", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))

	pending := shareCrewSelection{Location: "主浴", Item: "壁磚", PhotoIDs: []int64{}, Waiting: true}
	tile := shareCrewSelection{Location: "客浴", Item: "地磚", Spec: "霧面灰", Note: "錯縫", PhotoIDs: []int64{sample.ID}}
	assertCrewSelections(t, tc.crewSelections(link), []shareCrewSelection{pending, tile})
	client := tc.anonymous()
	if _, body := client.shareGet("/api/share/" + link); strings.Contains(body, "還在挑") || strings.Contains(body, "別外傳") || strings.Contains(body, "亮面白") || strings.Contains(body, "陳小姐") || strings.Contains(body, "黑金石") {
		t.Fatalf("crew link shows more than its confirmed selections: %s", body)
	}
	for photo, want := range map[int64]int{sample.ID: http.StatusOK, declined.ID: http.StatusNotFound, waiting.ID: http.StatusNotFound, untraded.ID: http.StatusNotFound} {
		client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link, photo), nil, want, nil)
	}

	var changed store.Selection
	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/trade", threshold.ID), store.SelectionTradeInput{Trade: " 泥水 "}, http.StatusOK, &changed)
	if changed.Trade != "泥水" || changed.Status != store.SelectionConfirmed || changed.Spec != "黑金石" || changed.ConfirmedBy != "陳小姐" || changed.ConfirmedAt == nil {
		t.Fatalf("trade change touched the confirmation: %+v", changed)
	}
	assertCrewSelections(t, tc.crewSelections(link), []shareCrewSelection{pending, tile, {Item: "門檻石", Spec: "黑金石", PhotoIDs: []int64{untraded.ID}}})
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link, untraded.ID), nil, http.StatusOK, nil)

	tc.do(http.MethodPut, "/api/selections/999999/trade", store.SelectionTradeInput{Trade: "泥作"}, http.StatusNotFound, nil)
	client.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/trade", threshold.ID), store.SelectionTradeInput{}, http.StatusUnauthorized, nil)
}

func TestReplacedSelectionLeavesTheCrewLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	oldPhoto := tc.uploadPhoto(caseID)
	tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作", PhotoIDs: []int64{oldPhoto.ID}})
	tc.confirmSelections(caseID)
	link := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	assertCrewSelections(t, tc.crewSelections(link), []shareCrewSelection{{Location: "客浴", Item: "地磚", Spec: "霧面灰", PhotoIDs: []int64{oldPhoto.ID}}})

	tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "木紋磚", Trade: "泥作"})
	assertCrewSelections(t, tc.crewSelections(link), []shareCrewSelection{{Location: "客浴", Item: "地磚", PhotoIDs: []int64{}, Waiting: true}})
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link, oldPhoto.ID), nil, http.StatusNotFound, nil)

	*tc.clock = tc.clock.Add(1)
	tc.confirmSelections(caseID)
	assertCrewSelections(t, tc.crewSelections(link), []shareCrewSelection{{Location: "客浴", Item: "地磚", Spec: "木紋磚", PhotoIDs: []int64{}}})
}

func TestCrewEntryTextsCountSelectionsOfTheTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
	tc.confirmSelections(caseID)
	tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "霧面白", Trade: "泥作師傅"})
	tile := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	paint := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	want := store.CrewSelectionCount{Confirmed: 1, Waiting: 1}
	var link crewLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", tile), nil, http.StatusOK, &link)
	if link.Selections != want {
		t.Fatalf("link selections = %+v", link.Selections)
	}
	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-23", nil, http.StatusOK, &reminders)
	counts := map[int64]store.CrewSelectionCount{}
	for _, crew := range reminders.Crews {
		counts[crew.ID] = crew.Selections
	}
	if len(counts) != 2 || counts[tile] != want || counts[paint] != (store.CrewSelectionCount{}) {
		t.Fatalf("reminder selections = %+v", counts)
	}
}

func TestCrewLinkReadsSelectionsInOneQuery(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	link := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	for _, name := range []string{"地磚", "壁磚", "門檻石"} {
		tc.addSelection(caseID, store.SelectionInput{Item: name, Spec: "樣品", Trade: "泥作"})
	}
	mark := counter.mark()
	if got := tc.crewSelections(link); len(got) != 3 {
		t.Fatalf("crew selections = %+v", got)
	}
	if reads := countMatching(counter.since(mark), "FROM material_selections"); reads != 1 {
		t.Errorf("crew link read selections %d times, want once", reads)
	}
}
