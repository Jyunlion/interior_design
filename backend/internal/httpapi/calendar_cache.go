package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const calendarCacheTTL = 15 * time.Minute

type dataVersion struct{ value atomic.Uint64 }

func (v *dataVersion) current() uint64 { return v.value.Load() }

func (v *dataVersion) bump() { v.value.Add(1) }

type versionBumpingWriter struct {
	http.ResponseWriter
	version *dataVersion
	public  bool
	wrote   func() bool
	status  int
}

func (w *versionBumpingWriter) changedData() bool {
	return w.status < http.StatusBadRequest || !w.public || w.wrote()
}

func (w *versionBumpingWriter) bumpIfChanged() {
	if w.changedData() {
		w.version.bump()
	}
}

func (w *versionBumpingWriter) answering(status int) {
	if w.status == 0 {
		w.status = status
		w.bumpIfChanged()
	}
}

func (w *versionBumpingWriter) WriteHeader(status int) {
	w.answering(status)
	w.ResponseWriter.WriteHeader(status)
}

func (w *versionBumpingWriter) Write(body []byte) (int, error) {
	w.answering(http.StatusOK)
	return w.ResponseWriter.Write(body)
}

func (w *versionBumpingWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

func isReadOnlyMethod(method string) bool {
	return method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions
}

func leavesViewsUnchanged(r *http.Request) bool {
	return isReadOnlyMethod(r.Method) || strings.HasPrefix(r.URL.Path, "/api/auth/") || r.URL.Path == "/api/client-errors"
}

func withDataVersion(next http.Handler, version *dataVersion) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if leavesViewsUnchanged(r) {
			next.ServeHTTP(w, r)
			return
		}
		ctx, wrote := store.WithWriteWatch(r.Context())
		writer := &versionBumpingWriter{ResponseWriter: w, version: version, public: strings.HasPrefix(r.URL.Path, shareAPIPrefix), wrote: wrote}
		defer writer.bumpIfChanged()
		next.ServeHTTP(writer, r.WithContext(ctx))
	})
}

type calendarFeedBody struct {
	token   string
	body    []byte
	etag    string
	version uint64
	expires time.Time
}

type calendarFeedCache struct {
	mu      sync.Mutex
	version *dataVersion
	now     func() time.Time
	entry   *calendarFeedBody
}

func newCalendarFeedCache(version *dataVersion, now func() time.Time) *calendarFeedCache {
	return &calendarFeedCache{version: version, now: now}
}

func (c *calendarFeedCache) fresh() *calendarFeedBody {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.entry == nil || c.entry.version != c.version.current() || !c.now().Before(c.entry.expires) {
		c.entry = nil
		return nil
	}
	return c.entry
}

func (c *calendarFeedCache) store(token string, body []byte, version uint64) *calendarFeedBody {
	entry := &calendarFeedBody{token: token, body: body, etag: calendarETag(body), version: version, expires: c.now().Add(calendarCacheTTL)}
	c.mu.Lock()
	defer c.mu.Unlock()
	if version == c.version.current() {
		c.entry = entry
	}
	return entry
}

func (c *calendarFeedCache) clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entry = nil
	c.version.bump()
}

func (e *calendarFeedBody) matches(token string) bool {
	return token != "" && subtle.ConstantTimeCompare([]byte(e.token), []byte(token)) == 1
}

func calendarETag(body []byte) string {
	sum := sha256.Sum256(body)
	return `"` + hex.EncodeToString(sum[:16]) + `"`
}

func etagMatches(ifNoneMatch, etag string) bool {
	for _, candidate := range strings.Split(ifNoneMatch, ",") {
		candidate = strings.TrimPrefix(strings.TrimSpace(candidate), "W/")
		if candidate == "*" || candidate == etag {
			return true
		}
	}
	return false
}
