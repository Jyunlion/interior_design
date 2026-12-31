package httpapi

import (
	"io"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerRepairs(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/repairs":    a.listRepairs,
		"POST /api/repairs/{id}/handled": a.markRepairHandled,
		"POST /api/repairs/{id}/reopen":  a.reopenRepair,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/photos", a.limitShareWrite(a.uploadSharePhoto))
	mux.HandleFunc("POST /api/share/{token}/repairs", a.limitShareWrite(a.reportRepair))
}

func (a *api) listRepairs(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	repairs, err := a.store.ListRepairs(r.Context(), id)
	respond(w, http.StatusOK, repairs, err)
}

func (a *api) markRepairHandled(w http.ResponseWriter, r *http.Request) {
	a.setRepairHandled(w, r, true)
}

func (a *api) reopenRepair(w http.ResponseWriter, r *http.Request) {
	a.setRepairHandled(w, r, false)
}

func (a *api) setRepairHandled(w http.ResponseWriter, r *http.Request, handled bool) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	repair, err := a.store.SetRepairHandled(r.Context(), id, handled)
	respond(w, http.StatusOK, repair, err)
}

func (a *api) progressLinkFor(w http.ResponseWriter, r *http.Request, allowed func(store.Case) bool, refusal string) (store.ShareLink, bool) {
	link, ok := a.resolve(w, r)
	if !ok {
		return store.ShareLink{}, false
	}
	if link.Kind != store.ShareProgress {
		writeError(w, http.StatusBadRequest, "not_repairable", "這個連結不能回報")
		return store.ShareLink{}, false
	}
	c, err := a.store.GetCase(r.Context(), link.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return store.ShareLink{}, false
	}
	if !allowed(c) {
		writeError(w, http.StatusConflict, "not_repairable", refusal)
		return store.ShareLink{}, false
	}
	return link, true
}

func anyClientReport(store.Case) bool {
	return true
}

func (a *api) uploadSharePhoto(w http.ResponseWriter, r *http.Request) {
	link, ok := a.clientUploadLink(w, r)
	if !ok {
		return
	}
	a.receiveSharedPhoto(w, r, choosePhotoPrompt, func(contentType string, file io.Reader) (int64, error) {
		photo, err := a.store.SaveClientPhoto(r.Context(), link.CaseID, contentType, file)
		return photo.ID, err
	})
}

func (a *api) reportRepair(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, store.Case.CanReportRepair, "完工驗收後才能在這裡報修")
	if !ok {
		return
	}
	var input store.RepairInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.CreateRepair(r.Context(), link.CaseID, input, requester(r, input.Name), sentKey(r)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}
