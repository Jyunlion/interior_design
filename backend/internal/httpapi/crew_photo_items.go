package httpapi

import (
	"net/http"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type photoListsRequest struct {
	Lists []store.PhotoListInput `json:"lists"`
}

type shareCrewPhotoItem struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	PhotoIDs []int64 `json:"photoIds"`

	RemovableIDs []int64 `json:"removableIds,omitempty"`

	Answer     string `json:"answer,omitempty"`
	AskedAgain bool   `json:"askedAgain,omitempty"`
}

func (a *api) registerCrewPhotoItems(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/photo-lists":                          a.listPhotoLists,
		"PUT /api/photo-lists":                          a.replacePhotoLists,
		"DELETE /api/photo-lists":                       a.resetPhotoLists,
		"GET /api/cases/{id}/concealed-photos":          a.listConcealedPhotos,
		"POST /api/photo-items/{id}/photos":             a.addPhotoItemPhotos,
		"DELETE /api/photo-items/{id}/photos/{photoId}": a.removePhotoItemPhoto,
		"PUT /api/photo-items/{id}/waived":              a.setPhotoItemWaived,
		"POST /api/schedule/{id}/photos-needed":         a.askCrewForPhotosAgain,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/photo-items/{id}/photos", a.limitShareWrite(a.uploadCrewPhotoItemPhoto))
	mux.HandleFunc("POST /api/share/{token}/photo-items/{id}/photos/{photoId}/remove", a.limitShareWrite(a.removeCrewPhotoItemPhoto))
}

func onlyUndoable(photoIDs, undoable []int64) []int64 {
	return slices.DeleteFunc(slices.Clone(photoIDs), func(id int64) bool { return !slices.Contains(undoable, id) })
}

func removableDonePhotos(assignment store.CrewAssignment, undoable []int64) []int64 {
	return onlyUndoable(assignment.DonePhotoIDs(), undoable)
}

func shareCrewPhotoItems(assignment store.CrewAssignment, undoable []int64) []shareCrewPhotoItem {
	shared := []shareCrewPhotoItem{}
	for _, item := range assignment.PhotoItems {
		if !item.Waived {
			removable := onlyUndoable(item.PhotoIDs, undoable)
			shared = append(shared, shareCrewPhotoItem{ID: item.ID, Name: item.Name, PhotoIDs: item.PhotoIDs, RemovableIDs: removable, Answer: item.Answer, AskedAgain: item.AskedAgain})
		}
	}
	return shared
}

func (a *api) listPhotoLists(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ListPhotoLists(r.Context())
	respondTemplates(w, lists, err, viewPhotoList)
}

func (a *api) replacePhotoLists(w http.ResponseWriter, r *http.Request) {
	var request photoListsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	lists, err := a.store.ReplacePhotoLists(r.Context(), request.Lists)
	respondTemplates(w, lists, err, viewPhotoList)
}

func (a *api) resetPhotoLists(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ResetPhotoLists(r.Context())
	respondTemplates(w, lists, err, viewPhotoList)
}

func (a *api) listConcealedPhotos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	groups, err := a.store.ListConcealedPhotos(r.Context(), id)
	respond(w, http.StatusOK, groups, err)
}

func (a *api) addPhotoItemPhotos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewPhotoItemPhotosInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.AddCrewPhotoItemPhotos(r.Context(), id, input)
	respond(w, http.StatusOK, item, err)
}

func (a *api) removePhotoItemPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photoID, ok := pathID(w, r, "photoId")
	if !ok {
		return
	}
	item, err := a.store.RemoveCrewPhotoItemPhoto(r.Context(), id, photoID)
	respond(w, http.StatusOK, item, err)
}

func (a *api) setPhotoItemWaived(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewPhotoItemWaivedInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.SetCrewPhotoItemWaived(r.Context(), id, input)
	respond(w, http.StatusOK, item, err)
}

func (a *api) askCrewForPhotosAgain(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	assignment, err := a.store.AskCrewForPhotosAgain(r.Context(), id)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) uploadCrewPhotoItemPhoto(w http.ResponseWriter, r *http.Request) {
	_, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	a.shareUploads.Lock()
	photo, err := a.store.SaveCrewPhotoItemPhoto(r.Context(), assignment, id, header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": photo.ID})
}

func (a *api) removeCrewPhotoItemPhoto(w http.ResponseWriter, r *http.Request) {
	_, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photoID, ok := pathID(w, r, "photoId")
	if !ok {
		return
	}
	if err := a.store.RemoveOwnCrewPhotoItemPhoto(r.Context(), assignment, id, photoID); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) removeCrewDonePhoto(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	photoID, ok := pathID(w, r, "photoId")
	if !ok {
		return
	}
	if err := a.store.RemoveOwnCrewDonePhoto(r.Context(), assignment, photoID); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
