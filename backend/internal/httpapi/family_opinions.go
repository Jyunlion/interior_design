package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) listFamilyOpinions(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	opinions, err := a.store.ListFamilyOpinions(r.Context(), id)
	respond(w, http.StatusOK, opinions, err)
}

type shareFamily struct {
	Family []store.FamilyOpinion `json:"family"`
}

func (a *api) linkOpinions(ctx context.Context, link store.ShareLink) ([]store.FamilyOpinion, error) {
	if link.Kind == store.ShareProposal {
		return a.store.OpenProposalOpinions(ctx, link.TargetID)
	}
	return a.store.OpenSelectionOpinions(ctx, link.CaseID)
}

func (a *api) saveShareSelectionOpinion(w http.ResponseWriter, r *http.Request) {
	var input store.SelectionOpinionInput
	link, ok := a.opinionLink(w, r, store.ShareSelections, &input)
	if !ok {
		return
	}
	a.respondOpinions(w, r, link, a.store.SetSelectionOpinion(r.Context(), link.CaseID, input))
}

func (a *api) saveShareProposalOpinion(w http.ResponseWriter, r *http.Request) {
	var input store.ProposalOpinionInput
	link, ok := a.opinionLink(w, r, store.ShareProposal, &input)
	if !ok {
		return
	}
	a.respondOpinions(w, r, link, a.store.SetProposalOpinion(r.Context(), link.TargetID, input))
}

func (a *api) opinionLink(w http.ResponseWriter, r *http.Request, kind store.ShareKind, input any) (store.ShareLink, bool) {
	link, ok := a.resolve(w, r)
	if !ok || !decodeJSON(w, r, input) {
		return link, false
	}
	if link.Kind != kind {
		writeError(w, http.StatusBadRequest, "not_a_choice", "這個連結不能說意見")
		return link, false
	}
	return link, true
}

func (a *api) respondOpinions(w http.ResponseWriter, r *http.Request, link store.ShareLink, err error) {
	if err != nil {
		writeStoreError(w, err)
		return
	}
	opinions, err := a.linkOpinions(r.Context(), link)
	respond(w, http.StatusOK, shareFamily{Family: opinions}, err)
}
