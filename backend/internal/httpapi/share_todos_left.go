package httpapi

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareTodosLeft struct {
	Todos             json.RawMessage `json:"todos"`
	Appointments      json.RawMessage `json:"appointments"`
	DesignDateChanges json.RawMessage `json:"designDateChanges,omitempty"`
}

func (a *api) getShareTodosLeft(w http.ResponseWriter, r *http.Request) {
	body, ok := a.progressBodyWithoutVisit(w, r)
	if !ok {
		return
	}
	var view struct {
		Progress *shareTodosLeft `json:"progress"`
	}
	if err := json.Unmarshal(body, &view); err != nil {
		writeStoreError(w, err)
		return
	}
	if view.Progress == nil {
		writeStoreError(w, store.ErrNotFound)
		return
	}
	writeJSON(w, http.StatusOK, view.Progress)
}

func (a *api) progressBodyWithoutVisit(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	stamp := a.shareCache.stamp()
	link, ok := a.resolve(w, r)
	if !ok {
		return nil, false
	}
	if link.Kind != store.ShareProgress {
		writeStoreError(w, store.ErrNotFound)
		return nil, false
	}
	if hit, cached := a.shareCache.lookup(link.Token); cached {
		return hit.body, true
	}
	view, err := a.buildShareView(r.Context(), link)
	if err != nil {
		writeStoreError(w, err)
		return nil, false
	}
	body, err := json.Marshal(view)
	if err != nil {
		writeStoreError(w, err)
		return nil, false
	}
	body = append(body, '\n')
	a.shareCache.store(link.Token, body, stamp, time.Time{}, view.unseenDecideDays...)
	return body, true
}
