package httpapi

import (
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func newDecidingCase(t *testing.T) (selectionCase, int64) {
	t.Helper()
	sc := newOrderingCase(t)
	sc.newMaterial(store.MaterialInput{Trade: "泥作", Name: "地磚", Spec: "霧面灰", LeadDays: 14})
	sc.newMaterial(store.MaterialInput{Trade: "木作", Name: "木地板", Spec: "橡木", LeadDays: 7})
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2027-02-20", EndsOn: "2027-02-22"})
	tiler := sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作工程", StartsOn: "2027-01-27", EndsOn: "2027-01-29"})
	return sc, tiler
}

func (sc selectionCase) moveCrew(assignmentID int64, startsOn, endsOn string) {
	sc.t.Helper()
	sc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", assignmentID), store.CrewAssignmentInput{Trade: "泥作工程", StartsOn: startsOn, EndsOn: endsOn}, http.StatusOK, nil)
}

func (sc selectionCase) setDecideBy(id int64, day *string, want int) {
	sc.t.Helper()
	sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/decide-by", id), store.SelectionDecideByInput{DecideBy: day}, want, nil)
}

func (sc selectionCase) decisionOf(id int64) store.SelectionDecision {
	sc.t.Helper()
	decision := sc.selections()[id].Decision
	if decision == nil {
		sc.t.Fatalf("selection %d has no decision", id)
	}
	return *decision
}

func (sc selectionCase) shownDecision(id int64) string {
	sc.t.Helper()
	for _, selection := range sc.anonymous().shareView(sc.link).Selections {
		if selection.ID == id {
			if selection.Decision == nil {
				return "none"
			}
			return selection.Decision.By + "<" + selection.Decision.ChangedFrom
		}
	}
	sc.t.Fatalf("selection %d is not on the client's page", id)
	return ""
}

func onDay(day string) *string { return &day }

func TestOpenSelectionsAreDecidedThreeDaysBeforeTheLatestOrderDay(t *testing.T) {
	t.Parallel()
	sc, _ := newDecidingCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"})
	slower := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "進口花磚", Trade: "泥作"})
	noLeadTime := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "門檻", Spec: "人造石", Trade: "泥作"})
	unscheduled := sc.addSelection(sc.caseID, store.SelectionInput{Location: "臥室", Item: "木地板", Spec: "橡木"})

	want := store.SelectionDecision{By: "2027-01-10", Source: store.DecideByRule, RuleDay: "2027-01-10", Trade: "泥作", CrewStartsOn: "2027-01-27"}
	for _, option := range []int64{tile.ID, slower.ID} {
		if got := sc.decisionOf(option); got != want {
			t.Fatalf("option %d = %+v, want %+v", option, got, want)
		}
	}
	if got := sc.decisionOf(noLeadTime.ID); got.By != "" || got.CrewStartsOn != "2027-01-27" {
		t.Fatalf("without a lead time = %+v", got)
	}
	if got := sc.decisionOf(unscheduled.ID); got.By != "" || got.Trade != "木作" || got.CrewStartsOn != "" {
		t.Fatalf("without a schedule = %+v", got)
	}

	sc.newMaterial(store.MaterialInput{Trade: "泥作", Name: "地磚", Spec: "進口花磚", LeadDays: 21})
	if got := sc.decisionOf(tile.ID).By; got != "2027-01-03" {
		t.Fatalf("with the slowest option = %s", got)
	}
	sc.confirmSelections(sc.caseID, tile.ID)
	for id, selection := range sc.selections() {
		if (selection.Decision != nil) != (selection.Status == store.SelectionDraft) {
			t.Fatalf("selection %d is %s with decision %+v", id, selection.Status, selection.Decision)
		}
	}
	if listed := sc.selectionOrders().ToOrder; len(listed) != 1 || listed[0].OrderBy != "2027-01-13" {
		t.Fatalf("latest order day = %+v", listed)
	}
}

func TestCrewSuppliedAndAcceptedWorkHasNoDecideDay(t *testing.T) {
	t.Parallel()
	sc, _ := newDecidingCase(t)
	first := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"})
	sc.confirmSelections(sc.caseID, first.ID)
	sc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/selection-crew-supplied", sc.caseID), store.SelectionCrewSuppliedInput{SelectionIDs: []int64{first.ID}, Supplied: true}, http.StatusNoContent, nil)
	again := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"})
	other := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主浴", Item: "地磚", Spec: "霧面灰"})
	if got := sc.decisionOf(again.ID); got.By != "" || !got.CrewSupplied {
		t.Fatalf("crew supplied = %+v", got)
	}
	if got := sc.decisionOf(other.ID).By; got != "2027-01-10" {
		t.Fatalf("another room = %s", got)
	}
}

func TestDesignerOverridesClearsAndRestoresTheDecideDay(t *testing.T) {
	t.Parallel()
	sc, tiler := newDecidingCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"})
	sc.setDecideBy(tile.ID, onDay("下週"), http.StatusBadRequest)
	sc.setDecideBy(tile.ID, onDay("2027-01-05"), http.StatusNoContent)
	option := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "米白", Trade: "泥作"})
	sc.moveCrew(tiler, "2027-02-01", "2027-02-03")
	for _, id := range []int64{tile.ID, option.ID} {
		if got := sc.decisionOf(id); got.By != "2027-01-05" || got.Source != store.DecideByDesigner || got.RuleDay != "2027-01-15" {
			t.Fatalf("set by the designer = %+v", got)
		}
	}
	sc.setDecideBy(option.ID, onDay(""), http.StatusNoContent)
	if got := sc.decisionOf(tile.ID); got.By != "" || got.Source != store.DecideByCleared {
		t.Fatalf("cleared = %+v", got)
	}
	if got := sc.shownDecision(tile.ID); got != "none" {
		t.Fatalf("client sees %s after clearing", got)
	}
	sc.setDecideBy(tile.ID, nil, http.StatusNoContent)
	if got := sc.decisionOf(option.ID); got.By != "2027-01-15" || got.Source != store.DecideByRule {
		t.Fatalf("restored = %+v", got)
	}
	sc.confirmSelections(sc.caseID, tile.ID)
	sc.setDecideBy(tile.ID, onDay("2027-01-05"), http.StatusConflict)
	sc.setDecideBy(999999, nil, http.StatusNotFound)
}

func TestClientSeesTheDayTheyWereToldWhenTheScheduleMoves(t *testing.T) {
	t.Parallel()
	sc, tiler := newDecidingCase(t)
	tile := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"})
	seen := sc.seenSelections(sc.link)
	if got := sc.shownDecision(tile.ID); got != "2027-01-10<" {
		t.Fatalf("first look = %s", got)
	}
	sc.moveCrew(tiler, "2027-02-01", "2027-02-03")
	var preview shareView
	sc.do(http.MethodGet, "/api/share/"+sc.link, nil, http.StatusOK, &preview)
	for range 3 {
		if got := sc.shownDecision(tile.ID); got != "2027-01-15<2027-01-10" {
			t.Fatalf("after the crew moved = %s", got)
		}
	}
	sc.moveCrew(tiler, "2027-02-03", "2027-02-05")
	sc.do(http.MethodGet, "/api/share/"+sc.link, nil, http.StatusOK, &preview)
	sc.moveCrew(tiler, "2027-02-05", "2027-02-07")
	if got := sc.shownDecision(tile.ID); got != "2027-01-19<2027-01-15" {
		t.Fatalf("a day only the designer previewed was told as seen: %s", got)
	}
	sc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", tiler), nil, http.StatusNoContent, nil)
	sc.moveFirstCrewAway()
	if got := sc.shownDecision(tile.ID); got != "<2027-01-19" {
		t.Fatalf("after the schedule was removed = %s", got)
	}

	if view := sc.answer(http.StatusOK, confirmRequest{Choices: []int64{tile.ID}, Seen: seen}); view.Selections[0].Status != store.SelectionConfirmed {
		t.Fatalf("a moved date blocked the answer: %+v", view.Selections[0])
	}
}

func (sc selectionCase) moveFirstCrewAway() {
	sc.t.Helper()
	var crews []store.CrewAssignment
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", sc.caseID), nil, http.StatusOK, &crews)
	for _, crew := range crews {
		sc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", crew.ID), nil, http.StatusNoContent, nil)
	}
}

func TestProgressLinkListsOpenDecisionsByDay(t *testing.T) {
	t.Parallel()
	sc, tiler := newDecidingCase(t)
	sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2027-01-12", EndsOn: "2027-01-15"})
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"})
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "門檻", Spec: "人造石", Trade: "泥作"})
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "臥室", Item: "木地板", Spec: "橡木"})
	progress := sc.sentShareLink("/api/cases/%d/progress-link", sc.caseID).Token
	decisions := func() []store.OpenDecision {
		for _, todo := range sc.anonymous().shareView(progress).Progress.Todos {
			if todo.Kind == todoSelections {
				if todo.Count != 3 || todo.DueOn != "" || todo.Overdue {
					t.Fatalf("todo = %+v", todo)
				}
				return todo.Decisions
			}
		}
		t.Fatal("no selections todo")
		return nil
	}
	floor := store.OpenDecision{Location: "臥室", Item: "木地板", By: "2027-01-02"}
	if got := decisions(); !slices.Equal(got, []store.OpenDecision{floor, {Location: "客浴", Item: "地磚", By: "2027-01-10"}}) {
		t.Fatalf("decisions = %+v", got)
	}
	sc.moveCrew(tiler, "2027-01-20", "2027-01-22")
	if got := decisions(); got[0] != floor || got[1].ChangedFrom != "" {
		t.Fatalf("a day the progress page only counted was taken as seen: %+v", got)
	}
	sc.moveCrew(tiler, "2027-01-27", "2027-01-29")
	sc.anonymous().shareView(sc.link)
	sc.moveCrew(tiler, "2027-01-18", "2027-01-20")
	if got := decisions(); !slices.Equal(got, []store.OpenDecision{{Location: "客浴", Item: "地磚", By: "2027-01-01", ChangedFrom: "2027-01-10"}, floor}) {
		t.Fatalf("after the crew moved = %+v", got)
	}
	for _, token := range []string{progress, sc.link} {
		body := string(sc.anonymous().rawGet("/api/share/" + token))
		for _, hidden := range []string{"ruleDay", "leadDays", "crewStartsOn\":\"2027", "selectionDecisions"} {
			if strings.Contains(body, hidden) {
				t.Errorf("share link shows %s", hidden)
			}
		}
	}
}

func TestDecideDayBringsTheSelectionReminderForward(t *testing.T) {
	t.Parallel()
	sc, _ := newDecidingCase(t)
	sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"})
	at := func(day time.Time) store.CaseSummary {
		*sc.clock = day
		sc.login()
		listed := sc.listedCases()[sc.caseID]
		if detail := sc.caseSummary(); fmt.Sprint(detail.SelectionDecisions, detail.SelectionRemindsDue) != fmt.Sprint(listed.SelectionDecisions, listed.SelectionRemindsDue) {
			t.Fatalf("detail %+v, list %+v", detail, listed)
		}
		return listed
	}
	if got := at(time.Date(2027, 1, 7, 2, 0, 0, 0, time.UTC)); got.SelectionRemindsDue != 0 || got.SelectionDecisions != nil {
		t.Fatalf("a link that was not sent = %+v", got)
	}
	*sc.clock = time.Date(2027, 1, 6, 1, 0, 0, 0, time.UTC)
	sc.markShareSent(sc.link)
	if got := at(time.Date(2027, 1, 6, 2, 0, 0, 0, time.UTC)); got.SelectionRemindsDue != 0 || len(got.SelectionDecisions) != 1 {
		t.Fatalf("four days before = %+v", got)
	}
	if got := at(time.Date(2027, 1, 7, 2, 0, 0, 0, time.UTC)); got.SelectionRemindsDue != 1 || got.ClientRemindsDue != 1 || got.OverdueClientTodos != 0 ||
		!slices.Equal(got.SelectionDecisions, []store.OpenDecision{{Location: "客浴", Item: "地磚", By: "2027-01-10"}}) {
		t.Fatalf("three days before = %+v", got)
	}
	sc.remindSelections(sc.caseID, http.StatusOK)
	if got := at(time.Date(2027, 1, 9, 2, 0, 0, 0, time.UTC)); got.SelectionRemindsDue != 0 {
		t.Fatalf("two days after reminding = %+v", got)
	}
	if got := at(time.Date(2027, 1, 11, 2, 0, 0, 0, time.UTC)); got.SelectionRemindsDue != 1 || got.OverdueClientTodos != 0 {
		t.Fatalf("after the day passed = %+v", got)
	}
}

func (sc selectionCase) previewDecision(query url.Values) store.SelectionDecision {
	sc.t.Helper()
	var decision store.SelectionDecision
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-decision?%s", sc.caseID, query.Encode()), nil, http.StatusOK, &decision)
	return decision
}

func planned(location, item, spec, trade, leadDays string) url.Values {
	return url.Values{"location": {location}, "item": {item}, "spec": {spec}, "trade": {trade}, "leadDays": {leadDays}}
}

func TestPreviewOfANewSelectionMatchesWhatIsSaved(t *testing.T) {
	t.Parallel()
	sc, tiler := newDecidingCase(t)
	days := func(days int) *int { return &days }
	for name, test := range map[string]struct {
		spec     string
		leadDays *int
		want     string
	}{
		"library lead time":              {spec: "霧面灰", want: "2027-01-10"},
		"library lead time wins":         {spec: "霧面灰", leadDays: days(28), want: "2027-01-10"},
		"nobody knows the lead time":     {spec: "進口花磚", want: ""},
		"designer says it is in stock":   {spec: "進口花磚", leadDays: days(0), want: "2027-01-24"},
		"designer says it takes a month": {spec: "進口花磚", leadDays: days(28), want: "2026-12-27"},
	} {
		asked := ""
		if test.leadDays != nil {
			asked = strconv.Itoa(*test.leadDays)
		}
		preview := sc.previewDecision(planned(name, "地磚", test.spec, "泥作", asked))
		var saved store.Selection
		sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", sc.caseID),
			store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: name, Item: "地磚", Spec: test.spec, Trade: "泥作"}, LeadDays: test.leadDays}, http.StatusCreated, &saved)
		if got := sc.decisionOf(saved.ID); preview.By != test.want || preview.CrewStartsOn != "2027-01-27" || got != preview {
			t.Errorf("%s: preview %+v, saved %+v, want %s", name, preview, got, test.want)
		}
	}
	sc.moveCrew(tiler, "2027-01-28", "2027-01-30")
	if got := sc.previewDecision(planned("designer says it is in stock", "地磚", "另一款", "泥作", "")).By; got != "2027-01-25" {
		t.Fatalf("another option after the crew moved = %s", got)
	}
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-decision?item=x&leadDays=soon", sc.caseID), nil, http.StatusBadRequest, nil)
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-decision?item=x&leadDays=-1", sc.caseID), nil, http.StatusBadRequest, nil)
	sc.do(http.MethodGet, "/api/cases/999999/selection-decision?item=x", nil, http.StatusNotFound, nil)
	sc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selection-decision?item=x", sc.caseID), nil, http.StatusUnauthorized, nil)
}

func TestDesignerSeesTheLeadTimeOfEachOption(t *testing.T) {
	t.Parallel()
	sc, _ := newDecidingCase(t)
	days := func(days int) *int { return &days }
	want := map[string]string{"霧面灰": "14", "進口花磚": "none", "庫存磚": "0"}
	for spec, leadDays := range map[string]*int{"霧面灰": nil, "進口花磚": nil, "庫存磚": days(0)} {
		sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", sc.caseID),
			store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: "客浴", Item: "地磚", Spec: spec, Trade: "泥作"}, LeadDays: leadDays}, http.StatusCreated, nil)
	}
	var listed []store.Selection
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selections", sc.caseID), nil, http.StatusOK, &listed)
	got := map[string]string{}
	for _, selection := range listed {
		got[selection.Spec] = "none"
		if selection.LeadDays != nil {
			got[selection.Spec] = strconv.Itoa(*selection.LeadDays)
		}
	}
	if !maps.Equal(got, want) {
		t.Fatalf("lead times = %v, want %v", got, want)
	}
}

func TestNewSelectionCarriesTheDayTheDesignerChose(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	first := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "鏡櫃", Spec: "白"})
	path := fmt.Sprintf("/api/cases/%d/selections", sc.caseID)
	input := store.NewSelectionInput{SelectionInput: store.SelectionInput{Location: "客浴", Item: "鏡櫃", Spec: "黑"}, DecideBy: onDay("2026-12-30")}
	sc.do(http.MethodPost, path, input, http.StatusCreated, nil)
	if got := sc.decisionOf(first.ID); got.By != "2026-12-30" || got.Source != store.DecideByDesigner {
		t.Fatalf("the other option = %+v", got)
	}
	if got := sc.previewDecision(planned("客浴", "鏡櫃", "灰", "", "")); got.By != "2026-12-30" {
		t.Fatalf("a third option is shown %+v", got)
	}
	input.DecideBy = onDay("下週")
	sc.do(http.MethodPost, path, input, http.StatusBadRequest, nil)
	tooLong := 366
	input.DecideBy, input.LeadDays = nil, &tooLong
	sc.do(http.MethodPost, path, input, http.StatusBadRequest, nil)
}

func TestLeadTimeOfASelectionAlsoGivesItsOrderDay(t *testing.T) {
	t.Parallel()
	sc, _ := newDecidingCase(t)
	inStock := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "門檻", Spec: "人造石", Trade: "泥作"})
	twoWeeks := sc.addSelection(sc.caseID, store.SelectionInput{Location: "主浴", Item: "門檻", Spec: "大理石", Trade: "泥作"})
	for id, days := range map[int64]int{inStock.ID: 0, twoWeeks.ID: 14} {
		sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/decide-by", id), store.SelectionDecideByInput{LeadDays: &days}, http.StatusNoContent, nil)
	}
	if got, want := []string{sc.decisionOf(inStock.ID).By, sc.decisionOf(twoWeeks.ID).By}, []string{"2027-01-24", "2027-01-10"}; !slices.Equal(got, want) {
		t.Fatalf("decide days = %v, want %v", got, want)
	}
	sc.setDecideBy(twoWeeks.ID, nil, http.StatusNoContent)
	sc.confirmSelections(sc.caseID, inStock.ID, twoWeeks.ID)
	listed := sc.selectionOrders().ToOrder
	if len(listed) != 2 || listed[0].OrderBy != "2027-01-13" || listed[0].LeadDays != 14 || listed[0].InStock || listed[1].OrderBy != "2027-01-27" || !listed[1].InStock {
		t.Fatalf("to order = %+v", listed)
	}
	sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/lead-days", inStock.ID), store.SelectionLeadDaysInput{LeadDays: 7}, http.StatusOK, nil)
	if got := sc.selectionOrders().ToOrder[1]; got.OrderBy != "2027-01-20" || got.InStock {
		t.Fatalf("after the library learned the lead time = %+v", got)
	}
}
