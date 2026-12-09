package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"log/slog"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const sessionCookie = "session"

type loginRequest struct {
	Password string `json:"password"`
}

type meResponse struct {
	Authenticated bool `json:"authenticated"`
}

func (a *api) registerAuth(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/login", a.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", a.handleLogout)
	mux.HandleFunc("GET /api/auth/me", a.handleMe)
}

func (a *api) handleLogin(w http.ResponseWriter, r *http.Request) {
	var request loginRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	if a.password == "" {
		writeError(w, http.StatusServiceUnavailable, "not_configured", "尚未設定登入密碼（DESIGNER_PASSWORD）")
		return
	}
	if !passwordMatches(request.Password, a.password) {
		time.Sleep(500 * time.Millisecond)
		writeError(w, http.StatusUnauthorized, "wrong_password", "密碼錯誤")
		return
	}
	token, err := a.store.CreateSession(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookie,
		Value:    token,
		Path:     "/",
		MaxAge:   int(store.SessionLifetime.Seconds()),
		HttpOnly: true,
		Secure:   a.secureCookies,
		SameSite: http.SameSiteLaxMode,
	})
	writeJSON(w, http.StatusOK, meResponse{Authenticated: true})
}

func (a *api) handleLogout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(sessionCookie); err == nil {
		if err := a.store.DeleteSession(r.Context(), cookie.Value); err != nil {
			slog.Error("delete session", "error", err)
		}
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: a.secureCookies, SameSite: http.SameSiteLaxMode})
	writeJSON(w, http.StatusOK, meResponse{Authenticated: false})
}

func (a *api) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, meResponse{Authenticated: a.authenticated(r)})
}

func (a *api) authenticated(r *http.Request) bool {
	cookie, err := r.Cookie(sessionCookie)
	if err != nil || cookie.Value == "" {
		return false
	}
	valid, err := a.store.SessionValid(r.Context(), cookie.Value)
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
