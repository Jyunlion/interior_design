package httpapi

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"os"
	"path"
	"slices"
	"strings"
	"time"
)

const (
	viteManifestPath = ".vite/manifest.json"
	sharePageSource  = "src/pages/SharePage.tsx"
)

type viteChunk struct {
	File    string   `json:"file"`
	IsEntry bool     `json:"isEntry"`
	Imports []string `json:"imports"`
	CSS     []string `json:"css"`
}

type shareIndexEntry struct {
	modTime time.Time
	size    int64
	body    []byte
}

func (s *staticSite) serveShareIndex(w http.ResponseWriter, r *http.Request, info os.FileInfo) {
	index, ok := s.loadShareIndex(info)
	if !ok {
		http.NotFound(w, r)
		return
	}
	meta := s.shareMetas(r.Context(), strings.TrimPrefix(r.URL.Path, sharePathPrefix))
	body := withShareMeta(index, meta.tags(requestOrigin(r)+"/"+sharePreviewImage))
	etag := fmt.Sprintf("%x", sha256.Sum256(body))[:32]
	header := w.Header()
	header.Set("X-Robots-Tag", "noindex")
	header.Add("Vary", "Accept-Encoding")
	if acceptsGzip(r.Header.Get("Accept-Encoding")) {
		if gzipped := compressGzip(body); gzipped != nil {
			header.Set("Content-Encoding", "gzip")
			body, etag = gzipped, etag+"-gzip"
		}
	}
	header.Set("ETag", `"`+etag+`"`)
	http.ServeContent(w, r, spaIndex, time.Time{}, bytes.NewReader(body))
}

func (s *staticSite) loadShareIndex(info os.FileInfo) ([]byte, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cached := s.shareIndex
	if cached.body != nil && cached.modTime.Equal(info.ModTime()) && cached.size == info.Size() {
		return cached.body, true
	}
	raw, err := s.root.ReadFile(spaIndex)
	if err != nil {
		return nil, false
	}
	body := withPreloadLinks(raw, s.sharePageAssets())
	s.shareIndex = shareIndexEntry{modTime: info.ModTime(), size: info.Size(), body: body}
	return body, true
}

func (s *staticSite) sharePageAssets() []string {
	raw, err := s.root.ReadFile(viteManifestPath)
	if err != nil {
		return nil
	}
	var manifest map[string]viteChunk
	if err := json.Unmarshal(raw, &manifest); err != nil {
		return nil
	}
	return chunkAssets(manifest, sharePageSource)
}

func chunkAssets(manifest map[string]viteChunk, key string) []string {
	var assets []string
	seen := map[string]bool{}
	var visit func(string)
	visit = func(key string) {
		chunk, ok := manifest[key]
		if !ok || chunk.IsEntry || seen[key] {
			return
		}
		seen[key] = true
		assets = append(assets, chunk.File)
		for _, css := range chunk.CSS {
			if !slices.Contains(assets, css) {
				assets = append(assets, css)
			}
		}
		for _, imported := range chunk.Imports {
			visit(imported)
		}
	}
	visit(key)
	return assets
}

func withPreloadLinks(index []byte, assets []string) []byte {
	headEnd := bytes.Index(index, []byte("</head>"))
	if headEnd < 0 || len(assets) == 0 {
		return index
	}
	var links bytes.Buffer
	for _, asset := range assets {
		href := html.EscapeString("/" + asset)
		if path.Ext(asset) == ".css" {
			links.WriteString(`<link rel="stylesheet" crossorigin href="` + href + `">` + "\n")
			continue
		}
		links.WriteString(`<link rel="modulepreload" crossorigin href="` + href + `">` + "\n")
	}
	out := make([]byte, 0, len(index)+links.Len())
	out = append(out, index[:headEnd]...)
	out = append(out, links.Bytes()...)
	return append(out, index[headEnd:]...)
}
