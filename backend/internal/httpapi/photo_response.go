package httpapi

import (
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/photometa"
)

const (
	shareAPIPrefix    = "/api/share/"
	photoCacheControl = "private, max-age=86400"
)

func photoUnchanged(w http.ResponseWriter, r *http.Request, version string) bool {
	etag := `"` + version + `"`
	w.Header().Set("ETag", etag)
	if !etagMatches(r.Header.Get("If-None-Match"), etag) {
		return false
	}
	w.Header().Set("Cache-Control", photoCacheControl)
	w.WriteHeader(http.StatusNotModified)
	return true
}

func writePhoto(w http.ResponseWriter, r *http.Request, reader io.ReadCloser, size int64, contentType, fileName string) {
	defer func() { _ = reader.Close() }()
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", inlineDisposition(fileName))
	w.Header().Set("Cache-Control", photoCacheControl)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	writeImage(w, r, reader, size)
}

func writeImage(w http.ResponseWriter, r *http.Request, reader io.Reader, size int64) {
	if strings.HasPrefix(r.URL.Path, shareAPIPrefix) && w.Header().Get("Content-Type") != "application/pdf" {
		writeWithoutMetadata(w, r, reader)
		return
	}
	if size > 0 {
		w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
	}
	_, _ = io.Copy(w, reader)
}

func writeWithoutMetadata(w http.ResponseWriter, r *http.Request, reader io.Reader) {
	err := photometa.Strip(w, reader)
	if err == nil {
		return
	}
	if r.Context().Err() == nil {
		slog.Warn("photo not shared", "path", redactPath(r.URL.Path), "error", err)
	}
	if !errors.Is(err, photometa.ErrUnreadable) {
		panic(http.ErrAbortHandler)
	}
	w.Header().Del("Content-Disposition")
	w.Header().Del("ETag")
	w.Header().Set("Cache-Control", "no-store")
	writeError(w, http.StatusNotFound, "unreadable_photo", "這張照片無法顯示")
}
