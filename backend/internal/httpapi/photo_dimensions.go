package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerPhotoDimensions(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/photo-dimensions":    listAction(a.store.CasePhotoDimensions),
		"POST /api/photos/{id}/dimensions/copies": listInput(a.store.CopyPhotoDimensions),
		"DELETE /api/photos/{id}/dimensions":      a.deletePhotoDimensions,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) deletePhotoDimensions(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeletePhotoDimensions(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) sharedPhotoDimensions(ctx context.Context, link store.ShareLink) ([]store.SharedPhotoDimensions, error) {
	items, err := a.store.CrewPhotoDimensions(ctx, link.CaseID)
	if err != nil {
		return nil, err
	}
	visible := []store.SharedPhotoDimensions{}
	for _, item := range items {
		photo, err := a.store.GetPhoto(ctx, item.PhotoID)
		if err != nil {
			return nil, err
		}
		if a.sharePhotoVisible(ctx, link, photo) {
			visible = append(visible, item)
		}
	}
	return visible, nil
}
