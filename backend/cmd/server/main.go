package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/applog"
	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/drawingreview"
	"github.com/Jyunlion/interior_design/backend/internal/httpapi"
	"github.com/Jyunlion/interior_design/backend/internal/linechat"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	defaultAddr    = ":8080"
	defaultDataDir = "./data"
	idleTimeout    = 620 * time.Second
)

func main() {
	slog.SetDefault(applog.New(os.Stdout))
	if err := run(); err != nil {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	photos, err := photoStore()
	if err != nil {
		return err
	}
	dataStore, err := store.Open(ctx, os.Getenv("DATABASE_URL"), photos)
	if err != nil {
		return err
	}
	defer func() { _ = dataStore.Close() }()

	password := os.Getenv("DESIGNER_PASSWORD")
	if password == "" {
		slog.Warn("DESIGNER_PASSWORD is not set; designer login is disabled")
	}

	server := &http.Server{
		Addr: listenAddr(),
		Handler: httpapi.NewRouter(httpapi.Config{
			Store:         dataStore,
			Password:      password,
			SecureCookies: os.Getenv("COOKIE_SECURE") == "true",
			StaticDir:     os.Getenv("STATIC_DIR"),
			Summarizer:    summarizer(),
			JobToken:      os.Getenv("JOB_TOKEN"),
			SiteLabel:     os.Getenv("SITE_LABEL"),
			OfflineOff:    os.Getenv("OFFLINE_APP") == "off",

			DrawingReviewer: drawingReviewer(),
		}),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       idleTimeout,
	}

	serveErr := make(chan error, 1)
	go func() {
		slog.Info("server listening", "addr", server.Addr)
		serveErr <- server.ListenAndServe()
	}()

	select {
	case err := <-serveErr:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return server.Shutdown(shutdownCtx)
}

func photoStore() (blob.Store, error) {
	prefix := os.Getenv("PHOTO_PREFIX")
	if bucket := os.Getenv("PHOTO_BUCKET"); bucket != "" {
		return blob.WithPrefix(blob.NewGCS(bucket), prefix), nil
	}
	dir, err := blob.NewDir(filepath.Join(envOr("DATA_DIR", defaultDataDir), "uploads"))
	if err != nil {
		return nil, err
	}
	return blob.WithPrefix(dir, prefix), nil
}

func summarizer() linechat.Summarizer {
	model := os.Getenv("DIGEST_MODEL")
	if apiKey := os.Getenv("GEMINI_API_KEY"); apiKey != "" {
		slog.Info("LINE digests use Gemini")
		return linechat.NewGeminiSummarizer(apiKey, model)
	}
	if apiKey := os.Getenv("ANTHROPIC_API_KEY"); apiKey != "" {
		slog.Info("LINE digests use Claude")
		return linechat.NewClaudeSummarizer(apiKey, model)
	}
	slog.Info("no AI key is set; LINE digests use the plain summarizer")
	return linechat.PlainSummarizer{}
}

func drawingReviewer() drawingreview.Reviewer {
	apiKey := os.Getenv("ANTHROPIC_API_KEY")
	if apiKey == "" {
		slog.Info("ANTHROPIC_API_KEY is not set; drawing reviews are disabled")
		return nil
	}
	return drawingreview.NewClaudeReviewer(apiKey, os.Getenv("DRAWING_REVIEW_MODEL"))
}

func listenAddr() string {
	if addr := os.Getenv("ADDR"); addr != "" {
		return addr
	}
	if port := os.Getenv("PORT"); port != "" {
		return ":" + port
	}
	return defaultAddr
}

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
