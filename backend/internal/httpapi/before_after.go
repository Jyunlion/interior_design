package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseBeforeAfter struct {
	Pairs  []store.BeforeAfterPair `json:"pairs"`
	Photos []store.PairablePhoto   `json:"photos"`
}

type shareBeforeAfterPair struct {
	ID            int64  `json:"id"`
	Space         string `json:"space"`
	BeforePhotoID int64  `json:"beforePhotoId"`
	AfterPhotoID  int64  `json:"afterPhotoId"`
}

func (a *api) registerBeforeAfter(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/before-after":       a.listBeforeAfter,
		"POST /api/cases/{id}/before-after":      a.createBeforeAfter,
		"PUT /api/cases/{id}/before-after/order": a.reorderBeforeAfter,
		"PUT /api/before-after/{id}":             a.updateBeforeAfter,
		"DELETE /api/before-after/{id}":          a.deleteBeforeAfter,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listBeforeAfter(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	pairs, err := a.store.ListBeforeAfterPairs(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	photos, err := a.store.ListPairablePhotos(r.Context(), id)
	respond(w, http.StatusOK, caseBeforeAfter{Pairs: pairs, Photos: photos}, err)
}

func (a *api) createBeforeAfter(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.BeforeAfterPairInput
	if !decodeJSON(w, r, &input) {
		return
	}
	pair, err := a.store.CreateBeforeAfterPair(r.Context(), id, input)
	respond(w, http.StatusCreated, pair, err)
}

func (a *api) updateBeforeAfter(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.BeforeAfterPairInput
	if !decodeJSON(w, r, &input) {
		return
	}
	pair, err := a.store.UpdateBeforeAfterPair(r.Context(), id, input)
	respond(w, http.StatusOK, pair, err)
}

func (a *api) deleteBeforeAfter(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteBeforeAfterPair(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) reorderBeforeAfter(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.BeforeAfterOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	pairs, err := a.store.ReorderBeforeAfterPairs(r.Context(), id, input)
	respond(w, http.StatusOK, pairs, err)
}

func (a *api) shareBeforeAfter(ctx context.Context, caseID int64) ([]shareBeforeAfterPair, error) {
	pairs, err := a.store.ClientBeforeAfterPairs(ctx, caseID)
	shared := make([]shareBeforeAfterPair, len(pairs))
	for i, pair := range pairs {
		shared[i] = shareBeforeAfterPair{ID: pair.ID, Space: pair.Space, BeforePhotoID: pair.BeforePhotoID, AfterPhotoID: pair.AfterPhotoID}
	}
	return shared, err
}

func (a *api) beforeAfterPhotoVisible(ctx context.Context, link store.ShareLink, photo store.Photo) bool {
	if link.Kind != store.ShareProgress || photo.CaseID != link.CaseID || photo.ExpenseID != nil || photo.TransferMilestoneID != nil {
		return false
	}
	found, err := a.store.PhotoInBeforeAfter(ctx, link.CaseID, photo.ID)
	return err == nil && found
}
