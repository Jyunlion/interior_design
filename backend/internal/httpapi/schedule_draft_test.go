package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseBuiltBy(name string, tradeAmount int64, visits ...store.CrewAssignmentInput) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name}, http.StatusCreated, &c)
	tc.confirmedQuoteVersion(c.ID, item("泥作", "貼磚", "式", 1000, tradeAmount))
	for _, visit := range visits {
		var booked store.CrewAssignment
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), visit, http.StatusCreated, &booked)
		tc.finishVisit(booked.ID)
	}
	if err := tc.store.SetConstructionFinished(tc.t.Context(), c.ID, store.ConstructionFinishedInput{Finished: true}); err != nil {
		tc.t.Fatal(err)
	}
	return c.ID
}

func (tc *testClient) finishVisit(id int64) {
	tc.t.Helper()
	link := tc.assignmentLink(id)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link+"/done", map[string]any{"name": "師傅", "note": "", "photoIds": []int64{}, "unfinishedItemKeys": []string{}, "handoffNote": "", "handoffPhotoIds": []int64{}, "photosMissingReason": ""}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", id), map[string]any{"confirmed": true}, http.StatusOK, nil)
}

func (tc *testClient) draftOf(caseID int64) string {
	tc.t.Helper()
	var draft store.ScheduleDraft
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule-draft", caseID), nil, http.StatusOK, &draft)
	lines := []string{}
	for _, trade := range draft.Trades {
		crews := []string{}
		for _, crew := range trade.Crews {
			crews = append(crews, fmt.Sprintf("%s/%s/%d", crew.Name, crew.Phone, crew.Cases))
		}
		lines = append(lines, fmt.Sprintf("%s %d天 %d案 %s", trade.Trade, trade.Days, trade.PastWorks, strings.Join(crews, ",")))
	}
	return strings.Join(lines, "\n")
}

func TestScheduleDraftFollowsTheQuoteAndLearnsFromFinishedCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿土師傅", Aliases: []string{"阿土"}, Trades: []string{"泥作"}, Phone: "0911-000-111"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}, Phone: "0922-000-222"}, http.StatusCreated, nil)
	tc.caseBuiltBy("過去一", 100_000,
		store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-02", EndsOn: "2026-11-06"},
		store.CrewAssignmentInput{Trade: "泥作工程", CrewName: "阿土", StartsOn: "2026-11-09", EndsOn: "2026-11-10"})
	tc.caseBuiltBy("過去二", 120_000, store.CrewAssignmentInput{Trade: "泥作", CrewName: "老陳", StartsOn: "2026-11-02", EndsOn: "2026-11-10"})

	caseID := tc.caseWithConfirmedQuote(120_000)
	if got, want := tc.draftOf(caseID), "水電 5天 0案 阿明/0922-000-222/0"; got != want {
		t.Fatalf("draft = %q, want %q", got, want)
	}
	tc.confirmedQuoteVersion(caseID,
		item("清潔", "細清", "式", 1000, 11_760), item("泥作", "貼磚", "式", 1000, 110_000), item("設計", "設計費", "式", 1000, 50_000),
		item("水電", "配線", "式", 1000, 120_000))
	want := strings.Join([]string{"水電 5天 0案 阿明/0922-000-222/0", "泥作 8天 2案 阿土師傅/0911-000-111/1,老陳//1", "清潔 1天 0案 "}, "\n")
	if got := tc.draftOf(caseID); got != want {
		t.Fatalf("draft = %q, want %q", got, want)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "水電工程", StartsOn: "2026-12-14"}, http.StatusCreated, nil)
	if got := tc.draftOf(caseID); strings.Contains(got, "水電") || !strings.HasPrefix(got, "泥作") {
		t.Fatalf("draft of a partly booked case = %q", got)
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule-draft", caseID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/9999/schedule-draft", nil, http.StatusNotFound, nil)
}

func TestScheduleDraftIsCreatedAtOnceAndDeletedAtOnceUntilACrewKnows(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(120_000)
	tc.confirmedQuoteVersion(caseID, item("水電", "配線", "式", 1000, 120_000), item("泥作", "貼磚", "式", 1000, 110_000))
	path := fmt.Sprintf("/api/cases/%d/schedule-draft", caseID)
	input := store.ScheduleDraftInput{Visits: []store.CrewAssignmentInput{
		{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-18", Standards: []string{"先放樣"}},
		{Trade: "泥作", StartsOn: "2026-12-19", EndsOn: "2026-12-28"},
	}}
	schedule := func() []store.CrewAssignment {
		var visits []store.CrewAssignment
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &visits)
		return visits
	}
	tc.do(http.MethodPost, path, store.ScheduleDraftInput{}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.ScheduleDraftInput{Visits: append(input.Visits, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-29"})}, http.StatusConflict, nil)
	if visits := schedule(); len(visits) != 0 {
		t.Fatalf("a refused draft left %+v", visits)
	}
	var created store.ScheduleDraftResult
	tc.do(http.MethodPost, path, input, http.StatusCreated, &created)
	tc.do(http.MethodPost, path, input, http.StatusConflict, nil)
	visits := schedule()
	if len(visits) != 2 || created.Visits != 2 || visits[0].DraftKey != created.Key || visits[1].DraftKey != created.Key || len(visits[0].Standards) != 1 {
		t.Fatalf("created %+v, schedule %+v", created, visits)
	}
	tc.do(http.MethodDelete, path+"/"+created.Key, nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, path+"/"+created.Key, nil, http.StatusNotFound, nil)
	if visits := schedule(); len(visits) != 0 {
		t.Fatalf("after deleting: %+v", visits)
	}

	tc.do(http.MethodPost, path, input, http.StatusCreated, &created)
	tc.assignmentLink(schedule()[0].ID)
	if visits := schedule(); visits[0].DraftKey != "" || visits[1].DraftKey != "" {
		t.Fatalf("a draft whose crew has a link can still be deleted: %+v", visits)
	}
	tc.do(http.MethodDelete, path+"/"+created.Key, nil, http.StatusConflict, nil)
}

func TestSignedCasesWithoutAScheduleAreOnTheBoard(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	signed := tc.caseWithConfirmedQuote(100_000)
	sites := func() []store.ScheduleSite {
		var list []store.ScheduleSite
		tc.do(http.MethodGet, "/api/schedule/sites?from=2026-12-10&to=2027-01-06", nil, http.StatusOK, &list)
		return list
	}
	if list := sites(); len(list) != 1 || list[0].CaseID != signed || !list[0].Unbooked {
		t.Fatalf("sites = %+v", list)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", signed), store.CrewAssignmentInput{Trade: "水電", StartsOn: "2027-03-01"}, http.StatusCreated, nil)
	if list := sites(); len(list) != 1 || list[0].Unbooked {
		t.Fatalf("booked sites = %+v", list)
	}
}

func TestChangingOneVisitsDateCanBeUndone(t *testing.T) {
	t.Parallel()
	f := newShiftFixture(t)
	f.crewConfirms(f.wood, "阿華")
	var progress shareLinkResponse
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", f.caseID), nil, http.StatusOK, &progress)
	move := func(crewName, startsOn, endsOn string) string {
		var saved crewVisitSaved
		f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.wood), store.CrewAssignmentInput{Trade: "木作", CrewName: crewName, StartsOn: startsOn, EndsOn: endsOn}, http.StatusOK, &saved)
		return saved.UndoKey
	}
	if key := move("阿華", "2026-12-10", "2026-12-12"); key != "" {
		t.Fatalf("nothing moved but an undo is offered: %s", key)
	}
	key := move("阿華", "2026-12-11", "2026-12-14")
	if visit := f.visit(f.wood); key == "" || visit.ConfirmedAt != nil {
		t.Fatalf("key %q, visit %+v", key, visit)
	}
	if got := f.tc.anonymous().shareView(progress.Token).Progress.ShiftedOn; got != "" {
		t.Fatalf("one moved visit is told as a shift: %q", got)
	}
	f.undo(key, http.StatusNoContent)
	if visit := f.visit(f.wood); f.dates() != bookedDates || visit.ConfirmedBy != "阿華" || visit.DateChange != nil {
		t.Fatalf("after undoing: %s %+v", f.dates(), visit)
	}
	f.undo(key, http.StatusConflict)
	key = move("阿華", "2026-12-11", "2026-12-14")
	move("阿華", "2026-12-12", "2026-12-15")
	f.undo(key, http.StatusConflict)
	if key := move("換人", "2026-12-14", "2026-12-15"); key != "" {
		t.Fatal("an undo is offered although another crew took over")
	}
}
