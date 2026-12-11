package httpapi

import (
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxClientErrorBytes   = 16 << 10
	maxClientErrorMessage = 1000
	maxClientErrorStack   = 4 << 10
	maxClientErrorURL     = 500
	maxClientUserAgent    = 300
)

var (
	clientErrorsPerIP = limitRule{burst: 5, every: time.Minute}
	clientErrorsTotal = limitRule{burst: 60, every: 5 * time.Second}
	clientErrorKinds  = map[string]bool{"error": true, "rejection": true, "render": true}
)

type ClientErrorInput struct {
	Kind    string `json:"kind"`
	Message string `json:"message"`
	Stack   string `json:"stack"`
	URL     string `json:"url"`
}

func (a *api) registerClientErrors(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/client-errors", a.reportClientError)
}

func (a *api) reportClientError(w http.ResponseWriter, r *http.Request) {
	allowed, wait := a.clientErrors.allow(
		limitKey{name: "ip:" + clientIP(r), rule: clientErrorsPerIP},
		limitKey{name: "all", rule: clientErrorsTotal},
	)
	if !allowed {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		writeError(w, http.StatusTooManyRequests, "too_many_requests", messages["too many share writes"])
		return
	}
	var input ClientErrorInput
	if !decodeJSONLimit(w, r, &input, maxClientErrorBytes) {
		return
	}
	if !clientErrorKinds[input.Kind] || strings.TrimSpace(input.Message) == "" {
		writeError(w, http.StatusBadRequest, "invalid", "資料格式錯誤")
		return
	}
	slog.Error("client error",
		"kind", input.Kind,
		"errorMessage", truncate(input.Message, maxClientErrorMessage),
		"stack", truncate(input.Stack, maxClientErrorStack),
		"url", truncate(redactURL(input.URL), maxClientErrorURL),
		"userAgent", truncate(r.UserAgent(), maxClientUserAgent),
	)
	w.WriteHeader(http.StatusNoContent)
}

func redactURL(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return redactPath(parsed.EscapedPath())
}

func truncate(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	cut := limit
	for cut > 0 && !utf8.RuneStart(text[cut]) {
		cut--
	}
	return text[:cut]
}
