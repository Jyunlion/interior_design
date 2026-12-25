package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func stageAssignment(trade, startsOn, endsOn string, confirmed bool) store.CrewAssignment {
	assignment := store.CrewAssignment{CrewAssignmentInput: store.CrewAssignmentInput{Trade: trade, CrewName: "王師傅", StartsOn: startsOn, EndsOn: endsOn}}
	if confirmed {
		assignment = reportedAssignment(trade, startsOn, endsOn)
		assignment.DoneConfirmedAt = assignment.DoneAt
	}
	return assignment
}

func reportedAssignment(trade, startsOn, endsOn string) store.CrewAssignment {
	assignment := stageAssignment(trade, startsOn, endsOn, false)
	at := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)
	assignment.DoneAt = &at
	return assignment
}

func stageLine(stage *shareStage) string {
	if stage == nil {
		return "nil"
	}
	trades := func(items []shareScheduleItem) string {
		names := []string{}
		for _, item := range items {
			names = append(names, item.Trade+" "+item.StartsOn+"~"+item.EndsOn)
		}
		return strings.Join(names, ",")
	}
	line := fmt.Sprintf("%s start=%s first=%s current=[%s] next=[%s]", stage.Phase, stage.StartsOn, stage.FirstEntryOn, trades(stage.Current), trades(stage.Next))
	if len(stage.Checking) > 0 {
		line += " checking=" + strings.Join(stage.Checking, ",")
	}
	if stage.Percent != nil {
		line += fmt.Sprintf(" %d%%", *stage.Percent)
	}
	return line
}

func TestProgressStageRules(t *testing.T) {
	t.Parallel()
	accepted := time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC)
	plan := []store.CrewAssignment{
		stageAssignment("拆除", "2026-12-10", "2026-12-13", true),
		stageAssignment("水電", "2026-12-16", "2026-12-18", false),
		stageAssignment("泥作", "2026-12-19", "2026-12-22", false),
		stageAssignment("油漆", "2026-12-19", "2026-12-20", false),
	}
	cases := []struct {
		name        string
		c           store.Case
		assignments []store.CrewAssignment
		today       string
		want        string
		unscheduled []string
	}{
		{"no schedule and no start date hides the card", store.Case{}, nil, "2026-12-15", "nil", nil},
		{"no schedule uses the case start date", store.Case{CaseInput: store.CaseInput{StartOn: "2026-12-20"}}, nil, "2026-12-15", "not_started start=2026-12-20 first= current=[] next=[]", nil},
		{"no schedule after the start date hides the card", store.Case{CaseInput: store.CaseInput{StartOn: "2026-12-01"}}, nil, "2026-12-15", "nil", nil},
		{"before the first trade", store.Case{}, plan[1:], "2026-12-15", "not_started start= first=2026-12-16 current=[] next=[]", nil},
		{"planned start before the first trade keeps both dates", store.Case{CaseInput: store.CaseInput{StartOn: "2026-12-15"}}, plan[1:], "2026-12-12", "not_started start=2026-12-15 first=2026-12-16 current=[] next=[]", nil},
		{"planned start already passed keeps only the first trade", store.Case{CaseInput: store.CaseInput{StartOn: "2026-12-10"}}, plan[1:], "2026-12-12", "not_started start= first=2026-12-16 current=[] next=[]", nil},
		{"in progress with completed days and next trades on the same day", store.Case{}, plan, "2026-12-17", "working start= first= current=[水電 2026-12-16~2026-12-18] next=[泥作 2026-12-19~2026-12-22,油漆 2026-12-19~2026-12-20] 30%", nil},
		{"gap between trades", store.Case{}, plan, "2026-12-15", "working start= first= current=[] next=[水電 2026-12-16~2026-12-18] 30%", nil},
		{"overdue unreported trade stays in progress percent", store.Case{}, plan[:2], "2026-12-19", "working start= first= current=[] next=[] 57%", nil},
		{"a trade confirmed done early is not current", store.Case{}, []store.CrewAssignment{plan[0], stageAssignment("水電", "2026-12-16", "2026-12-18", true), plan[2]}, "2026-12-17", "working start= first= current=[] next=[泥作 2026-12-19~2026-12-22] 63%", nil},
		{"every trade confirmed done", store.Case{}, []store.CrewAssignment{plan[0]}, "2026-12-14", "finished start= first= current=[] next=[]", nil},
		{"a reported trade counts only after the designer confirms it", store.Case{}, []store.CrewAssignment{reportedAssignment("拆除", "2026-12-10", "2026-12-13"), plan[1]}, "2026-12-15", "working start= first= current=[] next=[水電 2026-12-16~2026-12-18] checking=拆除 0%", nil},
		{"every trade reported but one waits for the designer", store.Case{}, []store.CrewAssignment{plan[0], reportedAssignment("水電", "2026-12-14", "2026-12-15")}, "2026-12-16", "working start= first= current=[] next=[] checking=水電 66%", nil},
		{"accepted case", store.Case{AcceptedAt: &accepted}, plan, "2026-12-21", "accepted start= first= current=[] next=[]", nil},
		{"every scheduled trade confirmed done but the quote has more", store.Case{}, []store.CrewAssignment{plan[0]}, "2026-12-14", "unscheduled start= first= current=[] next=[]", []string{"泥作"}},
		{"no percent while part of the work has no date yet", store.Case{}, plan, "2026-12-17", "working start= first= current=[水電 2026-12-16~2026-12-18] next=[泥作 2026-12-19~2026-12-22,油漆 2026-12-19~2026-12-20]", []string{"木作"}},
		{"an accepted case stays accepted", store.Case{AcceptedAt: &accepted}, plan[:1], "2026-12-21", "accepted start= first= current=[] next=[]", []string{"泥作"}},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			if got := stageLine(progressStage(tt.c, tt.assignments, store.ConstructionScope{UnscheduledTrades: tt.unscheduled}, true, tt.today)); got != tt.want {
				t.Fatalf("stage = %s\nwant    %s", got, tt.want)
			}
		})
	}
}

func TestProgressStageHasNoPercentBeforeTheContractIsSigned(t *testing.T) {
	t.Parallel()
	assignments := []store.CrewAssignment{stageAssignment("拆除", "2026-12-10", "2026-12-13", true), stageAssignment("水電", "2026-12-16", "2026-12-18", false)}
	if got := stageLine(progressStage(store.Case{}, assignments, store.ConstructionScope{}, false, "2026-12-17")); got != "working start= first= current=[水電 2026-12-16~2026-12-18] next=[]" {
		t.Fatalf("stage = %s", got)
	}
}

func TestProgressLinkShowsStageWithoutCrewDetails(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 16, 17, 0, 0, 0, time.UTC)
	caseID := tc.newCase("林宅")
	var demolition store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "拆除", CrewName: "陳拆除", CrewPhone: "0933-222-111", StartsOn: "2026-12-14", EndsOn: "2026-12-15", Note: "STAGENOTECANARY",
	}, http.StatusCreated, &demolition)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "水電", CrewName: "王水電", CrewPhone: "0911-000-111", StartsOn: "2026-12-16", EndsOn: "2026-12-18",
	}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "泥作", CrewName: "李泥作", CrewPhone: "0922-000-111", StartsOn: "2026-12-19", EndsOn: "2026-12-21",
	}, http.StatusCreated, nil)
	var crewLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", demolition.ID), nil, http.StatusOK, &crewLink)
	tc.anonymous().do(http.MethodPost, "/api/share/"+crewLink.Token+"/done", map[string]any{"name": "陳拆除", "note": "STAGEDONECANARY"}, http.StatusOK, nil)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)

	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	var view struct {
		Progress struct {
			Stage *shareStage `json:"stage"`
		} `json:"progress"`
	}
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	if got := stageLine(view.Progress.Stage); got != "working start= first= current=[水電 2026-12-16~2026-12-18] next=[泥作 2026-12-19~2026-12-21] checking=拆除" {
		t.Fatalf("stage before signing = %s", got)
	}
	tc.confirmedQuoteVersion(caseID, item("水電", "配管", "式", 1000, 100000))
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", demolition.ID), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	want := "working start= first= current=[水電 2026-12-16~2026-12-18] next=[泥作 2026-12-19~2026-12-21] 25%"
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	view.Progress.Stage = nil
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	if got := stageLine(view.Progress.Stage); got != want {
		t.Fatalf("stage after signing = %s", got)
	}
	var detail caseDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	if got := stageLine(detail.Stage); got != want {
		t.Fatalf("the designer case page must use the same rule: %s", got)
	}
	for _, leak := range []string{"陳拆除", "王水電", "李泥作", "0933-222-111", "0911-000-111", "STAGENOTECANARY", "STAGEDONECANARY"} {
		if strings.Contains(string(raw), leak) {
			t.Errorf("progress share leaks %q", leak)
		}
	}

	tc.sayWorkIsDone(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	if view.Progress.Stage == nil || view.Progress.Stage.Phase != stageAccepted {
		t.Fatalf("accepted stage = %s", stageLine(view.Progress.Stage))
	}
}

func TestDesignerCaseShowsStageOnlyOnCasePage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 16, 17, 0, 0, 0, time.UTC)
	caseID := tc.newCase("林宅")
	var detail caseDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	if detail.Stage != nil {
		t.Fatalf("case without schedule or start date has stage %s", stageLine(detail.Stage))
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "水電", CrewName: "王水電", StartsOn: "2026-12-16", EndsOn: "2026-12-18",
	}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "泥作", CrewName: "李泥作", StartsOn: "2026-12-19", EndsOn: "2026-12-21",
	}, http.StatusCreated, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	if got := stageLine(detail.Stage); got != "working start= first= current=[水電 2026-12-16~2026-12-18] next=[泥作 2026-12-19~2026-12-21]" {
		t.Fatalf("designer stage = %s", got)
	}
	if detail.Name != "林宅" || detail.Summary.ClientTodos != 0 {
		t.Fatalf("case detail lost case fields: %+v", detail.CaseWithSummary)
	}

	var list []map[string]json.RawMessage
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &list)
	if len(list) != 1 {
		t.Fatalf("cases = %d", len(list))
	}
	if _, ok := list[0]["stage"]; ok {
		t.Fatal("case list should not compute stages")
	}
}
