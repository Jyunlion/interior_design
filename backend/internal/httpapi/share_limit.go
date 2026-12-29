package httpapi

import (
	"net/http"
	"strconv"
	"sync"
	"time"
)

type limitRule struct {
	burst int
	every time.Duration
}

var (
	shareWritesPerLink = limitRule{burst: 30, every: 20 * time.Second}
	shareWritesPerIP   = limitRule{burst: 60, every: 10 * time.Second}

	shareOpinionsPerLink = limitRule{burst: 120, every: 5 * time.Second}
	shareOpinionsPerIP   = limitRule{burst: 240, every: 5 * time.Second}

	sharePagesPerIP = limitRule{burst: 600, every: 200 * time.Millisecond}
	shareFilesPerIP = limitRule{burst: 3000, every: 50 * time.Millisecond}
)

const (
	limiterSweepSize = 10000
	longestLinkKey   = 64
)

type limitKey struct {
	name string
	rule limitRule
}

type writeLimiter struct {
	mu      sync.Mutex
	now     func() time.Time
	arrival map[string]time.Time
}

func newWriteLimiter(now func() time.Time) *writeLimiter {
	return &writeLimiter{now: now, arrival: map[string]time.Time{}}
}

func (l *writeLimiter) allow(keys ...limitKey) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.sweep(now)
	var wait time.Duration
	next := make([]time.Time, len(keys))
	for i, key := range keys {
		arrival := l.arrival[key.name]
		clockWentBack := arrival.Sub(now) > time.Duration(key.rule.burst)*key.rule.every
		if arrival.Before(now) || clockWentBack {
			arrival = now
		}
		tolerance := time.Duration(key.rule.burst-1) * key.rule.every
		if over := arrival.Sub(now) - tolerance; over > 0 {
			wait = max(wait, over)
		}
		next[i] = arrival.Add(key.rule.every)
	}
	if wait > 0 {
		return false, wait
	}
	for i, key := range keys {
		l.arrival[key.name] = next[i]
	}
	return true, 0
}

func (l *writeLimiter) sweep(now time.Time) {
	if len(l.arrival) < limiterSweepSize {
		return
	}
	for name, arrival := range l.arrival {
		if !arrival.After(now) {
			delete(l.arrival, name)
		}
	}
}

func linkKey(token string) string {
	return token[:min(len(token), longestLinkKey)]
}

func (a *api) limitShareWrite(next http.HandlerFunc) http.HandlerFunc {
	return a.limitShare("", shareWritesPerIP, shareWritesPerLink, next)
}

func (a *api) limitShareOpinion(next http.HandlerFunc) http.HandlerFunc {
	return a.limitShare("opinion-", shareOpinionsPerIP, shareOpinionsPerLink, next)
}

func (a *api) limitShare(purpose string, perIP, perLink limitRule, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if a.peerLink(r) {
			writeError(w, http.StatusForbidden, "read_only_link", "這是唯讀分享連結，無法修改資料")
			return
		}
		allowed, wait := a.shareWrites.allow(
			limitKey{name: purpose + "ip:" + clientIP(r), rule: perIP},
			limitKey{name: purpose + "link:" + linkKey(r.PathValue("token")), rule: perLink},
		)
		if !allowed {
			writeTooManyRequests(w, wait, "too many share writes")
			return
		}
		next(w, r)
	}
}

func writeTooManyRequests(w http.ResponseWriter, wait time.Duration, reason string) {
	setRetryAfter(w, wait)
	writeError(w, http.StatusTooManyRequests, "too_many_requests", messages[reason])
}

func setRetryAfter(w http.ResponseWriter, wait time.Duration) {
	w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
}

func (a *api) limitSharePage(next http.HandlerFunc) http.HandlerFunc {
	return a.limitShareRead(a.sharePageAllowed, next)
}

func (a *api) limitShareFile(next http.HandlerFunc) http.HandlerFunc {
	return a.limitShareRead(a.shareFileAllowed, withFileErrorPage(next))
}

func (a *api) sharePageAllowed(r *http.Request) (bool, time.Duration) {
	return a.shareWrites.allow(limitKey{name: "share-page-ip:" + clientIP(r), rule: sharePagesPerIP})
}

func (a *api) shareFileAllowed(r *http.Request) (bool, time.Duration) {
	return a.shareWrites.allow(limitKey{name: "share-file-ip:" + clientIP(r), rule: shareFilesPerIP})
}

func (a *api) limitShareRead(allow func(*http.Request) (bool, time.Duration), next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if allowed, wait := allow(r); !allowed {
			w.Header().Set("Cache-Control", "no-store")
			refuseShareRead(w, r, wait)
			return
		}
		next(w, r)
	}
}
