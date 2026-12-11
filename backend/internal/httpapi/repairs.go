package httpapi

import (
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

func (a *api) repairLink(w http.ResponseWriter, r *http.Request) (store.ShareLink, bool) {
	link, ok := a.resolve(w, r)
	if !ok {
		return store.ShareLink{}, false
	}
	if link.Kind != store.ShareProgress {
		writeError(w, http.StatusBadRequest, "not_repairable", "這個連結不能報修")
		return store.ShareLink{}, false
	}
	c, err := a.store.GetCase(r.Context(), link.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return store.ShareLink{}, false
	}
	if !c.CanReportRepair() {
		writeError(w, http.StatusConflict, "not_repairable", "完工驗收後才能在這裡報修")
		return store.ShareLink{}, false
	}
	return link, true
}

func (a *api) uploadSharePhoto(w http.ResponseWriter, r *http.Request) {
	link, ok := a.repairLink(w, r)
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
	photo, err := a.store.SaveClientPhoto(r.Context(), link.CaseID, header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": photo.ID})
}

func (a *api) reportRepair(w http.ResponseWriter, r *http.Request) {
	link, ok := a.repairLink(w, r)
	if !ok {
		return
	}
	var input store.RepairInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.CreateRepair(r.Context(), link.CaseID, input, requester(r, input.Name)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}
