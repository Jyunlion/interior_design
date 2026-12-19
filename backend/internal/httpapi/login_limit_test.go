package httpapi

import (
	"bytes"
	"net/http"
	"net/http/cookiejar"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) loginFrom(ip, password string, wantStatus int) http.Header {
	tc.t.Helper()
	body := `{"password":"` + password + `"}`
	request, err := http.NewRequest(http.MethodPost, tc.server.URL+"/api/auth/login", bytes.NewBufferString(body))
	if err != nil {
		tc.t.Fatalf("new request: %v", err)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Forwarded-For", "10.0.0.9, "+ip)
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Fatalf("login: %v", err)
	}
	_ = response.Body.Close()
	if response.StatusCode != wantStatus {
		tc.t.Fatalf("login from %s status = %d, want %d", ip, response.StatusCode, wantStatus)
	}
	return response.Header
}

func TestLoginLocksIPAfterRepeatedFailures(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	for i := 0; i < store.LoginFailureLimit; i++ {
		tc.loginFrom("203.0.113.1", "wrong", http.StatusUnauthorized)
	}

	header := tc.loginFrom("203.0.113.1", testPassword, http.StatusTooManyRequests)
	if header.Get("Retry-After") == "" {
		t.Fatal("missing Retry-After header")
	}
	tc.loginFrom("203.0.113.2", testPassword, http.StatusOK)

	*tc.clock = tc.clock.Add(store.LoginFailureWindow + time.Second)
	tc.loginFrom("203.0.113.1", testPassword, http.StatusOK)
}

func TestSuccessfulLoginClearsFailures(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	for i := 0; i < store.LoginFailureLimit-1; i++ {
		tc.loginFrom("203.0.113.5", "wrong", http.StatusUnauthorized)
	}
	tc.loginFrom("203.0.113.5", testPassword, http.StatusOK)
	tc.loginFrom("203.0.113.5", "wrong", http.StatusUnauthorized)
	tc.loginFrom("203.0.113.5", testPassword, http.StatusOK)
}

func TestClientIPUsesLastForwardedEntry(t *testing.T) {
	t.Parallel()
	request, _ := http.NewRequest(http.MethodGet, "/", strings.NewReader(""))
	request.RemoteAddr = "127.0.0.1:5555"
	if got := clientIP(request); got != "127.0.0.1" {
		t.Fatalf("clientIP = %q", got)
	}
	request.Header.Set("X-Forwarded-For", "1.1.1.1, 2.2.2.2")
	if got := clientIP(request); got != "2.2.2.2" {
		t.Fatalf("clientIP = %q", got)
	}
}

func TestLogoutAllEndsEverySession(t *testing.T) {
	t.Parallel()
	phone := newTestClient(t)
	phone.login()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	laptop := &testClient{t: t, server: phone.server, client: &http.Client{Jar: jar}, store: phone.store, clock: phone.clock}
	laptop.login()
	laptop.do(http.MethodGet, "/api/cases", nil, http.StatusOK, nil)

	phone.do(http.MethodPost, "/api/auth/logout-all", nil, http.StatusOK, nil)
	laptop.do(http.MethodGet, "/api/cases", nil, http.StatusUnauthorized, nil)
	phone.do(http.MethodGet, "/api/cases", nil, http.StatusUnauthorized, nil)
	phone.anonymous().do(http.MethodPost, "/api/auth/logout-all", nil, http.StatusUnauthorized, nil)
}
