package httpapi

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/drawingreview"
	"github.com/Jyunlion/interior_design/backend/internal/linechat"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type Config struct {
	Store         *store.Store
	Password      string
	SecureCookies bool
	StaticDir     string
	Summarizer    linechat.Summarizer
	JobToken      string
	SiteLabel     string
	OfflineOff    bool

	bodyPaces *bodyPaces

	DrawingReviewer drawingreview.Reviewer
}

type api struct {
	store         *store.Store
	password      string
	secureCookies bool
	summarizer    linechat.Summarizer
	jobToken      string
	shareWrites   *writeLimiter
	shareUploads  sync.Mutex
	uploadRoom    uploadRoom
	logins        sync.Mutex
	clientErrors  *writeLimiter
	dataVersion   *dataVersion
	calendarCache *calendarFeedCache
	shareCache    *shareViewCache
	crewFeeds     *crewFeedCache

	drawingReviewer drawingreview.Reviewer
	drawingReviews  sync.Mutex
}

type healthResponse struct {
	Status    string `json:"status"`
	SiteLabel string `json:"siteLabel,omitempty"`
}

func NewRouter(cfg Config) http.Handler {
	summarizer := cfg.Summarizer
	if summarizer == nil {
		summarizer = linechat.PlainSummarizer{}
	}
	a := &api{store: cfg.Store, password: cfg.Password, secureCookies: cfg.SecureCookies, summarizer: summarizer, jobToken: cfg.JobToken, drawingReviewer: cfg.DrawingReviewer, uploadRoom: newUploadRoom()}
	if cfg.Store != nil {
		a.shareWrites = newWriteLimiter(cfg.Store.Now)
		a.dataVersion = &dataVersion{}
		a.calendarCache = newCalendarFeedCache(a.dataVersion, cfg.Store.Now)
		a.shareCache = newShareViewCache(a.dataVersion, cfg.Store.Now, shareCacheEntries)
		a.crewFeeds = newCrewFeedCache(a.dataVersion, cfg.Store.Now, shareCacheEntries)
	}
	a.clientErrors = newWriteLimiter(time.Now)
	mux := http.NewServeMux()
	shareMetas := func(*http.Request, string) shareMeta { return unknownShareMeta }
	studioColor := func(context.Context) (string, error) { return "", nil }
	mux.HandleFunc("GET /api/health", healthHandler(cfg.SiteLabel))
	a.registerClientErrors(mux)
	if cfg.Store != nil {
		shareMetas = a.shareMetaFor
		studioColor = a.store.StudioColor
		a.registerAuth(mux)
		a.registerDesigner(mux)
		a.registerSampleCase(mux)
		a.registerStudioLogo(mux)
		a.registerShare(mux)
		a.registerLineChat(mux)
		a.registerAutoBackup(mux)
	}
	if cfg.StaticDir != "" {
		mux.Handle("/", spaHandler(cfg.StaticDir, shareMetas, studioColor, cfg.OfflineOff))
	}
	var handler http.Handler = mux
	if a.dataVersion != nil {
		handler = withDataVersion(mux, a.dataVersion)
	}
	paces := defaultBodyPaces
	if cfg.bodyPaces != nil {
		paces = *cfg.bodyPaces
	}
	return withPacedBodies(withRequestLog(withSecurityHeaders(withCompressedAPI(handler)), time.Now), paces)
}

func healthHandler(siteLabel string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, healthResponse{Status: "ok", SiteLabel: siteLabel})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Error("encode response", "error", err)
	}
}
