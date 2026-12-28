package main

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestRoutesAreReadFromTheServerSource(t *testing.T) {
	routes, err := readSource(filepath.Join("..", "..", "internal", "httpapi"), routePattern)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"/api/cases", "/api/cases/{id}", "/api/cases/{id}/payments", "/api/schedule", "/api/search", "/api/share/{token}", backupPath} {
		if !slices.Contains(routes, want) {
			t.Errorf("routes lack %s", want)
		}
	}
	for route := range pathsByRoute {
		if !slices.Contains(routes, route) {
			t.Errorf("no such route any more: %s", route)
		}
	}
	for resource := range tablesByResource {
		if !slices.ContainsFunc(routes, func(route string) bool { return strings.HasPrefix(route, "/api/"+resource+"/{id}") }) {
			t.Errorf("no route reads one of %s any more", resource)
		}
	}
	for _, route := range routes {
		if strings.Contains(route, "{") {
			continue
		}
		if len(pagesWithQueries(route, time.Now())) == 0 {
			t.Errorf("no page for %s", route)
		}
	}
}

func TestLinkKindsAreReadFromTheStoreSource(t *testing.T) {
	kinds, err := readSource(filepath.Join("..", "..", "internal", "store"), linkKindPattern)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"quote", "progress", "crew", "peer", "portfolio"} {
		if !slices.Contains(kinds, want) {
			t.Errorf("link kinds %q lack %s", kinds, want)
		}
	}
}

func TestOnlyAFewRefusedPagesOfARouteAreKept(t *testing.T) {
	pages, got := []page{}, answers{}
	for _, path := range []string{"/1", "/2", "/3", "/4", "/5"} {
		pages = append(pages, page{route: "/{id}", path: path})
		got[path] = answer{status: 404}
	}
	got["/5"] = answer{status: 200}
	kept := []string{}
	for _, page := range worthComparing(pages, got) {
		kept = append(kept, page.path)
	}
	if !slices.Equal(kept, []string{"/1", "/2", "/5"}) {
		t.Fatalf("kept %q", kept)
	}
}

func TestPagesAskForTheDaysAroundToday(t *testing.T) {
	now := time.Date(2027, 1, 15, 3, 0, 0, 0, time.UTC)
	for route, want := range map[string][]string{
		"/api/schedule":           {"/api/schedule?from=2027-01-08&to=2027-02-19"},
		"/api/reports/monthly":    {"/api/reports/monthly?month=2027-01", "/api/reports/monthly?month=2026-12"},
		"/api/reports/tax-period": {"/api/reports/tax-period?period=2027-01"},
		"/api/cases":              {"/api/cases", "/api/cases?archived=true"},
		"/api/leads":              {"/api/leads"},
	} {
		got := []string{}
		for _, page := range pagesWithQueries(route, now) {
			got = append(got, page.path)
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s: got %q, want %q", route, got, want)
		}
	}
}

func TestOnlyLocalDatabasesAreAccepted(t *testing.T) {
	for url, accepted := range map[string]bool{
		"postgres://postgres@localhost:5432/app":                    true,
		"postgres://postgres@127.0.0.1/app":                         true,
		"postgres://postgres@[::1]:5432/app":                        true,
		"postgres://u:p@ep-x.us-east-2.aws.neon.tech/app":           false,
		"postgres://postgres@localhost/app?host=ep-x.aws.neon.tech": false,
		"host=ep-x.aws.neon.tech dbname=app":                        false,
		"":                                                          false,
	} {
		if _, err := localDatabase(url); (err == nil) != accepted {
			t.Errorf("%q: error %v", url, err)
		}
	}
}
