package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type portfolioOverview struct {
	Works      []store.PortfolioWork `json:"works"`
	Limit      int                   `json:"limit"`
	PhotoLimit int                   `json:"photoLimit"`
	Link       *store.PortfolioLink  `json:"link"`
	Sends      []store.PortfolioLink `json:"sends"`
}

type portfolioShareView struct {
	Kind   store.ShareKind   `json:"kind"`
	Studio *store.Studio     `json:"studio,omitempty"`
	Logo   *store.StudioLogo `json:"logo,omitempty"`
	Color  string            `json:"color,omitempty"`
	store.SharePortfolioContent
}

func (a *api) registerPortfolio(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/portfolio":                       a.getPortfolio,
		"POST /api/portfolio/works":                a.createPortfolioWork,
		"GET /api/portfolio/works/{id}":            portfolioWorkAction(a.store.GetPortfolioWork),
		"PUT /api/portfolio/works/{id}":            portfolioWorkInput(a.store.UpdatePortfolioWork),
		"DELETE /api/portfolio/works/{id}":         portfolioRemoval(a.store.DeletePortfolioWork),
		"POST /api/portfolio/works/{id}/publish":   portfolioWorkInput(a.store.PublishPortfolioWork),
		"DELETE /api/portfolio/works/{id}/publish": portfolioWorkAction(a.store.UnpublishPortfolioWork),
		"DELETE /api/portfolio/works/{id}/consent": portfolioWorkAction(a.store.WithdrawPortfolioConsent),
		"PUT /api/portfolio/order":                 a.orderPortfolio,
		"POST /api/portfolio/photos":               a.uploadPortfolioPhoto,
		"GET /api/portfolio/photos/{id}":           a.getPortfolioPhoto,
		"POST /api/portfolio/link":                 a.ensurePortfolioLink,
		"POST /api/portfolio/link/reset":           a.resetPortfolioLink,
		"DELETE /api/portfolio/link":               a.disablePortfolioLink,
		"POST /api/portfolio/sends":                a.sendPortfolio,
		"DELETE /api/portfolio/sends/{id}":         portfolioRemoval(a.store.DisablePortfolioSend),
		"GET /api/cases/{id}/portfolio-source":     a.getPortfolioSource,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("GET /api/share/{token}/portfolio-photos/{id}", a.limitShareFile(a.getSharePortfolioPhoto))
}

func portfolioWorkAction(act func(context.Context, int64) (store.PortfolioWork, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		work, err := act(r.Context(), id)
		respond(w, http.StatusOK, work, err)
	}
}

func portfolioWorkInput[T any](act func(context.Context, int64, T) (store.PortfolioWork, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var input T
		if !decodeJSON(w, r, &input) {
			return
		}
		work, err := act(r.Context(), id, input)
		respond(w, http.StatusOK, work, err)
	}
}

func portfolioRemoval(act func(context.Context, int64) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		respondNoContent(w, act(r.Context(), id))
	}
}

func respondNoContent(w http.ResponseWriter, err error) {
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) getPortfolio(w http.ResponseWriter, r *http.Request) {
	overview := portfolioOverview{Limit: store.MaxPortfolioWorks, PhotoLimit: store.MaxPortfolioPhotos}
	err := a.store.Together(r.Context(),
		readInto(&overview.Works, a.store.ListPortfolioWorks),
		readInto(&overview.Link, a.store.PortfolioMainLink),
		readInto(&overview.Sends, a.store.ListPortfolioSends),
	)
	respond(w, http.StatusOK, overview, err)
}

func (a *api) createPortfolioWork(w http.ResponseWriter, r *http.Request) {
	var input store.PortfolioWorkCreateInput
	if !decodeJSON(w, r, &input) {
		return
	}
	work, err := a.store.CreatePortfolioWork(r.Context(), input)
	respond(w, http.StatusCreated, work, err)
}

func (a *api) orderPortfolio(w http.ResponseWriter, r *http.Request) {
	var input store.PortfolioOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	works, err := a.store.OrderPortfolio(r.Context(), input)
	respond(w, http.StatusOK, works, err)
}

func (a *api) uploadPortfolioPhoto(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	id, err := a.store.SavePortfolioPhoto(r.Context(), header.Header.Get("Content-Type"), file)
	respond(w, http.StatusCreated, map[string]int64{"id": id}, err)
}

func (a *api) getPortfolioPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.GetPortfolioPhoto(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.servePhoto(w, r, photo)
}

func (a *api) ensurePortfolioLink(w http.ResponseWriter, r *http.Request) {
	link, err := a.store.EnsurePortfolioLink(r.Context())
	respond(w, http.StatusOK, link, err)
}

func (a *api) resetPortfolioLink(w http.ResponseWriter, r *http.Request) {
	link, err := a.store.ResetPortfolioLink(r.Context())
	respond(w, http.StatusOK, link, err)
}

func (a *api) disablePortfolioLink(w http.ResponseWriter, r *http.Request) {
	respondNoContent(w, a.store.DisablePortfolioLink(r.Context()))
}

func (a *api) sendPortfolio(w http.ResponseWriter, r *http.Request) {
	var input store.PortfolioSendInput
	if !decodeJSON(w, r, &input) {
		return
	}
	link, err := a.store.SendPortfolio(r.Context(), input)
	respond(w, http.StatusOK, link, err)
}

func (a *api) getPortfolioSource(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	source, err := a.store.PortfolioSource(r.Context(), id)
	respond(w, http.StatusOK, source, err)
}

func (a *api) servePortfolio(w http.ResponseWriter, r *http.Request, token string) bool {
	content, err := a.store.SharedPortfolio(r.Context(), token)
	if errors.Is(err, store.ErrNotFound) {
		return false
	}
	view := portfolioShareView{Kind: store.SharePortfolio, SharePortfolioContent: content}
	if err == nil {
		view.Studio, view.Color, err = a.studioWithColor(r.Context())
	}
	if err == nil {
		view.Logo, err = a.store.GetStudioLogo(r.Context())
	}
	if err == nil && !a.authenticated(r) {
		if err := a.store.RecordPortfolioOpen(r.Context(), token); err != nil {
			slog.Error("record portfolio open", "error", err)
		}
	}
	shareNoStore(w)
	respond(w, http.StatusOK, view, err)
	return true
}

func (a *api) getSharePortfolioPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.SharedPortfolioPhoto(r.Context(), r.PathValue("token"), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.servePhoto(w, r, photo)
}
