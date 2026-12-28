package httpapi

import (
	"bytes"
	"net/http"
)

const (
	offlineWorkerPath = "/sw.js"
	offlineWorkerFile = "sw.js"
	offlineAppHeader  = "X-Offline-App"

	homeScreenLinks = `<link rel="manifest" href="/app.webmanifest">` + "\n" +
		`<link rel="apple-touch-icon" href="/app-icon-180.png">` + "\n"
)

const offlineWorkerRemoval = `self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  const emptied = caches.keys().then((names) => Promise.all(names.map((name) => caches.delete(name))))
  event.waitUntil(emptied.then(() => self.registration.unregister()))
})
`

func (s *staticSite) serveOfflineWorker(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", revalidateCacheControl)
	body := []byte(offlineWorkerRemoval)
	if s.offlineOff {
		w.Header().Set(offlineAppHeader, "off")
	} else {
		built, err := s.root.ReadFile(offlineWorkerFile)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		body = built
	}
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	serveByContent(w, r, offlineWorkerFile, body)
}

func withHomeScreenLinks(index []byte) []byte {
	return bytes.Replace(index, []byte("</head>"), []byte(homeScreenLinks+"</head>"), 1)
}
