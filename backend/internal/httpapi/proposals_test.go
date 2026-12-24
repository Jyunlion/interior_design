package httpapi

import (
	"archive/zip"
	"bytes"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func proposalPhotos(photoIDs ...int64) []store.ProposalItemInput {
	items := make([]store.ProposalItemInput, len(photoIDs))
	for i, id := range photoIDs {
		items[i] = store.ProposalItemInput{PhotoID: id}
	}
	return items
}

func proposalInput(options ...store.ProposalOptionInput) store.ProposalInput {
	return store.ProposalInput{Title: "客廳風格", DesignerNote: "INTERNALNOTE", Options: options}
}

func proposalOption(name string, photoIDs ...int64) store.ProposalOptionInput {
	return store.ProposalOptionInput{Name: name, Sections: []store.ProposalSectionInput{{
		Name: "客廳", Description: "溫潤木質", Colors: []store.ProposalColor{{Name: "胡桃木", Hex: "#6B4A32"}}, Items: proposalPhotos(photoIDs...),
	}}}
}

func (tc *testClient) createProposal(caseID int64, input store.ProposalInput) store.Proposal {
	tc.t.Helper()
	var proposal store.Proposal
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/proposals", caseID), input, http.StatusCreated, &proposal)
	return proposal
}

func (tc *testClient) proposalAction(id int64, action string, wantStatus int) store.Proposal {
	tc.t.Helper()
	var proposal store.Proposal
	var out any = &proposal
	if wantStatus != http.StatusOK {
		out = nil
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/%s", id, action), nil, wantStatus, out)
	return proposal
}

func (tc *testClient) sentProposal(caseID int64, input store.ProposalInput) store.Proposal {
	tc.t.Helper()
	return tc.proposalAction(tc.createProposal(caseID, input).ID, "send", http.StatusOK)
}

func (tc *testClient) shareView(token string) shareView {
	tc.t.Helper()
	var view shareView
	tc.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view
}

func TestClientRepliesToProposalAndLocksThatVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	living, kitchen := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", living, kitchen), proposalOption("", living)))
	if sent.Status != store.ProposalSent || sent.ShareToken == "" || sent.Options[1].Name != "方案 B" || sent.Options[0].Sections[0].Colors[0].Hex != "#6b4a32" {
		t.Fatalf("sent proposal = %+v", sent)
	}
	client := tc.anonymous()
	view := client.shareView(sent.ShareToken)
	if view.Proposal == nil || view.Proposal.DesignerNote != "" || view.Proposal.Superseded || len(view.Proposal.Options) != 2 {
		t.Fatalf("client view = %+v", view.Proposal)
	}
	replyPath := "/api/share/" + sent.ShareToken + "/proposal-reply"
	items := sent.Options[0].Sections[0].Items
	reply := store.ProposalReplyInput{Name: "沈小姐", OptionID: sent.Options[0].ID, Comment: "沙發想再淺一點", Reactions: []store.ProposalReactionInput{
		{ItemID: items[0].ID, Reaction: store.ProposalLiked}, {ItemID: items[1].ID, Reaction: store.ProposalDisliked},
	}}
	for name, broken := range map[string]store.ProposalReplyInput{
		"no name":        {OptionID: reply.OptionID},
		"no option":      {Name: "沈小姐"},
		"unknown photo":  {Name: "沈小姐", OptionID: reply.OptionID, Reactions: []store.ProposalReactionInput{{ItemID: 999999, Reaction: store.ProposalLiked}}},
		"unknown mark":   {Name: "沈小姐", OptionID: reply.OptionID, Reactions: []store.ProposalReactionInput{{ItemID: items[0].ID, Reaction: "love"}}},
		"endless letter": {Name: "沈小姐", OptionID: reply.OptionID, Comment: strings.Repeat("長", 1001)},
	} {
		t.Log(name)
		client.do(http.MethodPost, replyPath, broken, http.StatusBadRequest, nil)
	}
	if still := client.shareView(sent.ShareToken); still.Proposal.Status != store.ProposalSent || still.Proposal.Options[0].Chosen {
		t.Fatalf("a refused reply changed the proposal: %+v", still.Proposal)
	}
	var replied shareView
	client.do(http.MethodPost, replyPath, reply, http.StatusOK, &replied)
	option := replied.Proposal.Options[0]
	if replied.Proposal.Status != store.ProposalConfirmed || replied.Proposal.ConfirmedBy != "沈小姐" || replied.Proposal.Comment != "沙發想再淺一點" ||
		!option.Chosen || option.Sections[0].Items[0].Reaction != store.ProposalLiked || option.Sections[0].Items[1].Reaction != store.ProposalDisliked {
		t.Fatalf("replied proposal = %+v", replied.Proposal)
	}
	client.do(http.MethodPost, replyPath, reply, http.StatusConflict, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", sent.ID), proposalInput(proposalOption("改掉")), http.StatusConflict, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/proposals/%d", sent.ID), nil, http.StatusConflict, nil)

	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityProposalReplied || activity[0].Title != "客廳風格，選木質" || activity[0].Detail != "沙發想再淺一點" || activity[0].By != "沈小姐" {
		t.Fatalf("activity = %+v", activity)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	agreed := client.shareView(progress.Token).Progress.Proposals
	if len(agreed) != 1 || agreed[0].Token != sent.ShareToken || agreed[0].Title != "客廳風格 第 1 版" {
		t.Fatalf("progress proposals = %+v", agreed)
	}
	var detail store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	if detail.Summary.SignedDocumentsCount != 1 {
		t.Fatalf("signed documents = %d, want the answered proposal counted before deletion", detail.Summary.SignedDocumentsCount)
	}
}

func TestEditingASentProposalStartsANewVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID).ID
	first := tc.sentProposal(caseID, proposalInput(proposalOption("木質", photo)))
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", first.ID), proposalInput(proposalOption("偷改", photo)), http.StatusConflict, nil)

	draft := tc.proposalAction(first.ID, "revise", http.StatusOK)
	if draft.ID == first.ID || draft.GroupID != first.GroupID || draft.Version != 2 || draft.Status != store.ProposalDraft || draft.DesignerNote != "INTERNALNOTE" ||
		draft.Options[0].Sections[0].Items[0].PhotoID != photo {
		t.Fatalf("revised draft = %+v", draft)
	}
	if again := tc.proposalAction(first.ID, "revise", http.StatusOK); again.ID != draft.ID {
		t.Fatalf("revising twice made proposal %d and %d", draft.ID, again.ID)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", draft.ID), proposalInput(proposalOption("淺木", photo)), http.StatusOK, nil)
	client := tc.anonymous()
	if view := client.shareView(first.ShareToken); view.Proposal.Superseded || view.Proposal.Options[0].Name != "木質" {
		t.Fatalf("a draft must not touch what the client sees: %+v", view.Proposal)
	}

	second := tc.proposalAction(draft.ID, "send", http.StatusOK)
	old := client.shareView(first.ShareToken).Proposal
	if !old.Superseded || old.LatestVersion != 2 || old.LatestToken != second.ShareToken || old.Options[0].Name != "木質" {
		t.Fatalf("old link = %+v", old)
	}
	client.do(http.MethodPost, "/api/share/"+first.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "沈小姐", OptionID: first.Options[0].ID}, http.StatusConflict, nil)
	tc.proposalAction(first.ID, "revise", http.StatusConflict)
	tc.proposalAction(first.ID, "reminded", http.StatusConflict)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/proposals/%d", first.ID), nil, http.StatusConflict, nil)
	client.do(http.MethodPost, "/api/share/"+second.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "沈小姐", OptionID: second.Options[0].ID}, http.StatusOK, nil)

	third := tc.proposalAction(second.ID, "revise", http.StatusOK)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/proposals/%d", third.ID), nil, http.StatusNoContent, nil)
	var listed []store.Proposal
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/proposals", caseID), nil, http.StatusOK, &listed)
	if len(listed) != 2 || listed[0].ID != second.ID || listed[0].Status != store.ProposalConfirmed || listed[1].ID != first.ID {
		t.Fatalf("listed proposals = %+v", listed)
	}
}

func TestOnePhotoCoversTheProposalOnEveryVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	first, second, third := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	input := proposalInput(proposalOption("木質", first, second), proposalOption("純白", third))
	input.Options[0].Sections[0].Items[1].Cover = true
	input.Options[1].Sections[0].Items[0].Cover = true
	covers := func(proposal store.Proposal) []int64 {
		photos := []int64{}
		for _, option := range proposal.Options {
			for _, section := range option.Sections {
				for _, item := range section.Items {
					if item.Cover {
						photos = append(photos, item.PhotoID)
					}
				}
			}
		}
		return photos
	}
	sent := tc.sentProposal(caseID, input)
	seen := *tc.anonymous().shareView(sent.ShareToken).Proposal
	revised := tc.proposalAction(sent.ID, "revise", http.StatusOK)
	for name, photos := range map[string][]int64{"sent": covers(sent), "client": covers(seen.Proposal), "revised": covers(revised)} {
		if !slices.Equal(photos, []int64{second}) {
			t.Errorf("%s covers = %v, want only %d", name, photos, second)
		}
	}
	tc.expectCover(caseID, second, "after the designer picked the proposal cover")
}

func TestUnansweredProposalJoinsClientReminders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID).ID
	sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", photo)))
	remindsDue := func() int {
		var cases []store.CaseWithSummary
		tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
		return cases[0].Summary.ClientRemindsDue
	}
	if due := remindsDue(); due != 0 {
		t.Fatalf("day 0 reminders = %d", due)
	}
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	var todos []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if len(todos) != 1 || todos[0].Kind != todoProposal || todos[0].Token != sent.ShareToken || todos[0].TargetID != sent.ID || todos[0].WaitingDays != 3 || remindsDue() != 1 {
		t.Fatalf("day 3 todos = %+v", todos)
	}
	if reminded := tc.proposalAction(sent.ID, "reminded", http.StatusOK); reminded.RemindCount != 1 || remindsDue() != 0 {
		t.Fatalf("reminded proposal = %+v", reminded)
	}
	assertNoReminderData(t, "proposal link", tc.anonymous().rawGet("/api/share/"+sent.ShareToken))

	draft := tc.proposalAction(sent.ID, "revise", http.StatusOK)
	second := tc.proposalAction(draft.ID, "send", http.StatusOK)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if len(todos) != 1 || todos[0].TargetID != second.ID || todos[0].RemindCount != 0 {
		t.Fatalf("only the newest version waits for the client: %+v", todos)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/proposals/%d", second.ID), nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+second.ShareToken, nil, http.StatusNotFound, nil)
}

func TestProposalDraftsAreCheckedBeforeSending(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID).ID
	path := fmt.Sprintf("/api/cases/%d/proposals", caseID)
	receipt := tc.uploadPhoto(caseID).ID
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "建材行", Trade: "木作", Amount: 100, PhotoIDs: []int64{receipt}})
	foreign := tc.uploadPhoto(tc.newCase("別人家")).ID
	badColor := proposalOption("木質", photo)
	badColor.Sections[0].Colors[0].Hex = "red"
	for name, input := range map[string]store.ProposalInput{
		"no title":          {Options: []store.ProposalOptionInput{proposalOption("木質", photo)}},
		"no option":         proposalInput(),
		"too many options":  proposalInput(make([]store.ProposalOptionInput, 6)...),
		"receipt photo":     proposalInput(proposalOption("木質", receipt)),
		"other case photo":  proposalInput(proposalOption("木質", foreign)),
		"broken color code": proposalInput(badColor),
	} {
		t.Log(name)
		tc.do(http.MethodPost, path, input, http.StatusBadRequest, nil)
	}

	blank := store.ProposalSectionInput{Name: "餐廳"}
	draft := tc.createProposal(caseID, proposalInput(store.ProposalOptionInput{Sections: []store.ProposalSectionInput{blank}}))
	tc.proposalAction(draft.ID, "send", http.StatusBadRequest)
	tc.do(http.MethodGet, fmt.Sprintf("/api/proposals/%d", draft.ID), nil, http.StatusOK, &draft)
	if draft.Status != store.ProposalDraft || len(draft.Options[0].Sections) != 1 {
		t.Fatalf("a refused send changed the draft: %+v", draft)
	}
	filled := proposalOption("木質", photo)
	filled.Sections = append(filled.Sections, blank)
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", draft.ID), proposalInput(filled), http.StatusOK, nil)
	if sent := tc.proposalAction(draft.ID, "send", http.StatusOK); len(sent.Options[0].Sections) != 1 {
		t.Fatalf("empty sections reach the client: %+v", sent.Options[0].Sections)
	}
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/send", draft.ID), nil, http.StatusUnauthorized, nil)
}

func TestProposalLinkOnlyServesItsOwnPhotos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	shown, drafted, loose := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", shown)))
	draft := tc.proposalAction(sent.ID, "revise", http.StatusOK)
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", draft.ID), proposalInput(proposalOption("木質", shown, drafted)), http.StatusOK, nil)
	client := tc.anonymous()
	for photo, want := range map[int64]int{shown: http.StatusOK, drafted: http.StatusNotFound, loose: http.StatusNotFound} {
		if status, _ := client.shareGet(fmt.Sprintf("/api/share/%s/photos/%d", sent.ShareToken, photo)); status != want {
			t.Errorf("photo %d on the proposal link: status %d, want %d", photo, status, want)
		}
	}

	archive := tc.rawGet(fmt.Sprintf("/api/cases/%d/photos.zip", caseID))
	reader, err := zip.NewReader(bytes.NewReader([]byte(archive)), int64(len(archive)))
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, file := range reader.File {
		names = append(names, file.Name)
	}
	if len(names) != 2 || !strings.HasPrefix(names[0], "設計提案/提案_01") || !strings.HasPrefix(names[1], "設計提案/提案_02") {
		t.Fatalf("photo archive = %v", names)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	client.do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusNotFound, nil)
}
