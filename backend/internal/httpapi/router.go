package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"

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
}

type api struct {
	store         *store.Store
	password      string
	secureCookies bool
	summarizer    linechat.Summarizer
	jobToken      string
}

type healthResponse struct {
	Status string `json:"status"`
}

func NewRouter(cfg Config) http.Handler {
	summarizer := cfg.Summarizer
	if summarizer == nil {
		summarizer = linechat.PlainSummarizer{}
	}
	a := &api{store: cfg.Store, password: cfg.Password, secureCookies: cfg.SecureCookies, summarizer: summarizer, jobToken: cfg.JobToken}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", handleHealth)
	if cfg.Store != nil {
		a.registerAuth(mux)
		a.registerDesigner(mux)
		a.registerShare(mux)
		a.registerLineChat(mux)
	}
	if cfg.StaticDir != "" {
		mux.Handle("/", spaHandler(cfg.StaticDir))
	}
	return mux
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, healthResponse{Status: "ok"})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Error("encode response", "error", err)
	}
}
