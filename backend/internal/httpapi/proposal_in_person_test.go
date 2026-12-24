package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) markInPerson(proposalID, itemID int64, reaction string, wantStatus int) store.Proposal {
	tc.t.Helper()
	return tc.inPerson(proposalID, "in-person-mark", store.ProposalInPersonMarkInput{ItemID: itemID, Reaction: reaction}, wantStatus)
}

func (tc *testClient) chooseInPerson(proposalID, optionID int64, wantStatus int) store.Proposal {
	tc.t.Helper()
	return tc.inPerson(proposalID, "in-person-choice", store.ProposalInPersonChoiceInput{OptionID: optionID}, wantStatus)
}

func (tc *testClient) inPerson(proposalID int64, action string, input any, wantStatus int) store.Proposal {
	tc.t.Helper()
	var proposal store.Proposal
	var out any = &proposal
	if wantStatus != http.StatusOK {
		out = nil
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/%s", proposalID, action), input, wantStatus, out)
	return proposal
}

func TestInPersonMarksAndChoiceStayApartFromTheClientsReply(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	sofa, lamp := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", sofa, lamp), proposalOption("純白", sofa)))
	items := sent.Options[0].Sections[0].Items
	client := tc.anonymous()
	replyPath := "/api/share/" + sent.ShareToken + "/proposal-reply"

	tc.markInPerson(sent.ID, items[0].ID, "love", http.StatusBadRequest)
	tc.markInPerson(sent.ID, 999999, store.ProposalLiked, http.StatusBadRequest)
	client.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/in-person-mark", sent.ID), store.ProposalInPersonMarkInput{ItemID: items[0].ID, Reaction: store.ProposalLiked}, http.StatusUnauthorized, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/in-person-choice", sent.ID), store.ProposalInPersonChoiceInput{OptionID: sent.Options[0].ID}, http.StatusUnauthorized, nil)
	tc.markInPerson(sent.ID, items[0].ID, store.ProposalLiked, http.StatusOK)
	marked := tc.markInPerson(sent.ID, items[1].ID, store.ProposalDisliked, http.StatusOK).Options[0].Sections[0].Items
	if marked[0].Reaction != store.ProposalLiked || !marked[0].ReactionInPerson || marked[1].Reaction != store.ProposalDisliked {
		t.Fatalf("marked items = %+v", marked)
	}
	if cleared := tc.markInPerson(sent.ID, items[1].ID, "", http.StatusOK).Options[0].Sections[0].Items[1]; cleared.Reaction != "" || cleared.ReactionInPerson {
		t.Fatalf("cleared item = %+v", cleared)
	}
	tc.markInPerson(sent.ID, items[1].ID, store.ProposalDisliked, http.StatusOK)

	tc.chooseInPerson(sent.ID, 999999, http.StatusBadRequest)
	tc.chooseInPerson(sent.ID, sent.Options[0].ID, http.StatusOK)
	chosen := tc.chooseInPerson(sent.ID, sent.Options[1].ID, http.StatusOK)
	if chosen.Status != store.ProposalSent || chosen.ConfirmedAt != nil || chosen.ConfirmedBy != "" || chosen.InPersonAt == nil ||
		chosen.Options[0].ChosenInPerson || !chosen.Options[1].ChosenInPerson || chosen.Options[1].Chosen {
		t.Fatalf("an in-person choice must not read as a client confirmation: %+v", chosen)
	}

	summary := tc.listedCases()[caseID]
	if summary.SignedDocumentsCount != 0 || summary.ClientTodos != 0 {
		t.Fatalf("summary = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 0 {
		t.Fatalf("the client did not reply: %+v", activity)
	}
	records := settledOf(tc.finalDesign(caseID), store.FinalProposal)
	if len(records) != 1 || !records[0].InPerson || records[0].By != "" || records[0].Detail != "純白" || records[0].At == nil {
		t.Fatalf("settled proposal = %+v", records)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	if agreed := client.shareView(progress.Token).Progress.Proposals; len(agreed) != 0 {
		t.Fatalf("an in-person choice is listed as a confirmed document: %+v", agreed)
	}
	if documents := tc.agreedDesign(progress.Token).Documents; len(documents) != 0 {
		t.Fatalf("agreed documents = %+v", documents)
	}

	var raw map[string]json.RawMessage
	client.do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusOK, &raw)
	if body := string(raw["proposal"]); strings.Contains(strings.ToLower(body), "inperson") || strings.Contains(body, store.ProposalLiked) || !strings.Contains(body, `"status":"sent"`) {
		t.Fatalf("the client link shows what the designer recorded: %s", body)
	}

	client.do(http.MethodPost, replyPath, store.ProposalReplyInput{Name: "沈小姐", OptionID: sent.Options[0].ID,
		Reactions: []store.ProposalReactionInput{{ItemID: items[0].ID, Reaction: store.ProposalDisliked}}}, http.StatusOK, nil)
	var answered store.Proposal
	tc.do(http.MethodGet, fmt.Sprintf("/api/proposals/%d", sent.ID), nil, http.StatusOK, &answered)
	own, noted := answered.Options[0].Sections[0].Items[0], answered.Options[0].Sections[0].Items[1]
	if answered.Status != store.ProposalConfirmed || answered.ConfirmedBy != "沈小姐" || !answered.Options[0].Chosen ||
		own.Reaction != store.ProposalDisliked || own.ReactionInPerson || !noted.ReactionInPerson {
		t.Fatalf("answered proposal = %+v", answered)
	}
	if seen := client.shareView(sent.ShareToken).Proposal.Options[0].Sections[0].Items; seen[0].Reaction != store.ProposalDisliked || seen[1].Reaction != "" {
		t.Fatalf("the client sees marks they did not send: %+v", seen)
	}
	tc.markInPerson(sent.ID, items[0].ID, store.ProposalLiked, http.StatusConflict)
	tc.chooseInPerson(sent.ID, sent.Options[1].ID, http.StatusConflict)
	made := tc.selectionsFromProposal(sent.ID, http.StatusOK, store.ProposalSelectionItemInput{ItemID: items[0].ID, Name: "沙發"})
	if len(made) != 1 {
		t.Fatalf("selections follow the client's own choice: %+v", made)
	}
}

func TestInPersonChoiceLocksADraftAndMovesTheDesignOn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	sofa := tc.uploadPhoto(caseID).ID
	draft := tc.createProposal(caseID, proposalInput(proposalOption("木質", sofa), proposalOption("純白", sofa)))
	itemID := draft.Options[0].Sections[0].Items[0].ID
	marked := tc.markInPerson(draft.ID, itemID, store.ProposalLiked, http.StatusOK)
	if marked.Status != store.ProposalDraft {
		t.Fatalf("a mark must not lock the draft: %+v", marked)
	}

	edited := proposalInput(proposalOption("木質淺色", sofa), proposalOption("純白", sofa))
	edited.Options[0].Sections[0].Items[0].Reaction = store.ProposalLiked
	var saved store.Proposal
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", draft.ID), edited, http.StatusOK, &saved)
	if kept := saved.Options[0].Sections[0].Items[0]; kept.Reaction != store.ProposalLiked || !kept.ReactionInPerson {
		t.Fatalf("editing the draft dropped the mark: %+v", kept)
	}
	edited.Options[0].Sections[0].Items[0].Reaction = "love"
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", draft.ID), edited, http.StatusBadRequest, nil)

	chosen := tc.chooseInPerson(draft.ID, saved.Options[0].ID, http.StatusOK)
	if chosen.Status != store.ProposalSent || chosen.SentAt == nil || chosen.ShareToken == "" || chosen.InPersonAt == nil {
		t.Fatalf("chosen draft = %+v", chosen)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/proposals/%d", draft.ID), proposalInput(proposalOption("改掉")), http.StatusConflict, nil)
	chosenItem := chosen.Options[0].Sections[0].Items[0].ID
	if made := tc.selectionsFromProposal(draft.ID, http.StatusOK, store.ProposalSelectionItemInput{ItemID: chosenItem, Name: "布沙發"}); len(made) != 1 {
		t.Fatalf("selections = %+v", made)
	}

	undone := tc.chooseInPerson(draft.ID, 0, http.StatusOK)
	if undone.InPersonAt != nil || slices.ContainsFunc(undone.Options, func(option store.ProposalOption) bool { return option.ChosenInPerson }) {
		t.Fatalf("undone choice = %+v", undone)
	}
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 1 {
		t.Fatalf("without a decision the proposal waits for the client: %+v", summary)
	}
	tc.selectionsFromProposal(draft.ID, http.StatusConflict, store.ProposalSelectionItemInput{ItemID: chosenItem, Name: "布沙發"})

	revision := tc.proposalAction(draft.ID, "revise", http.StatusOK)
	if fresh := revision.Options[0].Sections[0].Items[0]; fresh.Reaction != "" || fresh.ReactionInPerson {
		t.Fatalf("a new version starts without marks: %+v", fresh)
	}
	tc.proposalAction(revision.ID, "send", http.StatusOK)
	tc.chooseInPerson(draft.ID, chosen.Options[0].ID, http.StatusConflict)
}

func TestInPersonChoiceIsNotAContractAttachment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.contractCase("沈小姐")
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	tc.chooseInPerson(proposal.ID, proposal.Options[0].ID, http.StatusOK)
	isProposal := func(attachment store.ContractAttachment) bool { return attachment.Kind == store.FinalProposal }
	if attachments := tc.startContract(caseID).Facts.Attachments; slices.ContainsFunc(attachments, isProposal) {
		t.Fatalf("attachments = %+v", attachments)
	}
	tc.answerProposal(proposal, 0)
	if attachments := tc.startContract(caseID).Facts.Attachments; !slices.ContainsFunc(attachments, isProposal) {
		t.Fatalf("the client's own choice belongs in the contract: %+v", attachments)
	}
}
