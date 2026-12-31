package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	sessionCookie     = "session"
	householdIPv6Bits = 64
	maxLoginBytes     = 4 << 10
)

type loginRequest struct {
	Password string `json:"password"`
}

type meResponse struct {
	Authenticated bool               `json:"authenticated"`
	MessageStyle  store.MessageStyle `json:"messageStyle,omitzero"`
}

func (a *api) registerAuth(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/login", a.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", a.handleLogout)
	mux.HandleFunc("GET /api/auth/me", a.handleMe)
}

func (a *api) handleLogin(w http.ResponseWriter, r *http.Request) {
	var request loginRequest
	if !decodeJSONLimit(w, r, &request, maxLoginBytes) {
		return
	}
	if a.password == "" {
		writeError(w, http.StatusServiceUnavailable, "not_configured", "尚未設定登入密碼（DESIGNER_PASSWORD）")
		return
	}
	if !a.passwordAccepted(w, r, clientIP(r), request.Password) {
		return
	}
	token, err := a.store.CreateSession(r.Context(), a.password)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure follows COOKIE_SECURE so local http development can log in
		Name:     sessionCookie,
		Value:    token,
		Path:     "/",
		MaxAge:   int(store.SessionLifetime.Seconds()),
		HttpOnly: true,
		Secure:   a.secureCookies,
		SameSite: http.SameSiteLaxMode,
	})
	a.writeSignedIn(w, r)
}

func (a *api) passwordAccepted(w http.ResponseWriter, r *http.Request, ip, given string) bool {
	if a.loginLocked(w, r, ip) {
		return false
	}
	accepted, answered := a.checkPassword(w, r, ip, given)
	if !accepted && !answered {
		time.Sleep(500 * time.Millisecond)
		writeError(w, http.StatusUnauthorized, "wrong_password", "密碼錯誤")
	}
	return accepted
}

func (a *api) checkPassword(w http.ResponseWriter, r *http.Request, ip, given string) (accepted, answered bool) {
	a.logins.Lock()
	defer a.logins.Unlock()
	if a.loginLocked(w, r, ip) {
		return false, true
	}
	if !passwordMatches(given, a.password) {
		if err := a.store.RecordLoginFailure(r.Context(), ip); err != nil {
			slog.Error("record login failure", "error", err)
		}
		return false, false
	}
	if err := a.store.ClearLoginFailures(r.Context(), ip); err != nil {
		slog.Error("clear login failures", "error", err)
	}
	return true, false
}

func (a *api) loginLocked(w http.ResponseWriter, r *http.Request, ip string) bool {
	retryAt, err := a.store.LoginRetryAt(r.Context(), ip)
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	if retryAt != nil {
		writeTooManyAttempts(w, retryAt.Sub(a.store.Now()))
		return true
	}
	return false
}

func (a *api) handleLogout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(sessionCookie); err == nil {
		if err := a.store.DeleteSession(r.Context(), cookie.Value); err != nil {
			slog.Error("delete session", "error", err)
		}
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1, //nolint:gosec // Secure follows COOKIE_SECURE
		HttpOnly: true, Secure: a.secureCookies, SameSite: http.SameSiteLaxMode})
	writeJSON(w, http.StatusOK, meResponse{Authenticated: false})
}

func (a *api) logoutAll(w http.ResponseWriter, r *http.Request) {
	if err := a.store.DeleteAllSessions(r.Context()); err != nil {
		writeStoreError(w, err)
		return
	}
	a.handleLogout(w, r)
}

func (a *api) handleMe(w http.ResponseWriter, r *http.Request) {
	if !a.authenticated(r) {
		writeJSON(w, http.StatusOK, meResponse{})
		return
	}
	a.writeSignedIn(w, r)
}

func (a *api) writeSignedIn(w http.ResponseWriter, r *http.Request) {
	style, err := a.store.MessageStyle(r.Context())
	respond(w, http.StatusOK, meResponse{Authenticated: true, MessageStyle: style}, err)
}

func (a *api) authenticated(r *http.Request) bool {
	cookie, err := r.Cookie(sessionCookie)
	if err != nil || cookie.Value == "" {
		return false
	}
	valid, err := a.store.SessionValid(r.Context(), cookie.Value, a.password)
	if err != nil {
		slog.Error("check session", "error", err)
		return false
	}
	return valid
}

func (a *api) requireDesigner(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !a.authenticated(r) {
			writeError(w, http.StatusUnauthorized, "unauthenticated", "請先登入")
			return
		}
		next(w, r)
	}
}

func passwordMatches(given, expected string) bool {
	givenHash := sha256.Sum256([]byte(given))
	expectedHash := sha256.Sum256([]byte(expected))
	return subtle.ConstantTimeCompare(givenHash[:], expectedHash[:]) == 1
}

func writeTooManyAttempts(w http.ResponseWriter, wait time.Duration) {
	seconds := int(wait.Seconds()) + 1
	minutes := (seconds + 59) / 60
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	writeError(w, http.StatusTooManyRequests, "too_many_attempts", fmt.Sprintf("密碼錯誤次數過多，請 %d 分鐘後再試", minutes))
}

func clientIP(r *http.Request) string {
	address := clientAddress(r)
	parsed, err := netip.ParseAddr(address)
	if err != nil {
		return address
	}
	parsed = parsed.Unmap().WithZone("")
	if parsed.Is4() {
		return parsed.String()
	}
	return netip.PrefixFrom(parsed, householdIPv6Bits).Masked().String()
}

func clientAddress(r *http.Request) string {
	if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
		entries := strings.Split(forwarded, ",")
		if last := strings.TrimSpace(entries[len(entries)-1]); last != "" {
			return last
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
