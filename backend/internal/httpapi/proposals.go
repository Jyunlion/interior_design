package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerProposals(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/proposals":                                 a.listProposals,
		"POST /api/cases/{id}/proposals":                                a.createProposal,
		"GET /api/proposals/{id}":                                       a.proposalAction(a.store.GetProposal),
		"PUT /api/proposals/{id}":                                       a.updateProposal,
		"DELETE /api/proposals/{id}":                                    a.deleteProposal,
		"POST /api/proposals/{id}/send":                                 a.proposalAction(a.store.SendProposal),
		"POST /api/proposals/{id}/revise":                               a.proposalAction(a.store.ReviseProposal),
		"POST /api/proposals/{id}/reminded":                             a.proposalAction(a.store.RecordProposalReminder),
		"POST /api/proposals/{id}/in-person-mark":                       a.markProposalInPerson,
		"POST /api/proposals/{id}/in-person-choice":                     a.chooseProposalInPerson,
		"GET /api/proposals/{id}/selections":                            a.listProposalSelections,
		"POST /api/proposals/{id}/selections":                           a.createProposalSelections,
		"POST /api/proposal-items/{id}/material":                        a.saveProposalItemAsMaterial,
		"POST /api/cases/{id}/proposal-item-from-material/{materialId}": a.proposalItemFromMaterial,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) proposalAction(act func(context.Context, int64) (store.Proposal, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		proposal, err := act(r.Context(), id)
		respond(w, http.StatusOK, proposal, err)
	}
}

func (a *api) listProposals(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	proposals, err := a.store.ListProposals(r.Context(), id)
	respond(w, http.StatusOK, proposals, err)
}

func (a *api) createProposal(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ProposalInput
	if !decodeJSON(w, r, &input) {
		return
	}
	proposal, err := a.store.CreateProposal(r.Context(), id, input)
	respond(w, http.StatusCreated, proposal, err)
}

func (a *api) updateProposal(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ProposalInput
	if !decodeJSON(w, r, &input) {
		return
	}
	proposal, err := a.store.UpdateProposal(r.Context(), id, input)
	respond(w, http.StatusOK, proposal, err)
}

func (a *api) deleteProposal(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteProposal(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) markProposalInPerson(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ProposalInPersonMarkInput
	if !decodeJSON(w, r, &input) {
		return
	}
	proposal, err := a.store.MarkProposalInPerson(r.Context(), id, input)
	respond(w, http.StatusOK, proposal, err)
}

func (a *api) chooseProposalInPerson(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ProposalInPersonChoiceInput
	if !decodeJSON(w, r, &input) {
		return
	}
	proposal, err := a.store.ChooseProposalInPerson(r.Context(), id, input)
	respond(w, http.StatusOK, proposal, err)
}

func (a *api) listProposalSelections(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	selections, err := a.store.ListProposalSelections(r.Context(), id)
	respond(w, http.StatusOK, selections, err)
}

func (a *api) createProposalSelections(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ProposalSelectionsInput
	if !decodeJSON(w, r, &input) {
		return
	}
	selections, err := a.store.CreateProposalSelections(r.Context(), id, input)
	respond(w, http.StatusOK, selections, err)
}

func (a *api) proposalItemFromMaterial(w http.ResponseWriter, r *http.Request) {
	caseID, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	materialID, ok := pathID(w, r, "materialId")
	if !ok {
		return
	}
	item, err := a.store.ProposalItemFromMaterial(r.Context(), caseID, materialID)
	respond(w, http.StatusOK, item, err)
}

func (a *api) saveProposalItemAsMaterial(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionTradeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	saved, err := a.store.SaveProposalItemAsMaterial(r.Context(), id, input)
	respondSavedMaterial(w, saved, err)
}

type shareProposal struct {
	store.Proposal
	LatestVersion int    `json:"latestVersion"`
	LatestToken   string `json:"latestToken,omitempty"`

	Since *store.ProposalSince `json:"since,omitempty"`
}

func (a *api) buildShareProposal(ctx context.Context, link store.ShareLink) (*shareProposal, error) {
	proposal, err := a.store.GetProposal(ctx, link.TargetID)
	if err != nil {
		return nil, err
	}
	view := &shareProposal{Proposal: proposal.ForClient(), LatestVersion: proposal.Version}
	if proposal.Superseded {
		latest, err := a.store.LatestSentProposal(ctx, proposal.GroupID)
		if err != nil {
			return nil, err
		}
		view.LatestVersion, view.LatestToken = latest.Version, latest.ShareToken
		return view, nil
	}
	if proposal.Status == store.ProposalSent {
		view.Since, err = a.store.ProposalSinceLastAnswer(ctx, proposal)
	}
	return view, err
}

func (a *api) replyShareProposal(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	var input store.ProposalReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if link.Kind != store.ShareProposal {
		writeError(w, http.StatusBadRequest, "not_a_proposal", "這個連結不是設計提案")
		return
	}
	if err := a.store.ReplyProposal(r.Context(), link.TargetID, input, requester(r, input.Name)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

type shareAgreedProposal struct {
	ID          int64      `json:"id"`
	Title       string     `json:"title"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	Token       string     `json:"token"`
}

func lastProposalWith(proposals []store.ProposalBrief, status store.ProposalStatus) *store.ProposalBrief {
	for i, proposal := range slices.Backward(proposals) {
		if proposal.Status == status {
			return &proposals[i]
		}
	}
	return nil
}

func proposalLabel(proposal store.ProposalBrief) string {
	return fmt.Sprintf("%s 第 %d 版", proposal.Title, proposal.Version)
}

func agreedProposals(proposals []store.ProposalBrief) []shareAgreedProposal {
	agreed := []shareAgreedProposal{}
	for _, proposal := range proposals {
		if proposal.Status == store.ProposalConfirmed {
			agreed = append(agreed, shareAgreedProposal{ID: proposal.ID, Title: proposalLabel(proposal), ConfirmedAt: proposal.ConfirmedAt, Token: proposal.ShareToken})
		}
	}
	return agreed
}
