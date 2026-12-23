package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestWorkStandardsDefaultReplaceAndReset(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/work-standards", nil, http.StatusUnauthorized, nil)
	tc.login()
	var lists []store.WorkStandardList
	tc.do(http.MethodGet, "/api/work-standards", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultWorkStandards) {
		t.Fatalf("default lists = %+v", lists)
	}
	tc.do(http.MethodPut, "/api/work-standards", workStandardsRequest{Lists: lists}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/work-standards", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: " 鋁窗 ", Lines: []string{" 窗框  打滿 ", "窗框 打滿", ""}}}}, http.StatusOK, &lists)
	if len(lists) != 1 || lists[0].Trade != "鋁窗" || !slices.Equal(lists[0].Lines, []string{"窗框 打滿"}) {
		t.Fatalf("saved lists = %+v", lists)
	}
	for _, bad := range [][]store.WorkStandardListInput{
		{{Trade: " ", Lines: []string{"留縫"}}},
		{{Trade: "水電", Lines: []string{" "}}},
		{{Trade: "水電", Lines: []string{strings.Repeat("長", 61)}}},
		{{Trade: "泥作", Lines: []string{"留縫"}}, {Trade: "泥水師傅", Lines: []string{"排磚"}}},
	} {
		tc.do(http.MethodPut, "/api/work-standards", workStandardsRequest{Lists: bad}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodDelete, "/api/work-standards", nil, http.StatusOK, &lists)
	if len(lists) != len(store.DefaultWorkStandards) {
		t.Fatalf("reset lists = %+v", lists)
	}
}

func TestCrewSeesTheStandardsSavedOnTheVisit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	visit := store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿磚", StartsOn: "2027-03-01", EndsOn: "2027-03-03", Note: "先做主臥", Standards: []string{"留縫 2 mm", " 先排磚 ", "先排磚"}}
	id := tc.assign(caseID, visit)
	path := fmt.Sprintf("/api/schedule/%d", id)
	token := tc.assignmentLink(id)
	confirm := func() {
		t.Helper()
		seen := crew.shareView(token).Fingerprint
		crew.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]any{"name": "阿磚", "seen": []string{seen}}, http.StatusOK, nil)
	}
	update := func(edit func(*store.CrewAssignmentInput)) {
		t.Helper()
		edit(&visit)
		tc.do(http.MethodPut, path, visit, http.StatusOK, nil)
	}
	expect := func(step string, want ...store.CrewStandard) {
		t.Helper()
		view := crew.shareView(token).Crew
		if !slices.Equal(view.Standards, want) || view.Note != "先做主臥" {
			t.Fatalf("%s: standards = %+v, note = %q, want %+v", step, view.Standards, view.Note, want)
		}
	}
	gap, layout, corner := store.CrewStandard{Text: "留縫 2 mm"}, store.CrewStandard{Text: "先排磚"}, store.CrewStandard{Text: "轉角收邊先問我"}
	cornerNew := store.CrewStandard{Text: corner.Text, New: true}

	acknowledge := func() {
		t.Helper()
		changes := crew.shareView(token).Crew.ContentUpdate
		if changes == nil {
			t.Fatal("nothing to acknowledge")
		}
		crew.do(http.MethodPost, "/api/share/"+token+"/changes-seen", crewChangesSeenRequest{Seen: changes.Seen}, http.StatusOK, nil)
	}

	tc.shareView(token)
	update(func(input *store.CrewAssignmentInput) { input.Standards = []string{layout.Text, corner.Text} })
	update(func(input *store.CrewAssignmentInput) { input.Standards = []string{gap.Text, layout.Text} })
	expect("changed before the crew ever opened the link", gap, layout)
	tc.do(http.MethodPut, "/api/work-standards", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: "磁磚", Lines: []string{"留縫 3 mm"}}}}, http.StatusOK, nil)
	expect("studio list edited later", gap, layout)
	confirm()

	update(func(input *store.CrewAssignmentInput) { input.Standards = []string{layout.Text, corner.Text} })
	expect("edited after the crew looked", layout, cornerNew)
	update(func(input *store.CrewAssignmentInput) { input.Standards = nil })
	expect("saved without touching the standards", layout, cornerNew)
	update(func(input *store.CrewAssignmentInput) { input.StartsOn, input.EndsOn = "2027-03-08", "2027-03-10" })
	confirm()
	expect("confirming the date does not count as reading the list", layout, cornerNew)
	acknowledge()
	expect("acknowledged", layout, corner)

	update(func(input *store.CrewAssignmentInput) {
		input.CrewName, input.StartsOn, input.EndsOn, input.Standards = "阿泥", "2027-03-15", "2027-03-16", []string{layout.Text, gap.Text}
	})
	token = tc.assignmentLink(id)
	expect("another crew takes over", layout, gap)
	update(func(input *store.CrewAssignmentInput) { input.Standards = []string{} })
	expect("all removed")

	for i := range 21 {
		visit.Standards = append(visit.Standards, fmt.Sprintf("第 %d 條", i))
	}
	tc.do(http.MethodPut, path, visit, http.StatusBadRequest, nil)
}

func TestCaseExportKeepsTheStandardsOfEachVisit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "磁磚", StartsOn: "2027-03-01", Standards: []string{"留縫 2 mm"}})
	var export struct {
		Schedule []store.CrewAssignment `json:"schedule"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Schedule) != 1 || !slices.Equal(export.Schedule[0].Standards, []string{"留縫 2 mm"}) {
		t.Fatalf("exported schedule = %+v", export.Schedule)
	}
}
