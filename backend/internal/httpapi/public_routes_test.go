package httpapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"testing"
)

type publicRule string

const (
	limitedLogin   publicRule = "locked after repeated wrong passwords"
	ownSessionOnly publicRule = "touches only the caller's own session"
	jobTokenOnly   publicRule = "needs the job token"
	feedTokenOnly  publicRule = "needs the feed token, limited per address"
	limitedReports publicRule = "limited per address and in total, 16 KB body"
	publicImage    publicRule = "serves only the logo clients already see"
	noData         publicRule = "answers no studio data"
)

var publicRoutes = map[string]struct {
	rule   publicRule
	status int
}{
	"POST /api/auth/login":           {limitedLogin, http.StatusUnauthorized},
	"POST /api/auth/logout":          {ownSessionOnly, http.StatusOK},
	"GET /api/auth/me":               {ownSessionOnly, http.StatusOK},
	"POST /api/jobs/daily-backup":    {jobTokenOnly, http.StatusUnauthorized},
	"POST /api/jobs/daily-digest":    {jobTokenOnly, http.StatusUnauthorized},
	"GET /api/calendar/{file}":       {feedTokenOnly, http.StatusNotFound},
	"POST /api/client-errors":        {limitedReports, http.StatusBadRequest},
	"GET /api/studio-logo/{version}": {publicImage, http.StatusNotFound},
	"GET /api/health":                {noData, http.StatusOK},
}

var (
	registeredRoute   = regexp.MustCompile(`"((?:GET|HEAD|POST|PUT|PATCH|DELETE) /api/[^"\s]*)"`)
	anyMuxRoute       = regexp.MustCompile(`mux\.Handle(?:Func)?\(([^,]+),`)
	limitedShareWrite = regexp.MustCompile(`"((?:POST|PUT|PATCH|DELETE) /api/share/\{token\}[^"]*)", a\.(?:limitShareWrite|limitShareOpinion)\(`)
	limitedShareRead  = regexp.MustCompile(`"(GET /api/share/\{token\}[^"]*)", a\.(?:limitSharePage|limitShareFile)\(`)
	routePlaceholder  = regexp.MustCompile(`\{[a-zA-Z]+\}`)
)

func registeredRoutes(t *testing.T) []string {
	t.Helper()
	routes := []string{}
	for _, match := range registeredRoute.FindAllStringSubmatch(productionSources(t), -1) {
		routes = append(routes, match[1])
	}
	slices.Sort(routes)
	routes = slices.Compact(routes)
	if len(routes) < 300 {
		t.Fatalf("found only %d routes; the pattern no longer matches how routes are registered", len(routes))
	}
	return routes
}

func isShareRoute(route string) bool {
	return strings.Contains(route, " /api/share/{token}")
}

func (tc *testClient) strangerStatus(number int, route string) int {
	tc.t.Helper()
	method, path, _ := strings.Cut(route, " ")
	path = strings.ReplaceAll(path, "{token}", fmt.Sprintf("unknown-link-%d", number))
	request := httptest.NewRequest(method, routePlaceholder.ReplaceAllString(path, "1"), strings.NewReader("{}"))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Forwarded-For", fmt.Sprintf("198.51.%d.%d", number/250, number%250+1))
	recorder := httptest.NewRecorder()
	tc.server.Config.Handler.ServeHTTP(recorder, request)
	return recorder.Code
}

func TestStrangersReachOnlyTheListedRoutes(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	routes := registeredRoutes(t)
	for number, route := range routes {
		public, listed := publicRoutes[route]
		status := tc.strangerStatus(number, route)
		switch {
		case isShareRoute(route):
			if status < http.StatusBadRequest || status >= http.StatusInternalServerError || status == http.StatusUnauthorized {
				t.Errorf("%s with an unknown link answers %d, want a refusal", route, status)
			}
		case listed:
			if status != public.status {
				t.Errorf("%s (%s) answers a stranger %d, want %d", route, public.rule, status, public.status)
			}
		case status != http.StatusUnauthorized:
			t.Errorf("%s answers a stranger %d; require login, or give it a rule in publicRoutes", route, status)
		}
	}
	for route := range publicRoutes {
		if !slices.Contains(routes, route) {
			t.Errorf("%s is listed as public but no longer registered", route)
		}
	}
}

func TestEveryShareWriteIsRateLimited(t *testing.T) {
	t.Parallel()
	limited := map[string]bool{}
	for _, match := range limitedShareWrite.FindAllStringSubmatch(productionSources(t), -1) {
		limited[match[1]] = true
	}
	for _, route := range shareWriteRoutes(t) {
		if name := route.method + " " + route.path; !limited[name] {
			t.Errorf("%s is not wrapped by limitShareWrite or limitShareOpinion", name)
		}
	}
}

func TestEveryShareReadIsRateLimited(t *testing.T) {
	t.Parallel()
	limited := map[string]bool{}
	for _, match := range limitedShareRead.FindAllStringSubmatch(productionSources(t), -1) {
		limited[match[1]] = true
	}
	for _, route := range registeredRoutes(t) {
		limitedAsCalendar := strings.HasSuffix(route, ".ics")
		if strings.HasPrefix(route, "GET /api/share/{token}") && !limitedAsCalendar && !limited[route] {
			t.Errorf("%s is not wrapped by limitSharePage or limitShareFile", route)
		}
	}
}

func TestEveryRouteIsRegisteredWhereTheListCanSeeIt(t *testing.T) {
	t.Parallel()
	known := []string{"pattern", `"/"`}
	for _, match := range anyMuxRoute.FindAllStringSubmatch(productionSources(t), -1) {
		argument := strings.TrimSpace(match[1])
		if !slices.Contains(known, argument) && !registeredRoute.MatchString(argument) {
			t.Errorf("mux route %s is not a plain \"METHOD /api/...\" string, so the public route check cannot see it", argument)
		}
	}
}
