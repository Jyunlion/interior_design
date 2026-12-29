package httpapi

import (
	"net/http"
	"net/url"
	"strings"
)

type fileErrorPage struct {
	http.ResponseWriter
	sharePath string
	replaced  bool
}

func withFileErrorPage(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if opensAsPage(r) {
			w = &fileErrorPage{ResponseWriter: w, sharePath: sharePathPrefix + url.PathEscape(r.PathValue("token"))}
		}
		next(w, r)
	}
}

func (p *fileErrorPage) WriteHeader(status int) {
	if status < http.StatusBadRequest || !strings.HasPrefix(p.Header().Get("Content-Type"), "application/json") {
		p.ResponseWriter.WriteHeader(status)
		return
	}
	p.replaced = true
	writeNoticePage(p.ResponseWriter, status, noticePage("檔案打不開", p.sharePath, "回到設計師給的頁面", fileErrorAdvice(status)))
}

func (p *fileErrorPage) Write(body []byte) (int, error) {
	if p.replaced {
		return len(body), nil
	}
	return p.ResponseWriter.Write(body)
}

func (p *fileErrorPage) Unwrap() http.ResponseWriter {
	return p.ResponseWriter
}

func (p *fileErrorPage) noteError(err error) {
	noteRequestError(p.ResponseWriter, err)
}

func fileErrorAdvice(status int) string {
	if status >= http.StatusInternalServerError {
		return "系統暫時讀不到這個檔案，請等一下再試一次。"
	}
	return "找不到這個檔案，請跟設計師說一聲，重新傳一次給您。"
}
