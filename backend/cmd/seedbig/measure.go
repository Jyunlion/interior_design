package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"text/tabwriter"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/httpapi"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/jackc/pgx/v5"
)

const benchPassword = "seedbig-pass"

type queryCounter struct {
	count      atomic.Int64
	mu         sync.Mutex
	statements map[string]int
}

func (c *queryCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	c.count.Add(1)
	c.mu.Lock()
	if c.statements != nil {
		c.statements[strings.Join(strings.Fields(data.SQL), " ")]++
	}
	c.mu.Unlock()
	return ctx
}

func (c *queryCounter) record() {
	c.mu.Lock()
	c.statements = map[string]int{}
	c.mu.Unlock()
}

func (c *queryCounter) recorded() map[string]int {
	c.mu.Lock()
	defer c.mu.Unlock()
	statements := c.statements
	c.statements = nil
	return statements
}

func (c *queryCounter) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

type endpointResult struct {
	path      string
	status    int
	bytes     int
	firstMs   float64
	medianMs  float64
	queries   int64
	warmQuery int64
}

type benchClient struct {
	base    string
	client  *http.Client
	counter *queryCounter
}

func measure(ctx context.Context, dataStore *store.Store, counter *queryCounter, runs int, tracePath string, out io.Writer) error {
	server := httptest.NewServer(httpapi.NewRouter(httpapi.Config{Store: dataStore, Password: benchPassword}))
	defer server.Close()
	jar, err := cookiejar.New(nil)
	if err != nil {
		return err
	}
	bench := benchClient{base: server.URL, client: &http.Client{Jar: jar}, counter: counter}
	if err := bench.login(); err != nil {
		return err
	}
	caseID, quoteID, err := bench.busiestActiveCase()
	if err != nil {
		return err
	}
	progressToken, err := dataStore.EnsureShareLink(ctx, caseID, store.ShareProgress, caseID)
	if err != nil {
		return err
	}
	calendarToken, err := calendarFeedToken(ctx, dataStore)
	if err != nil {
		return err
	}
	if tracePath != "" {
		return bench.trace(expandPath(tracePath, caseID, quoteID), out)
	}
	results := make([]endpointResult, 0, len(benchPaths(caseID, quoteID, progressToken, calendarToken)))
	for _, path := range benchPaths(caseID, quoteID, progressToken, calendarToken) {
		result, err := bench.time(path, runs)
		if err != nil {
			return err
		}
		results = append(results, result)
	}
	writeResults(out, results)
	return nil
}

func benchPaths(caseID, quoteID int64, progressToken, calendarToken string) []string {
	month := time.Now().Format("2006-01")
	casePath := fmt.Sprintf("/api/cases/%d", caseID)
	paths := []string{
		"/api/cases",
		"/api/cases?archived=true",
		"/api/activity",
		"/api/todos/due",
		"/api/receivables",
		"/api/reports/monthly?month=" + month,
		"/api/cash-flow?days=60",
		"/api/search?q=" + "水電",
		"/api/search?q=" + url.QueryEscape("王12先生 水電"),
		"/api/search?q=" + url.QueryEscape("師傅3"),
		"/api/schedule?from=" + time.Now().AddDate(0, 0, -7).Format(time.DateOnly) + "&to=" + time.Now().AddDate(0, 0, 35).Format(time.DateOnly),
		"/api/calendar/" + calendarToken + ".ics",
		"/api/export",
		casePath,
	}
	for _, tab := range []string{"quotes", "change-orders", "payments", "site-logs", "expenses", "schedule", "todos", "client-todos", "selections", "punch-items", "settlement", "export"} {
		paths = append(paths, casePath+"/"+tab)
	}
	return append(paths, fmt.Sprintf("/api/quotes/%d", quoteID), "/api/share/"+progressToken)
}

func (b benchClient) login() error {
	response, err := b.client.Post(b.base+"/api/auth/login", "application/json", strings.NewReader(`{"password":"`+benchPassword+`"}`))
	if err != nil {
		return err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK && response.StatusCode != http.StatusNoContent {
		return fmt.Errorf("login: status %d", response.StatusCode)
	}
	return nil
}

func (b benchClient) busiestActiveCase() (int64, int64, error) {
	var cases []struct {
		ID int64 `json:"id"`
	}
	if err := b.getJSON("/api/cases", &cases); err != nil {
		return 0, 0, err
	}
	if len(cases) == 0 {
		return 0, 0, fmt.Errorf("no active cases; run with -seed first")
	}
	var quotes []struct {
		ID int64 `json:"id"`
	}
	if err := b.getJSON(fmt.Sprintf("/api/cases/%d/quotes", cases[0].ID), &quotes); err != nil {
		return 0, 0, err
	}
	if len(quotes) == 0 {
		return 0, 0, fmt.Errorf("case %d has no quotes", cases[0].ID)
	}
	return cases[0].ID, quotes[0].ID, nil
}

func (b benchClient) getJSON(path string, out any) error {
	response, err := b.client.Get(b.base + path)
	if err != nil {
		return err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("GET %s: status %d", path, response.StatusCode)
	}
	return json.NewDecoder(response.Body).Decode(out)
}

func (b benchClient) time(path string, runs int) (endpointResult, error) {
	result := endpointResult{path: path}
	durations := make([]float64, 0, runs)
	for run := range max(runs, 1) {
		before := b.counter.count.Load()
		started := time.Now()
		response, err := b.client.Get(b.base + path)
		if err != nil {
			return result, err
		}
		body, err := io.ReadAll(response.Body)
		_ = response.Body.Close()
		if err != nil {
			return result, err
		}
		elapsed := float64(time.Since(started).Microseconds()) / 1000
		queries := b.counter.count.Load() - before
		if run == 0 {
			result.status, result.bytes, result.firstMs, result.queries = response.StatusCode, len(body), elapsed, queries
		}
		result.warmQuery = queries
		durations = append(durations, elapsed)
	}
	slices.Sort(durations)
	result.medianMs = durations[len(durations)/2]
	return result, nil
}

func writeResults(out io.Writer, results []endpointResult) {
	table := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
	_, _ = fmt.Fprintln(table, "| endpoint\t| status\t| KB\t| first ms\t| median ms\t| queries\t| warm queries\t|")
	for _, r := range results {
		_, _ = fmt.Fprintf(table, "| %s\t| %d\t| %.0f\t| %.1f\t| %.1f\t| %d\t| %d\t|\n",
			r.path, r.status, float64(r.bytes)/1024, r.firstMs, r.medianMs, r.queries, r.warmQuery)
	}
	_ = table.Flush()
}

func calendarFeedToken(ctx context.Context, dataStore *store.Store) (string, error) {
	token, err := dataStore.CalendarFeedToken(ctx)
	if err != nil || token != "" {
		return token, err
	}
	return dataStore.RotateCalendarFeed(ctx)
}

func (b benchClient) trace(path string, out io.Writer) error {
	b.counter.record()
	response, err := b.client.Get(b.base + path)
	if err != nil {
		return err
	}
	_, _ = io.Copy(io.Discard, response.Body)
	_ = response.Body.Close()
	statements := b.counter.recorded()
	keys := make([]string, 0, len(statements))
	for statement := range statements {
		keys = append(keys, statement)
	}
	slices.SortFunc(keys, func(x, y string) int { return statements[y] - statements[x] })
	_, _ = fmt.Fprintf(out, "GET %s: status %d, %d distinct statements\n", path, response.StatusCode, len(keys))
	for _, statement := range keys {
		_, _ = fmt.Fprintf(out, "%6d  %s\n", statements[statement], truncate(statement, 180))
	}
	return nil
}

func truncate(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit]) + "…"
}

func expandPath(path string, caseID, quoteID int64) string {
	return strings.NewReplacer("{case}", fmt.Sprint(caseID), "{quote}", fmt.Sprint(quoteID)).Replace(path)
}
