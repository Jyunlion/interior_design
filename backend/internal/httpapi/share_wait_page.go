package httpapi

import (
	"crypto/sha256"
	"encoding/base64"
	"html"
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

	waitPage = noticePage("請等一分鐘再試", "", "再試一次", messages["too many share reads"]+"。", "內容都還在，沒有壞掉。")
)

func noticePage(title, href, action string, lines ...string) string {
	return `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>` + title + `</title>
<style>` + waitPageStyle + `</style>
</head>
<body>
<main>
<h1>` + title + `</h1>
<p>` + strings.Join(lines, "</p>\n<p>") + `</p>
<a href="` + html.EscapeString(href) + `">` + action + `</a>
</main>
</body>
</html>
`
}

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
	writeNoticePage(w, http.StatusTooManyRequests, waitPage)
}

func writeNoticePage(w http.ResponseWriter, status int, page string) {
	w.Header().Set("Content-Security-Policy", waitPagePolicy)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	if _, err := io.WriteString(w, page); err != nil {
		slog.Debug("write notice page", "error", err)
	}
}
