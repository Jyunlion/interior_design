package httpapi

import (
	"crypto/sha256"
	"encoding/base64"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

const waitPageStyle = `body{margin:0;padding:48px 20px;background:#f1f3f1;color:#1c2b2d;font:1.0625rem/1.6 system-ui,sans-serif;text-align:center}` +
	`h1{margin:0 0 12px;font-size:1.375rem}p{margin:0 auto 12px;max-width:24em}` +
	`a{display:inline-block;margin-top:12px;padding:12px 28px;border-radius:8px;background:#0e5e57;color:#fff;font-weight:600;text-decoration:none}`

var (
	waitPagePolicy = `default-src 'none'; style-src '` + styleHash(waitPageStyle) + `'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

	waitPage = `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>請等一分鐘再試</title>
<style>` + waitPageStyle + `</style>
</head>
<body>
<main>
<h1>請等一分鐘再試</h1>
<p>` + messages["too many share reads"] + `。</p>
<p>照片和檔案都還在，沒有壞掉。</p>
<a href="">再試一次</a>
</main>
</body>
</html>
`
)

func styleHash(style string) string {
	sum := sha256.Sum256([]byte(style))
	return "sha256-" + base64.StdEncoding.EncodeToString(sum[:])
}

func opensAsPage(r *http.Request) bool {
	if destination := r.Header.Get("Sec-Fetch-Dest"); destination != "" {
		return destination == "document"
	}
	return strings.Contains(r.Header.Get("Accept"), "text/html")
}

func refuseShareRead(w http.ResponseWriter, r *http.Request, wait time.Duration) {
	if !opensAsPage(r) {
		writeTooManyRequests(w, wait, "too many share reads")
		return
	}
	setRetryAfter(w, wait)
	w.Header().Set("Content-Security-Policy", waitPagePolicy)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusTooManyRequests)
	if _, err := io.WriteString(w, waitPage); err != nil {
		slog.Debug("write wait page", "error", err)
	}
}
