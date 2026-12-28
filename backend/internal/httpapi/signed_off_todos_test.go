package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSigningTheAcceptanceEndsThePendingDecisions(t *testing.T) {
	t.Parallel()
	f := newDefectReportFixture(t)
	tc, caseID := f.tc, f.caseID
	progress := tc.progressToken(caseID)
	add := func(path string, input any) {
		t.Helper()
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/%s", caseID, path), input, http.StatusCreated, nil)
	}
	add("selections", store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "霧面灰"})
	add("todos", map[string]any{"title": "帶身分證影本", "forClient": true})
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	tc.do(http.MethodPost, "/api/share-links/"+link.Token+"/sent", nil, http.StatusNoContent, nil)
	tc.do(http.MethodPost, "/api/share-links/"+f.token+"/sent", nil, http.StatusNoContent, nil)
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), map[string]any{"heldOn": "2026-12-01", "title": "廚房討論", "body": "改 L 型"}, http.StatusCreated, &note)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, nil)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "追加插座", "items": []map[string]any{item("水電", "插座", "個", 2000, 1500)}}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, nil)
	*tc.clock = tc.clock.AddDate(0, 0, 5)

	expect := func(when string, client, designer, neverConfirmed []clientTodoKind) {
		t.Helper()
		if got := clientTodoKinds(tc.progressTodos(progress)); !slices.Equal(got, client) {
			t.Fatalf("%s the client is asked for %v, want %v", when, got, client)
		}
		var todos []designerClientTodo
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
		var kinds []clientTodoKind
		for _, todo := range todos {
			kinds = append(kinds, todo.Kind)
		}
		if home := tc.listedCases()[caseID]; !slices.Equal(kinds, designer) || home.ClientTodos != len(designer) {
			t.Fatalf("%s the designer waits for %v and home counts %d, want %v", when, kinds, home.ClientTodos, designer)
		}
		var detail struct {
			NeverConfirmed []clientTodo `json:"neverConfirmed"`
		}
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
		if got := clientTodoKinds(detail.NeverConfirmed); !slices.Equal(got, neverConfirmed) {
			t.Fatalf("%s never confirmed: %v, want %v", when, got, neverConfirmed)
		}
	}
	before := []clientTodoKind{todoChangeOrder, todoSelections, todoMeeting, todoAcceptance, todoTask}
	expect("before the signature", before, before, nil)
	if tc.listedCases()[caseID].SelectionRemindsDue != 1 {
		t.Fatal("home chases the overdue selection before the signature")
	}

	f.sign(http.StatusOK)
	left := []clientTodoKind{todoChangeOrder, todoTask}
	expect("after the signature", append(slices.Clone(left), todoFeedback), left, []clientTodoKind{todoSelections, todoMeeting})
	if home := tc.listedCases()[caseID]; home.SelectionRemindsDue != 0 || home.ClientRemindsDue != 0 || len(home.SelectionDecisions) != 0 {
		t.Fatalf("home still chases the client: %+v", home)
	}
	if body := tc.read("/api/share/" + progress); strings.Contains(body, "neverConfirmed") {
		t.Fatal("the client page carries the designer's list")
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance/cancel", caseID), store.CancelAcceptanceInput{Reason: "簽錯案件"}, http.StatusOK, nil)
	expect("after cancelling", []clientTodoKind{todoChangeOrder, todoSelections, todoMeeting, todoTask}, []clientTodoKind{todoChangeOrder, todoSelections, todoMeeting, todoTask}, nil)
}

func TestAnswersToClientReportsAreToldOnce(t *testing.T) {
	t.Parallel()
	f := newDefectReportFixture(t)
	for _, what := range []string{"門關不緊", "木紋不平", "矽利康沒打好"} {
		f.report(store.DefectReportInput{Description: what}, http.StatusCreated)
	}
	untold := func() []int64 {
		t.Helper()
		var ids []int64
		for _, report := range f.tc.defectReports(f.caseID) {
			if report.Untold {
				ids = append(ids, report.ID)
			}
		}
		return ids
	}
	told := func(tc *testClient, caseID int64, status int, ids ...int64) {
		t.Helper()
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/defect-reports/told", caseID), store.DefectAnswersToldInput{IDs: ids}, status, nil)
	}
	reports := f.tc.defectReports(f.caseID)
	door, grain, silicone := reports[0].ID, reports[1].ID, reports[2].ID
	if got := untold(); got != nil {
		t.Fatalf("nothing is answered yet: %v", got)
	}
	f.accept(http.StatusOK, store.DefectAcceptInput{ID: door, Description: "門關不緊", Trade: "木作"})
	decline := func(id int64) {
		t.Helper()
		f.tc.do(http.MethodPost, fmt.Sprintf("/api/defect-reports/%d/decline", id), store.DefectDeclineInput{Reply: "木紋本來就這樣"}, http.StatusNoContent, nil)
	}
	decline(grain)
	if got := untold(); !slices.Equal(got, []int64{door, grain}) {
		t.Fatalf("answers waiting to be told: %v", got)
	}
	var record acceptanceRecord
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/acceptance", f.caseID), nil, http.StatusOK, &record)
	if record.Token != f.token {
		t.Fatalf("the message links to %q, want the client's acceptance link", record.Token)
	}
	decline(silicone)
	told(f.client, f.caseID, http.StatusUnauthorized, door)
	told(f.tc, f.tc.newCase("別的案件"), http.StatusNoContent, door)
	told(f.tc, f.caseID, http.StatusNoContent, door, grain)
	if got := untold(); !slices.Equal(got, []int64{silicone}) {
		t.Fatalf("an answer given after the message was written still waits: %v", got)
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/defect-reports/%d/reopen", silicone), nil, http.StatusNoContent, nil)
	if got := untold(); got != nil {
		t.Fatalf("a withdrawn answer has nothing to tell: %v", got)
	}
}
