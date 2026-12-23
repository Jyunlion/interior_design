package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) refusal(path string, body any) string {
	tc.t.Helper()
	return tc.refusalOf(http.MethodPost, path, body)
}

func (tc *testClient) refusalOf(method, path string, body any) string {
	tc.t.Helper()
	var refused struct {
		Message string `json:"message"`
	}
	tc.do(method, path, body, http.StatusConflict, &refused)
	return refused.Message
}

func TestAnyChangeAfterTheClientLookedRefusesThatItemOnly(t *testing.T) {
	t.Parallel()
	tile := store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "亮面白", Note: "錯縫", Trade: "泥作", PriceDelta: delta(500)}
	edited := func(change func(*store.SelectionInput)) func(selectionCase, store.Selection, store.SelectionInput) {
		return func(sc selectionCase, shown store.Selection, input store.SelectionInput) {
			change(&input)
			sc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", shown.ID), input, http.StatusOK, nil)
		}
	}
	for name, tt := range map[string]struct {
		change func(selectionCase, store.Selection, store.SelectionInput)
		want   store.SelectionStatus
	}{
		"nothing": {func(selectionCase, store.Selection, store.SelectionInput) {}, store.SelectionConfirmed},
		"trade":   {edited(func(input *store.SelectionInput) { input.Trade = "磁磚" }), store.SelectionConfirmed},
		"decide-by day": {func(sc selectionCase, shown store.Selection, _ store.SelectionInput) {
			sc.setDecideBy(shown.ID, onDay("2027-01-05"), http.StatusNoContent)
		}, store.SelectionConfirmed},
		"spec":     {edited(func(input *store.SelectionInput) { input.Spec = "霧面灰" }), store.SelectionDraft},
		"note":     {edited(func(input *store.SelectionInput) { input.Note = "正貼" }), store.SelectionDraft},
		"name":     {edited(func(input *store.SelectionInput) { input.Item = "地磚" }), store.SelectionDraft},
		"photo":    {edited(func(input *store.SelectionInput) { input.PhotoIDs = []int64{} }), store.SelectionDraft},
		"price":    {edited(func(input *store.SelectionInput) { input.PriceDelta = delta(900) }), store.SelectionDraft},
		"no price": {edited(func(input *store.SelectionInput) { input.PriceDelta = nil }), store.SelectionDraft},
		"another option": {func(sc selectionCase, _ store.Selection, input store.SelectionInput) {
			sc.addSelection(sc.caseID, store.SelectionInput{Location: input.Location, Item: input.Item, Spec: "霧面灰", Trade: input.Trade})
		}, store.SelectionDraft},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			sc := newSelectionCase(t)
			input := tile
			input.PhotoIDs = []int64{sc.uploadPhoto(sc.caseID).ID}
			shown := sc.addSelection(sc.caseID, input)
			other := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "超耐磨"})
			seen := sc.seenSelections(sc.link)
			tt.change(sc, shown, input)

			view := sc.answer(http.StatusOK, confirmRequest{Choices: []int64{shown.ID, other.ID}, Seen: seen, Replies: []store.SelectionReply{{SelectionID: shown.ID, Comment: "縫隙深灰"}}})
			byID := map[int64]store.Selection{}
			for _, selection := range view.Selections {
				byID[selection.ID] = selection
			}
			if byID[shown.ID].Status != tt.want || (tt.want == store.SelectionDraft && byID[shown.ID].ClientComment != "") {
				t.Fatalf("answered item = %+v, want %s", byID[shown.ID], tt.want)
			}
			if byID[other.ID].Status != store.SelectionConfirmed {
				t.Fatalf("the untouched item was refused too: %+v", byID[other.ID])
			}
			if tt.want == store.SelectionConfirmed {
				return
			}
			if message := sc.anonymous().refusal("/api/share/"+sc.link+"/confirm", confirmRequest{Name: "陳小姐", Choices: []int64{shown.ID}, Seen: seen}); !strings.Contains(message, "設計師剛改過您選的項目") {
				t.Fatalf("message = %q", message)
			}
			sc.answer(http.StatusOK, confirmRequest{Choices: []int64{shown.ID}})
			if status := sc.selections()[shown.ID].Status; status != store.SelectionConfirmed {
				t.Fatalf("after looking again = %s", status)
			}
		})
	}
}

func TestDislikingEveryOptionAlsoNeedsTheOptionsTheClientSaw(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	white := sc.addSelection(sc.caseID, store.SelectionInput{Item: "壁磚", Spec: "亮面白"})
	seen := sc.seenSelections(sc.link)
	gray := sc.addSelection(sc.caseID, store.SelectionInput{Item: "壁磚", Spec: "霧面灰"})
	none := confirmRequest{Replies: []store.SelectionReply{{SelectionID: white.ID, None: true, Comment: "太亮"}}}
	stale := none
	stale.Seen = seen
	sc.answer(http.StatusConflict, stale)
	if status := sc.selections()[gray.ID].Status; status != store.SelectionDraft {
		t.Fatalf("an option the client never saw is %s", status)
	}
	sc.answer(http.StatusOK, none)
	if status := sc.selections()[gray.ID].Status; status != store.SelectionRejected {
		t.Fatalf("after seeing both = %s", status)
	}
}

func TestADeletedOptionDoesNotBlockTheOtherAnswers(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	gone := sc.addSelection(sc.caseID, store.SelectionInput{Item: "鏡櫃", Spec: "白色"})
	tap := sc.addSelection(sc.caseID, store.SelectionInput{Item: "龍頭", Spec: "霧黑"})
	seen := sc.seenSelections(sc.link)
	sc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", gone.ID), nil, http.StatusNoContent, nil)
	both := confirmRequest{Choices: []int64{gone.ID, tap.ID}, Seen: seen}
	sc.answer(http.StatusOK, both)
	if status := sc.selections()[tap.ID].Status; status != store.SelectionConfirmed {
		t.Fatalf("tap = %s", status)
	}
	sc.answer(http.StatusConflict, both)
}

func TestWhatTheClientSeesOfASentProposalOrDrawingCannotChange(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID)
	input := proposalInput(proposalOption("木質", photo.ID))
	proposal := tc.sentProposal(caseID, input)
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing", "note": "初版"}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
	approval := tc.requestDrawingApproval(drawing.ID, http.StatusOK)
	client := tc.anonymous()
	_, proposalBefore := client.fetch("/api/share/" + proposal.ShareToken)
	_, drawingBefore := client.fetch("/api/share/" + approval)

	input.Title = "換過的標題"
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", proposal.ID), input, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/send", proposal.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/revise", proposal.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/documents/%d/trades", drawing.ID), map[string]any{"trades": []string{"水電"}}, http.StatusOK, nil)
	tc.requestDrawingApproval(drawing.ID, http.StatusOK)

	if _, after := client.fetch("/api/share/" + proposal.ShareToken); string(after) != string(proposalBefore) {
		t.Errorf("a sent proposal changed:\n%s\n%s", proposalBefore, after)
	}
	if _, after := client.fetch("/api/share/" + approval); string(after) != string(drawingBefore) {
		t.Errorf("a drawing waiting for a signature changed:\n%s\n%s", drawingBefore, after)
	}
}
