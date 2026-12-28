package httpapi

import (
	"bytes"
	"compress/gzip"
	"log/slog"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	hashedAssetCacheControl = "public, max-age=31536000, immutable"
	revalidateCacheControl  = "no-cache"
	spaIndex                = "index.html"
	assetsPrefix            = "assets/"
	sharePathPrefix         = "/s/"
	brotliExtension         = ".br"
)

var compressibleExtensions = map[string]bool{
	".css": true, ".html": true, ".js": true, ".json": true, ".mjs": true,
	".svg": true, ".txt": true, ".webmanifest": true, ".xml": true,
}

type gzipEntry struct {
	modTime time.Time
	size    int64
	body    []byte
}

type staticSite struct {
	root         *os.Root
	shareMetas   shareMetaLookup
	offlineOff   bool
	mu           sync.Mutex
	gzipped      map[string]gzipEntry
	preloadIndex preloadIndexEntry
	studioColor  studioColorLookup
	preview      coloredPreview
}

func spaHandler(dir string, shareMetas shareMetaLookup, studioColor studioColorLookup, offlineOff bool) http.Handler {
	root, err := os.OpenRoot(dir)
	if err != nil {
		slog.Error("open static dir", "dir", dir, "error", err)
		return http.NotFoundHandler()
	}
	return &staticSite{root: root, shareMetas: shareMetas, studioColor: studioColor, offlineOff: offlineOff, gzipped: map[string]gzipEntry{}}
}

func (s *staticSite) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		http.NotFound(w, r)
		return
	}
	if r.URL.Path == offlineWorkerPath {
		s.serveOfflineWorker(w, r)
		return
	}
	if color, ok := previewColorOf(r.URL.Path); ok {
		s.servePreview(w, r, color)
		return
	}
	name, info, ok := s.resolve(r.URL.Path)
	if !ok {
		w.Header().Set("Cache-Control", revalidateCacheControl)
		http.NotFound(w, r)
		return
	}
	header := w.Header()
	header.Set("Cache-Control", cacheControlFor(name))
	if path.Ext(name) == ".webmanifest" {
		header.Set("Content-Type", "application/manifest+json")
	}
	if name == spaIndex && strings.HasPrefix(r.URL.Path, sharePathPrefix) {
		s.serveShareIndex(w, r, info)
		return
	}
	if name == spaIndex {
		s.serveDesignerIndex(w, r, info)
		return
	}
	if compressibleExtensions[path.Ext(name)] {
		header.Add("Vary", "Accept-Encoding")
		if acceptsCoding(r.Header.Get("Accept-Encoding"), "br") && s.serveBrotli(w, r, name) {
			return
		}
		if acceptsGzip(r.Header.Get("Accept-Encoding")) {
			if body, ok := s.gzipBody(name, info); ok {
				header.Set("Content-Encoding", "gzip")
				http.ServeContent(w, r, name, info.ModTime(), bytes.NewReader(body))
				return
			}
		}
	}
	file, err := s.root.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer func() { _ = file.Close() }()
	http.ServeContent(w, r, name, info.ModTime(), file)
}

func (s *staticSite) resolve(urlPath string) (string, os.FileInfo, bool) {
	name := strings.TrimPrefix(filepath.ToSlash(filepath.Clean("/"+urlPath)), "/")
	if name != "" {
		if info, err := s.root.Stat(name); err == nil && !info.IsDir() {
			return name, info, true
		}
		if strings.HasPrefix(name, assetsPrefix) {
			return "", nil, false
		}
	}
	info, err := s.root.Stat(spaIndex)
	if err != nil || info.IsDir() {
		return "", nil, false
	}
	return spaIndex, info, true
}

func cacheControlFor(name string) string {
	if strings.HasPrefix(name, assetsPrefix) {
		return hashedAssetCacheControl
	}
	return revalidateCacheControl
}

func (s *staticSite) serveBrotli(w http.ResponseWriter, r *http.Request, name string) bool {
	if !strings.HasPrefix(name, assetsPrefix) {
		return false
	}
	file, err := s.root.Open(name + brotliExtension)
	if err != nil {
		return false
	}
	defer func() { _ = file.Close() }()
	info, err := file.Stat()
	if err != nil {
		return false
	}
	w.Header().Set("Content-Encoding", "br")
	http.ServeContent(w, r, name, info.ModTime(), file)
	return true
}

func acceptsGzip(acceptEncoding string) bool {
	return acceptsCoding(acceptEncoding, "gzip")
}

func acceptsCoding(acceptEncoding, wanted string) bool {
	for part := range strings.SplitSeq(acceptEncoding, ",") {
		coding, params, _ := strings.Cut(part, ";")
		if !strings.EqualFold(strings.TrimSpace(coding), wanted) {
			continue
		}
		return codingQuality(params) > 0
	}
	return false
}

func codingQuality(params string) float64 {
	for param := range strings.SplitSeq(params, ";") {
		key, value, _ := strings.Cut(strings.TrimSpace(param), "=")
		if strings.EqualFold(strings.TrimSpace(key), "q") {
			quality, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
			if err != nil {
				return 0
			}
			return quality
		}
	}
	return 1
}

func (s *staticSite) gzipBody(name string, info os.FileInfo) ([]byte, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if entry, ok := s.gzipped[name]; ok && entry.modTime.Equal(info.ModTime()) && entry.size == info.Size() {
		return entry.body, entry.body != nil
	}
	raw, err := s.root.ReadFile(name)
	if err != nil {
		return nil, false
	}
	body := compressGzip(raw)
	s.gzipped[name] = gzipEntry{modTime: info.ModTime(), size: info.Size(), body: body}
	return body, body != nil
}

func compressGzip(raw []byte) []byte {
	var buffer bytes.Buffer
	writer, err := gzip.NewWriterLevel(&buffer, gzip.BestCompression)
	if err != nil {
		return nil
	}
	if _, err := writer.Write(raw); err != nil {
		return nil
	}
	if err := writer.Close(); err != nil || buffer.Len() >= len(raw) {
		return nil
	}
	return buffer.Bytes()
}
