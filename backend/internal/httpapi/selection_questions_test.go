package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type selectionQuestionFixture struct {
	tc     *testClient
	client *testClient
	caseID int64
	token  string
}

func newSelectionQuestions(t *testing.T) selectionQuestionFixture {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("選之前先問")
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	return selectionQuestionFixture{tc: tc, client: tc.anonymous(), caseID: caseID, token: link.Token}
}

func (f selectionQuestionFixture) ask(selectionID int64, name, text string, want int) shareView {
	f.tc.t.Helper()
	var view shareView
	f.client.do(http.MethodPost, "/api/share/"+f.token+"/requests", store.ClientRequestInput{Name: name, Description: text, SelectionID: selectionID}, want, &view)
	return view
}

func (f selectionQuestionFixture) requests() []store.ClientRequest {
	f.tc.t.Helper()
	var requests []store.ClientRequest
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", f.caseID), nil, http.StatusOK, &requests)
	return requests
}

func TestClientAsksAboutASelectionBeforeChoosing(t *testing.T) {
	t.Parallel()
	f := newSelectionQuestions(t)
	tc := f.tc
	floor := tc.addSelection(f.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "白橡木"})

	if view := f.client.shareView(f.token); view.Questions == nil || !view.Questions.CanAsk || len(view.Questions.Items) != 0 {
		t.Fatalf("questions before asking = %+v", view.Questions)
	}
	f.ask(floor.ID, "王太太", "會不會滑？", http.StatusCreated)
	view := f.ask(floor.ID, "王先生", "地暖可以用嗎？", http.StatusCreated)
	if items := view.Questions.Items; len(items) != 2 || items[0].Requester != "王先生" || items[1].Requester != "王太太" || items[0].SourceID != floor.ID || items[0].Location != "主臥・地板" || items[0].SourceToken != "" {
		t.Fatalf("both family members see both questions: %+v", items)
	}
	if view.Selections[0].Status != store.SelectionDraft {
		t.Fatalf("asking does not choose: %+v", view.Selections[0])
	}

	summary := tc.caseSummary(f.caseID)
	if summary.OpenClientRequests != 2 || summary.OpenSelectionQuestions != 2 {
		t.Errorf("open questions = %d, about selections %d", summary.OpenClientRequests, summary.OpenSelectionQuestions)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 2 || activity[0].Kind != store.ActivityClientRequest || activity[0].Title != "選材的問題：主臥・地板" || activity[0].Handled {
		t.Errorf("latest replies = %+v", activity)
	}

	asked := f.requests()[1]
	if asked.Description != "會不會滑？" || asked.SourceKind != store.ShareSelections || asked.SourceToken != f.token {
		t.Fatalf("designer sees %+v", asked)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/convert", asked.ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", asked.ID), store.ClientRequestReplyInput{Reply: "霧面的，不滑"}, http.StatusOK, nil)
	answered := f.client.shareView(f.token).Questions.Items[1]
	if answered.Status != store.ClientRequestDeclined || answered.Reply != "霧面的，不滑" {
		t.Errorf("client sees the answer in the same place: %+v", answered)
	}
	if got := tc.caseSummary(f.caseID).OpenSelectionQuestions; got != 1 {
		t.Errorf("still open = %d", got)
	}
}

func TestASelectionQuestionOutlivesItsSelection(t *testing.T) {
	t.Parallel()
	f := newSelectionQuestions(t)
	tc := f.tc
	floor := tc.addSelection(f.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "白橡木"})
	tile := tc.addSelection(f.caseID, store.SelectionInput{Location: strings.Repeat("長", 60), Item: "壁磚", Spec: "亮面白"})
	f.ask(floor.ID, "王太太", "會不會滑？", http.StatusCreated)
	f.ask(tile.ID, "王太太", "縫好清嗎？", http.StatusCreated)

	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", floor.ID), store.SelectionInput{Location: "主臥", Item: "木地板", Spec: "胡桃木"}, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", tile.ID), nil, http.StatusNoContent, nil)
	items := f.client.shareView(f.token).Questions.Items
	if len(items) != 2 || items[1].SourceID != floor.ID || items[1].Location != "主臥・地板" || len([]rune(items[0].Location)) != 50 {
		t.Fatalf("questions after the changes = %+v", items)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", items[0].ID), store.ClientRequestReplyInput{Reply: "改用大片磚了"}, http.StatusOK, nil)
	if got := f.client.shareView(f.token).Questions.Items[0].Reply; got != "改用大片磚了" {
		t.Errorf("reply about a deleted selection = %q", got)
	}
}

func TestOnlySelectionsStillOpenTakeQuestions(t *testing.T) {
	t.Parallel()
	f := newSelectionQuestions(t)
	tc := f.tc
	floor := tc.addSelection(f.caseID, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "白橡木"})
	otherCase := tc.addSelection(tc.newCase("別人家"), store.SelectionInput{Item: "地板", Spec: "白橡木"})
	f.ask(otherCase.ID, "王太太", "會不會滑？", http.StatusConflict)
	f.ask(0, "王太太", "會不會滑？", http.StatusConflict)
	f.ask(floor.ID, "", "會不會滑？", http.StatusBadRequest)
	f.ask(floor.ID, "王太太", " ", http.StatusBadRequest)
	f.ask(floor.ID, "王太太", strings.Repeat("長", 501), http.StatusBadRequest)

	tc.confirmSelections(f.caseID, floor.ID)
	f.ask(floor.ID, "王太太", "會不會滑？", http.StatusConflict)
	if view := f.client.shareView(f.token); view.Selections[0].Status != store.SelectionConfirmed || len(view.Questions.Items) != 0 {
		t.Errorf("a decided selection stays decided: %+v", view.Selections[0])
	}

	open := tc.addSelection(f.caseID, store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "亮面白"})
	for i := range 20 {
		f.ask(open.ID, "王太太", fmt.Sprintf("第 %d 個問題", i+1), http.StatusCreated)
	}
	f.ask(open.ID, "王太太", "再一個", http.StatusConflict)
	tc.acceptCase(f.caseID)
	if view := f.client.shareView(f.token); view.Questions.CanAsk {
		t.Error("after acceptance the link takes no more questions")
	}
}
