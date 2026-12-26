package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type studioLogoResponse struct {
	Logo *store.StudioLogo `json:"logo"`
}

var shareKindsWithoutLogo = map[store.ShareKind]bool{
	store.ShareCrew:      true,
	store.ShareCrewPrice: true,
	store.ShareCrewAsk:   true,
	store.ShareSiteWall:  true,
	store.SharePunch:     true,
	store.SharePeer:      true,
}

func (a *api) registerStudioLogo(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/studio/logo", a.requireDesigner(a.getStudioLogo))
	mux.HandleFunc("PUT /api/studio/logo", a.requireDesigner(a.saveStudioLogo))
	mux.HandleFunc("DELETE /api/studio/logo", a.requireDesigner(a.deleteStudioLogo))
	mux.HandleFunc("GET /api/studio-logo/{version}", a.serveStudioLogo)
}

func (a *api) getStudioLogo(w http.ResponseWriter, r *http.Request) {
	logo, err := a.store.GetStudioLogo(r.Context())
	respond(w, http.StatusOK, studioLogoResponse{Logo: logo}, err)
}

func (a *api) saveStudioLogo(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxStudioLogoBytes+(1<<20))
	file, header, err := r.FormFile("logo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇標誌圖片（5 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	logo, err := a.store.SaveStudioLogo(r.Context(), header.Header.Get("Content-Type"), file)
	respond(w, http.StatusOK, studioLogoResponse{Logo: logo}, err)
}

func (a *api) deleteStudioLogo(w http.ResponseWriter, r *http.Request) {
	err := a.store.DeleteStudioLogo(r.Context())
	respond(w, http.StatusOK, studioLogoResponse{}, err)
}

func (a *api) serveStudioLogo(w http.ResponseWriter, r *http.Request) {
	version := r.PathValue("version")
	logo, err := a.store.StudioLogoFileByVersion(r.Context(), version)
	if err != nil {
		w.Header().Set("Cache-Control", "no-store")
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Cache-Control", hashedAssetCacheControl)
	w.Header().Set("Content-Type", logo.ContentType)
	w.Header().Set("Content-Length", strconv.Itoa(len(logo.Content)))
	_, _ = w.Write(logo.Content)
}
