package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type inspirationList struct {
	Photos []store.Inspiration `json:"photos"`
	Limit  int                 `json:"limit"`
}

func (a *api) registerInspirations(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/inspirations":                                 a.listInspirations,
		"POST /api/inspirations":                                a.createInspirations,
		"PUT /api/inspirations/{id}":                            a.updateInspiration,
		"DELETE /api/inspirations/{id}":                         a.deleteInspiration,
		"POST /api/inspiration-tags":                            a.tagInspirations,
		"POST /api/inspiration-photos":                          a.uploadInspirationPhoto,
		"GET /api/inspiration-photos/{id}":                      a.getInspirationPhoto,
		"POST /api/photos/{id}/inspiration":                     a.saveCasePhotoAsInspiration,
		"GET /api/cases/{id}/inspirations":                      a.listCaseInspirations,
		"POST /api/cases/{id}/proposal-items-from-inspirations": a.proposalItemsFromInspirations,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listInspirations(w http.ResponseWriter, r *http.Request) {
	photos, err := a.store.ListInspirations(r.Context())
	respond(w, http.StatusOK, inspirationList{Photos: photos, Limit: store.MaxInspirations}, err)
}

func (a *api) createInspirations(w http.ResponseWriter, r *http.Request) {
	var input store.InspirationBatchInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.CreateInspirations(r.Context(), input)
	respond(w, http.StatusCreated, result, err)
}

func (a *api) updateInspiration(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.InspirationInput
	if !decodeJSON(w, r, &input) {
		return
	}
	photo, err := a.store.UpdateInspiration(r.Context(), id, input)
	respond(w, http.StatusOK, photo, err)
}

func (a *api) deleteInspiration(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteInspiration(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) tagInspirations(w http.ResponseWriter, r *http.Request) {
	var input store.InspirationTagsInput
	if !decodeJSON(w, r, &input) {
		return
	}
	photos, err := a.store.TagInspirations(r.Context(), input)
	respond(w, http.StatusOK, inspirationList{Photos: photos, Limit: store.MaxInspirations}, err)
}

func (a *api) uploadInspirationPhoto(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	id, err := a.store.SaveInspirationPhoto(r.Context(), header.Header.Get("Content-Type"), file)
	respond(w, http.StatusCreated, map[string]int64{"id": id}, err)
}

func (a *api) getInspirationPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.GetInspirationPhoto(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.servePhoto(w, r, photo)
}

func (a *api) saveCasePhotoAsInspiration(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.InspirationFromPhotoInput
	if !decodeJSON(w, r, &input) {
		return
	}
	saved, err := a.store.SaveCasePhotoAsInspiration(r.Context(), id, input)
	status := http.StatusOK
	if saved.Created {
		status = http.StatusCreated
	}
	respond(w, status, saved, err)
}

func (a *api) listCaseInspirations(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photos, err := a.store.ListCaseInspirations(r.Context(), id)
	respond(w, http.StatusOK, photos, err)
}

func (a *api) proposalItemsFromInspirations(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.InspirationPicksInput
	if !decodeJSON(w, r, &input) {
		return
	}
	items, err := a.store.ProposalItemsFromInspirations(r.Context(), id, input)
	respond(w, http.StatusOK, items, err)
}
