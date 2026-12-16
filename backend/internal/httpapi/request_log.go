package httpapi

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"runtime/debug"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	slowRequest           = 2 * time.Second
	manyQueriesRequest    = 100
	manyQueriesFullBackup = 300
)

var fullBackupPatterns = map[string]bool{"GET /api/export": true, "POST /api/jobs/daily-backup": true}

var secretSegmentParents = map[string]bool{"share": true, "share-links": true, "calendar": true}

var tokenLike = regexp.MustCompile(`^[A-Za-z0-9_-]{24,}(\.[A-Za-z0-9]+)?$`)

type responseRecorder struct {
	http.ResponseWriter
	status int
	err    error
}

func (r *responseRecorder) WriteHeader(status int) {
	if r.status == 0 {
		r.status = status
	}
	r.ResponseWriter.WriteHeader(status)
}

func (r *responseRecorder) Write(body []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	return r.ResponseWriter.Write(body)
}

func (r *responseRecorder) Unwrap() http.ResponseWriter {
	return r.ResponseWriter
}

func (r *responseRecorder) noteError(err error) {
	r.err = err
}

type errorNoter interface {
	noteError(err error)
}

func noteRequestError(w http.ResponseWriter, err error) bool {
	noter, ok := w.(errorNoter)
	if ok {
		noter.noteError(err)
	}
	return ok
}

func withRequestLog(next http.Handler, now func() time.Time) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		started := now()
		ctx, queries := store.WithQueryCount(r.Context())
		r = r.WithContext(ctx)
		recorder := &responseRecorder{ResponseWriter: w}
		defer func() {
			if recovered := recover(); recovered != nil {
				if err, ok := recovered.(error); ok && errors.Is(err, http.ErrAbortHandler) {
					panic(recovered)
				}
				recorder.err = fmt.Errorf("panic: %v", recovered)
				slog.Error("panic", "error", recorder.err.Error(), "stack", string(debug.Stack()), "path", redactPath(r.URL.Path))
				if recorder.status == 0 {
					writeError(recorder, http.StatusInternalServerError, "internal", "系統發生錯誤，請稍後再試")
				}
			}
			logRequest(r, recorder, now().Sub(started), queries())
		}()
		next.ServeHTTP(recorder, r)
	})
}

func logRequest(r *http.Request, recorder *responseRecorder, latency time.Duration, queries int64) {
	status := recorder.status
	if status == 0 {
		status = http.StatusOK
	}
	level, message, ok := requestLogLevel(status, latency, queries, manyQueriesFor(r.Pattern))
	if !ok {
		return
	}
	attrs := []any{slog.Group("httpRequest",
		slog.String("requestMethod", r.Method),
		slog.String("requestUrl", redactPath(r.URL.Path)),
		slog.Int("status", status),
		slog.String("latency", fmt.Sprintf("%.3fs", latency.Seconds())),
		slog.String("userAgent", r.UserAgent()),
	), slog.Int64("queries", queries)}
	if r.Pattern != "" {
		attrs = append(attrs, "pattern", r.Pattern)
	}
	if recorder.err != nil {
		attrs = append(attrs, "error", recorder.err.Error())
	}
	slog.Log(r.Context(), level, message, attrs...)
}

func manyQueriesFor(pattern string) int64 {
	if fullBackupPatterns[pattern] {
		return manyQueriesFullBackup
	}
	return manyQueriesRequest
}

func requestLogLevel(status int, latency time.Duration, queries, manyQueries int64) (slog.Level, string, bool) {
	switch {
	case status >= http.StatusInternalServerError:
		return slog.LevelError, "server error", true
	case latency > slowRequest:
		return slog.LevelWarn, "slow request", true
	case queries > manyQueries:
		return slog.LevelWarn, "many queries", true
	default:
		return slog.LevelInfo, "", false
	}
}

func redactPath(path string) string {
	segments := strings.Split(path, "/")
	for i, segment := range segments {
		if segment == "" {
			continue
		}
		if i > 0 && secretSegmentParents[segments[i-1]] || i == 2 && segments[1] == "s" || tokenLike.MatchString(segment) {
			segments[i] = "***" + extension(segment)
		}
	}
	return strings.Join(segments, "/")
}

func extension(segment string) string {
	if dot := strings.LastIndex(segment, "."); dot > 0 {
		return segment[dot:]
	}
	return ""
}
