package httpapi

import (
	"compress/gzip"
	"net/http"
	"strings"
	"sync"
)

const minCompressedBytes = 1024

var apiGzipWriters = sync.Pool{New: func() any {
	writer, _ := gzip.NewWriterLevel(nil, gzip.BestSpeed)
	return writer
}}

type compressingWriter struct {
	http.ResponseWriter
	status  int
	started bool
	gzip    *gzip.Writer
}

func withCompressedAPI(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || !strings.HasPrefix(r.URL.Path, "/api/") || !acceptsGzip(r.Header.Get("Accept-Encoding")) {
			next.ServeHTTP(w, r)
			return
		}
		compressing := &compressingWriter{ResponseWriter: w}
		next.ServeHTTP(compressing, r)
		compressing.finish()
	})
}

func (c *compressingWriter) WriteHeader(status int) {
	if c.status != 0 || c.started {
		return
	}
	if status != http.StatusOK || !c.compressible() {
		c.started = true
		c.ResponseWriter.WriteHeader(status)
		return
	}
	c.status = status
	c.Header().Add("Vary", "Accept-Encoding")
}

func (c *compressingWriter) Write(body []byte) (int, error) {
	if c.status == 0 && !c.started {
		c.WriteHeader(http.StatusOK)
	}
	if !c.started {
		c.start(len(body) >= minCompressedBytes)
	}
	if c.gzip != nil {
		return c.gzip.Write(body)
	}
	return c.ResponseWriter.Write(body)
}

func (c *compressingWriter) start(compress bool) {
	c.started = true
	if compress {
		c.Header().Del("Content-Length")
		c.Header().Set("Content-Encoding", "gzip")
		c.gzip = apiGzipWriters.Get().(*gzip.Writer)
		c.gzip.Reset(c.ResponseWriter)
	}
	c.ResponseWriter.WriteHeader(c.status)
}

func (c *compressingWriter) finish() {
	if c.status != 0 && !c.started {
		c.start(false)
	}
	if c.gzip != nil {
		_ = c.gzip.Close()
		apiGzipWriters.Put(c.gzip)
		c.gzip = nil
	}
}

func (c *compressingWriter) compressible() bool {
	contentType, _, _ := strings.Cut(c.Header().Get("Content-Type"), ";")
	return contentType == "application/json" && c.Header().Get("Content-Encoding") == ""
}

func (c *compressingWriter) noteError(err error) {
	noteRequestError(c.ResponseWriter, err)
}

func (c *compressingWriter) Unwrap() http.ResponseWriter {
	return c.ResponseWriter
}
