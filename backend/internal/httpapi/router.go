package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type Config struct {
	Store         *store.Store
	Password      string
	SecureCookies bool
	StaticDir     string
}

type api struct {
	store         *store.Store
	password      string
	secureCookies bool
}

type healthResponse struct {
	Status string `json:"status"`
}

func NewRouter(cfg Config) http.Handler {
	a := &api{store: cfg.Store, password: cfg.Password, secureCookies: cfg.SecureCookies}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", handleHealth)
	if cfg.Store != nil {
		a.registerAuth(mux)
		a.registerDesigner(mux)
		a.registerShare(mux)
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
