package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerBorrowedSamples(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/borrowed-samples":            a.listBorrowedSamples,
		"GET /api/borrowed-samples/due":        a.listBorrowedDue,
		"POST /api/borrowed-samples":           a.borrowSamples,
		"PUT /api/borrowed-samples/{id}":       a.updateBorrowedSample,
		"DELETE /api/borrowed-samples/{id}":    a.deleteBorrowedSample,
		"POST /api/borrowed-samples/return":    a.returnBorrowedSamples,
		"POST /api/borrowed-samples/extend":    a.extendBorrowedSamples,
		"POST /api/borrowed-sample-photos":     a.uploadBorrowedPhoto,
		"GET /api/borrowed-sample-photos/{id}": a.getBorrowedPhoto,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listBorrowedSamples(w http.ResponseWriter, r *http.Request) {
	list, err := a.store.ListBorrowedSamples(r.Context())
	respond(w, http.StatusOK, list, err)
}

func (a *api) listBorrowedDue(w http.ResponseWriter, r *http.Request) {
	due, err := a.store.ListBorrowedDue(r.Context())
	respond(w, http.StatusOK, due, err)
}

func (a *api) borrowSamples(w http.ResponseWriter, r *http.Request) {
	var input store.BorrowedSamplesInput
	if !decodeJSON(w, r, &input) {
		return
	}
	samples, err := a.store.BorrowSamples(r.Context(), input)
	respond(w, http.StatusCreated, samples, err)
}

func (a *api) updateBorrowedSample(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.BorrowedSampleInput
	if !decodeJSON(w, r, &input) {
		return
	}
	sample, err := a.store.UpdateBorrowedSample(r.Context(), id, input)
	respond(w, http.StatusOK, sample, err)
}

func (a *api) deleteBorrowedSample(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteBorrowedSample(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) returnBorrowedSamples(w http.ResponseWriter, r *http.Request) {
	var input store.BorrowedReturnInput
	if !decodeJSON(w, r, &input) {
		return
	}
	samples, err := a.store.ReturnBorrowedSamples(r.Context(), input)
	respond(w, http.StatusOK, samples, err)
}

func (a *api) extendBorrowedSamples(w http.ResponseWriter, r *http.Request) {
	var input store.BorrowedExtendInput
	if !decodeJSON(w, r, &input) {
		return
	}
	samples, err := a.store.ExtendBorrowedSamples(r.Context(), input)
	respond(w, http.StatusOK, samples, err)
}

func (a *api) uploadBorrowedPhoto(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	id, err := a.store.SaveBorrowedPhoto(r.Context(), header.Header.Get("Content-Type"), file)
	respond(w, http.StatusCreated, map[string]int64{"id": id}, err)
}

func (a *api) getBorrowedPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.GetBorrowedPhoto(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.servePhoto(w, r, photo)
}
