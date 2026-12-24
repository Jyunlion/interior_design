package httpapi

import (
	"net/http"
)

func (a *api) registerPhotoSpots(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/photo-spots":               listAction(a.store.CasePhotoSpots),
		"POST /api/cases/{id}/photo-spots":              listInput(a.store.CreatePhotoSpot),
		"PUT /api/photo-spots/{id}":                     listInput(a.store.RenamePhotoSpot),
		"DELETE /api/photo-spots/{id}":                  a.deletePhotoSpot,
		"POST /api/photo-spots/{id}/photos":             listInput(a.store.AddPhotoSpotPhoto),
		"DELETE /api/photo-spots/{id}/photos/{photoId}": a.removePhotoSpotPhoto,
		"POST /api/photo-spots/{id}/before-after":       listAction(a.store.PairPhotoSpot),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) deletePhotoSpot(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeletePhotoSpot(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) removePhotoSpotPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photoID, ok := pathID(w, r, "photoId")
	if !ok {
		return
	}
	spot, err := a.store.RemovePhotoSpotPhoto(r.Context(), id, photoID)
	respond(w, http.StatusOK, spot, err)
}
