package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientWhoLikesNoOptionAsksForANewVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID).ID
	first := tc.sentProposal(caseID, proposalInput(proposalOption("木質", photo), proposalOption("純白", photo)))
	client, replyPath := tc.anonymous(), "/api/share/"+first.ShareToken+"/proposal-reply"
	itemID := first.Options[0].Sections[0].Items[0].ID
	liked, disliked := []store.ProposalReactionInput{{ItemID: itemID, Reaction: store.ProposalLiked}}, []store.ProposalReactionInput{{ItemID: itemID, Reaction: store.ProposalDisliked}}
	for name, broken := range map[string]store.ProposalReplyInput{
		"nothing to go on":     {Name: "沈小姐", AsksChange: true, Comment: "  ", Reactions: liked},
		"an option and a no":   {Name: "沈小姐", AsksChange: true, Comment: "太深", OptionID: first.Options[0].ID},
		"neither option or no": {Name: "沈小姐", Comment: "太深"},
	} {
		t.Log(name)
		client.do(http.MethodPost, replyPath, broken, http.StatusBadRequest, nil)
	}

	var replied shareView
	client.do(http.MethodPost, replyPath, store.ProposalReplyInput{Name: "沈小姐", AsksChange: true, Reactions: disliked}, http.StatusOK, &replied)
	asked := replied.Proposal
	if asked.Status != store.ProposalAsked || asked.AskedBy != "沈小姐" || asked.AskedAt == nil || asked.ConfirmedAt != nil || asked.ConfirmedBy != "" ||
		asked.Options[0].Chosen || asked.Options[1].Chosen || asked.Options[0].Sections[0].Items[0].Reaction != store.ProposalDisliked {
		t.Fatalf("asked proposal = %+v", asked)
	}
	client.do(http.MethodPost, replyPath, store.ProposalReplyInput{Name: "沈先生", OptionID: first.Options[0].ID}, http.StatusConflict, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/proposals/%d", first.ID), nil, http.StatusConflict, nil)
	tc.proposalAction(first.ID, "send", http.StatusConflict)
	tc.proposalAction(first.ID, "reminded", http.StatusConflict)
	tc.do(http.MethodPost, fmt.Sprintf("/api/proposals/%d/selections", first.ID), store.ProposalSelectionsInput{Items: []store.ProposalSelectionItemInput{{ItemID: itemID, Name: "地板"}}}, http.StatusConflict, nil)

	*tc.clock = tc.clock.Add(5 * 24 * time.Hour)
	summary := tc.listedCases()[caseID]
	if !slices.Equal(summary.ProposalsAsked, []int64{first.ID}) || summary.ClientTodos != 0 || summary.ClientRemindsDue != 0 || summary.SignedDocumentsCount != 0 {
		t.Fatalf("summary = %+v", summary)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityProposalChangeAsked || activity[0].Title != "客廳風格" || activity[0].By != "沈小姐" {
		t.Fatalf("activity = %+v", activity)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	progress := client.shareView(link.Token).Progress
	if len(progress.Todos) != 1 || progress.Todos[0].Kind != todoProposal || !progress.Todos[0].Asked || len(progress.Proposals) != 0 {
		t.Fatalf("progress todos = %+v, proposals = %+v", progress.Todos, progress.Proposals)
	}

	draft := tc.proposalAction(first.ID, "revise", http.StatusOK)
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.ProposalsAsked, []int64{draft.ID}) {
		t.Fatalf("the reminder should open the new version: %v", summary.ProposalsAsked)
	}
	second := tc.proposalAction(draft.ID, "send", http.StatusOK)
	if summary := tc.listedCases()[caseID]; len(summary.ProposalsAsked) != 0 || summary.ClientTodos != 1 {
		t.Fatalf("a new version waits for the client again: %+v", summary)
	}
	tc.answerProposal(second, 1)
	if agreed := client.shareView(link.Token).Progress.Proposals; len(agreed) != 1 || agreed[0].ID != second.ID {
		t.Fatalf("agreed proposals = %+v", agreed)
	}
}

func TestFinalDesignFollowsTheChosenProposal(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID).ID
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	if design := tc.finalDesign(caseID); !slices.Contains(design.Absent, store.FinalProposal) {
		t.Fatalf("absent = %v", design.Absent)
	}
	wantOpen := func(id int64, sent, asked bool) {
		t.Helper()
		design := tc.finalDesign(caseID)
		if len(design.Open) != 1 || design.Open[0].Kind != store.GapProposal || design.Open[0].ID != id || design.Open[0].Sent != sent || design.Open[0].Asked != asked ||
			len(design.Settled) != 0 || slices.Contains(design.Absent, store.FinalProposal) {
			t.Fatalf("final design = %+v", design)
		}
	}
	draft := tc.createProposal(caseID, proposalInput(proposalOption("木質", photo), proposalOption("純白", photo)))
	wantOpen(draft.ID, false, false)
	first := tc.proposalAction(draft.ID, "send", http.StatusOK)
	wantOpen(first.ID, true, false)
	tc.answerProposal(first, 1)

	records := settledOf(tc.finalDesign(caseID), store.FinalProposal)
	if len(records) != 1 || records[0].ID != first.ID || records[0].Title != "設計提案 客廳風格" || records[0].Detail != "純白" || records[0].Version != 1 || records[0].By != "沈小姐" || records[0].At == nil {
		t.Fatalf("settled proposal = %+v", records)
	}
	agreed := tc.agreedDesign(link.Token).Documents
	if len(agreed) != 1 || agreed[0].Kind != store.FinalProposal || agreed[0].Detail != "純白" || agreed[0].Version != 1 || agreed[0].By != "沈小姐" || agreed[0].Reopened {
		t.Fatalf("agreed documents = %+v", agreed)
	}

	revision := tc.proposalAction(first.ID, "revise", http.StatusOK)
	if records := settledOf(tc.finalDesign(caseID), store.FinalProposal); len(records) != 1 {
		t.Fatalf("a draft nobody sent changes nothing: %+v", records)
	}
	second := tc.proposalAction(revision.ID, "send", http.StatusOK)
	wantOpen(second.ID, true, false)
	tc.askNewProposal(second, "太亮")
	wantOpen(second.ID, true, true)
	if agreed := tc.agreedDesign(link.Token).Documents; len(agreed) != 1 || !agreed[0].Reopened || !agreed[0].Asked || agreed[0].Version != 1 {
		t.Fatalf("reopened documents = %+v", agreed)
	}
}
