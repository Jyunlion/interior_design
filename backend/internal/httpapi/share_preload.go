package httpapi

import (
	"bytes"
	"encoding/json"
	"html"
	"net/http"
	"os"
	"path"
	"slices"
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
	gzipped []byte
}

func (s *staticSite) serveShareIndex(w http.ResponseWriter, r *http.Request, info os.FileInfo) {
	entry, ok := s.loadShareIndex(info)
	if !ok {
		http.NotFound(w, r)
		return
	}
	header := w.Header()
	header.Add("Vary", "Accept-Encoding")
	body := entry.body
	if entry.gzipped != nil && acceptsGzip(r.Header.Get("Accept-Encoding")) {
		header.Set("Content-Encoding", "gzip")
		body = entry.gzipped
	}
	http.ServeContent(w, r, spaIndex, info.ModTime(), bytes.NewReader(body))
}

func (s *staticSite) loadShareIndex(info os.FileInfo) (shareIndexEntry, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cached := s.shareIndex
	if cached.body != nil && cached.modTime.Equal(info.ModTime()) && cached.size == info.Size() {
		return cached, true
	}
	raw, err := s.root.ReadFile(spaIndex)
	if err != nil {
		return shareIndexEntry{}, false
	}
	body := withPreloadLinks(raw, s.sharePageAssets())
	entry := shareIndexEntry{modTime: info.ModTime(), size: info.Size(), body: body, gzipped: compressGzip(body)}
	s.shareIndex = entry
	return entry, true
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
