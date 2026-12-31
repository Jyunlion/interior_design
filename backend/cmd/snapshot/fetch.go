package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

var caseTabs = []string{
	"quotes", "quote-sources", "change-orders", "payments", "deposits", "site-logs", "expenses", "schedule", "todos",
	"client-todos", "client-requests", "crew-requests", "crew-issues", "crew-claims", "crew-last-pay", "appointments", "design-steps", "estimates", "needs", "outlets", "outlets/sources", "cabinets", "cabinets/sources", "lights", "lights/sources", "doors", "doors/sources", "aircons", "aircons/sources", "surfaces",
	"selection-orders", "material-orders", "concealed-photos", "drawing-views", "selections", "selection-take-backs",
	"punch-items", "settlement", "link-opens", "finish-changes", "documents", "measurements", "meetings", "repairs",
	"warranty-items", "peer-link", "line-days", "export",
}

const maxRateLimitWait = 90 * time.Second

type fetcher struct {
	base       string
	designer   *http.Client
	public     *http.Client
	outDir     string
	normalizer normalizer
	tokens     map[string]bool
	fetched    int
	progress   io.Writer
}

type fetchOptions struct {
	baseURL     string
	password    string
	outDir      string
	databaseURL string
	today       time.Time
	dropKeys    []string
}

func runFetch(ctx context.Context, opts fetchOptions, progress io.Writer) error {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(opts.outDir, 0o750); err != nil {
		return err
	}
	f := &fetcher{
		base:       strings.TrimRight(opts.baseURL, "/"),
		designer:   &http.Client{Jar: jar, Timeout: 5 * time.Minute},
		public:     &http.Client{Timeout: time.Minute},
		outDir:     opts.outDir,
		normalizer: newNormalizer(opts.dropKeys, strings.TrimRight(opts.baseURL, "/")),
		tokens:     map[string]bool{},
		progress:   progress,
	}
	if err := f.login(opts.password); err != nil {
		return err
	}
	if err := f.fetchDesigner(opts.today); err != nil {
		return err
	}
	extra := []string{}
	if opts.databaseURL != "" {
		extra, err = f.addDatabaseTokens(ctx, opts.databaseURL)
		if err != nil {
			return err
		}
	}
	if err := f.fetchShares(); err != nil {
		return err
	}
	for _, path := range extra {
		if _, err := f.get(f.public, path); err != nil {
			return err
		}
	}
	_, _ = fmt.Fprintf(progress, "saved %d responses to %s\n", f.fetched, opts.outDir)
	return nil
}

func (f *fetcher) login(password string) error {
	body, err := json.Marshal(map[string]string{"password": password})
	if err != nil {
		return err
	}
	response, err := f.designer.Post(f.base+"/api/auth/login", "application/json", bytes.NewReader(body))
	if err != nil {
		return err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK && response.StatusCode != http.StatusNoContent {
		return fmt.Errorf("login: status %d", response.StatusCode)
	}
	return nil
}

func globalPaths(today time.Time) []string {
	month := today.Format("2006-01")
	from, to := today.AddDate(0, 0, -7).Format(time.DateOnly), today.AddDate(0, 0, 35).Format(time.DateOnly)
	return []string{
		"/api/auth/me",
		"/api/cases",
		"/api/cases?archived=true",
		"/api/activity",
		"/api/todos/due",
		"/api/client-intakes",
		"/api/leads",
		"/api/design-board",
		"/api/day-reminders?day=" + today.AddDate(0, 0, 1).Format(time.DateOnly),
		"/api/appointments?from=" + from + "&to=" + to,
		"/api/studio",
		"/api/receivables",
		"/api/uninvoiced-payments",
		"/api/uninvoiced-payments?month=" + month,
		"/api/reports/monthly?month=" + month,
		"/api/cash-flow",
		"/api/cash-flow?days=60",
		"/api/studio-costs",
		"/api/payables/due",
		"/api/search?q=" + url.QueryEscape("水電"),
		"/api/search?q=" + url.QueryEscape("王12先生 水電"),
		"/api/search?q=" + url.QueryEscape("師傅3"),
		"/api/schedule?from=" + from + "&to=" + to,
		"/api/crews",
		"/api/crew-contacts",
		"/api/crew-name-dismissals",
		"/api/catalog",
		"/api/materials",
		"/api/borrowed-samples",
		"/api/borrowed-samples/due",
		"/api/archived-replies",
		"/api/quote-bundles",
		"/api/site-log-phrases",
		"/api/care-guides",
		"/api/calendar-feed",
		"/api/backup-status",
	}
}

func (f *fetcher) fetchDesigner(today time.Time) error {
	listed := map[string]any{}
	for _, path := range globalPaths(today) {
		value, err := f.get(f.designer, path)
		if err != nil {
			return err
		}
		listed[path] = value
	}
	caseIDs := sortedIDs(listed["/api/cases"], listed["/api/cases?archived=true"])
	for _, id := range sortedIDs(listed["/api/client-intakes"]) {
		if _, err := f.get(f.designer, "/api/client-intakes/"+id); err != nil {
			return err
		}
	}
	for _, id := range sortedIDs(listed["/api/crew-contacts"]) {
		if _, err := f.get(f.designer, "/api/crew-contacts/"+id); err != nil {
			return err
		}
	}
	for _, id := range caseIDs {
		if err := f.fetchCase(id); err != nil {
			return err
		}
	}
	for _, path := range []string{"/api/ledger.csv?month=" + today.Format("2006-01"), "/api/export"} {
		if _, err := f.get(f.designer, path); err != nil {
			return err
		}
	}
	return nil
}

func (f *fetcher) fetchCase(id string) error {
	casePath := "/api/cases/" + id
	if _, err := f.get(f.designer, casePath); err != nil {
		return err
	}
	tabs := map[string]any{}
	for _, tab := range caseTabs {
		value, err := f.get(f.designer, casePath+"/"+tab)
		if err != nil {
			return err
		}
		tabs[tab] = value
	}
	for _, quoteID := range sortedIDs(tabs["quotes"]) {
		if _, err := f.get(f.designer, "/api/quotes/"+quoteID); err != nil {
			return err
		}
	}
	for _, orderID := range sortedIDs(tabs["change-orders"]) {
		if _, err := f.get(f.designer, "/api/change-orders/"+orderID); err != nil {
			return err
		}
	}
	for _, day := range stringField(tabs["line-days"], "date") {
		if _, err := f.get(f.designer, casePath+"/line-days/"+url.PathEscape(day)+"/messages"); err != nil {
			return err
		}
	}
	return nil
}

func (f *fetcher) fetchShares() error {
	done := map[string]bool{}
	for {
		pending := make([]string, 0)
		for token := range f.tokens {
			if !done[token] {
				pending = append(pending, token)
			}
		}
		if len(pending) == 0 {
			return nil
		}
		slices.Sort(pending)
		for _, token := range pending {
			done[token] = true
			if _, err := f.get(f.public, "/api/share/"+url.PathEscape(token)); err != nil {
				return err
			}
		}
	}
}

func (f *fetcher) addDatabaseTokens(ctx context.Context, databaseURL string) ([]string, error) {
	db, err := sql.Open("pgx", databaseURL)
	if err != nil {
		return nil, err
	}
	defer func() { _ = db.Close() }()
	queries := []string{
		`SELECT token FROM share_links`,
		`SELECT statement_token FROM crew_contacts WHERE COALESCE(statement_token, '') <> ''`,
		`SELECT schedule_token FROM crew_contacts WHERE COALESCE(schedule_token, '') <> ''`,
		`SELECT token FROM client_intakes`,
	}
	for _, query := range queries {
		tokens, err := queryStrings(ctx, db, query)
		if err != nil {
			return nil, err
		}
		for _, token := range tokens {
			f.tokens[token] = true
		}
	}
	var extra []string
	schedules, err := queryStrings(ctx, db, `SELECT schedule_token FROM crew_contacts WHERE COALESCE(schedule_token, '') <> '' ORDER BY schedule_token`)
	if err != nil {
		return nil, err
	}
	for _, token := range schedules {
		extra = append(extra, "/api/share/"+url.PathEscape(token)+"/schedule.ics")
	}
	feeds, err := queryStrings(ctx, db, `SELECT token FROM calendar_feed`)
	if err != nil {
		return nil, err
	}
	for _, token := range feeds {
		extra = append(extra, "/api/calendar/"+url.PathEscape(token)+".ics")
	}
	return extra, nil
}

func queryStrings(ctx context.Context, db *sql.DB, query string) ([]string, error) {
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", query, err)
	}
	defer func() { _ = rows.Close() }()
	var values []string
	for rows.Next() {
		var value string
		if err := rows.Scan(&value); err != nil {
			return nil, err
		}
		values = append(values, value)
	}
	return values, rows.Err()
}

func (f *fetcher) get(client *http.Client, path string) (any, error) {
	status, contentType, body, err := f.request(client, path)
	if err != nil {
		return nil, err
	}
	var discovered any
	if strings.Contains(contentType, "json") && len(bytes.TrimSpace(body)) > 0 {
		if discovered, err = decodeJSON(body); err != nil {
			return nil, fmt.Errorf("GET %s: %w", path, err)
		}
		collectTokens(discovered, f.tokens)
	}
	normalized, err := f.normalizer.normalizeResponse(status, contentType, body)
	if err != nil {
		return nil, fmt.Errorf("GET %s: %w", path, err)
	}
	target := filepath.Join(f.outDir, snapshotFileName(path))
	if err := os.MkdirAll(filepath.Dir(target), 0o750); err != nil {
		return nil, err
	}
	if err := os.WriteFile(target, normalized, 0o600); err != nil {
		return nil, err
	}
	f.fetched++
	if f.fetched%500 == 0 {
		_, _ = fmt.Fprintf(f.progress, "%d responses\n", f.fetched)
	}
	return discovered, nil
}

func (f *fetcher) request(client *http.Client, path string) (int, string, []byte, error) {
	waited := time.Duration(0)
	for {
		response, err := client.Get(f.base + path)
		if err != nil {
			return 0, "", nil, err
		}
		body, err := io.ReadAll(response.Body)
		_ = response.Body.Close()
		if err != nil {
			return 0, "", nil, err
		}
		if response.StatusCode == http.StatusTooManyRequests && waited < maxRateLimitWait {
			wait := retryAfter(response.Header.Get("Retry-After"))
			waited += wait
			time.Sleep(wait)
			continue
		}
		return response.StatusCode, response.Header.Get("Content-Type"), body, nil
	}
}

func retryAfter(header string) time.Duration {
	seconds, err := strconv.Atoi(strings.TrimSpace(header))
	if err != nil || seconds < 1 {
		return time.Second
	}
	return time.Duration(seconds) * time.Second
}

func snapshotFileName(path string) string {
	route, query, _ := strings.Cut(strings.TrimPrefix(path, "/api/"), "?")
	segments := strings.Split(route, "/")
	for i, segment := range segments {
		if unescaped, err := url.PathUnescape(segment); err == nil {
			segment = unescaped
		}
		segments[i] = safeName(segment)
	}
	name := filepath.Join(segments...)
	if query != "" {
		if unescaped, err := url.QueryUnescape(query); err == nil {
			query = unescaped
		}
		name += "@" + safeName(query)
	}
	return name + ".json"
}

func safeName(text string) string {
	var out strings.Builder
	for _, r := range text {
		switch r {
		case '/', '\\', 0, ' ':
			out.WriteByte('_')
		default:
			out.WriteRune(r)
		}
	}
	if name := out.String(); name != "" && name != "." && name != ".." {
		return name
	}
	return "_"
}

func collectTokens(value any, tokens map[string]bool) {
	switch typed := value.(type) {
	case map[string]any:
		for key, child := range typed {
			if text, ok := child.(string); ok && isTokenKey(key) && text != "" {
				tokens[text] = true
				continue
			}
			collectTokens(child, tokens)
		}
	case []any:
		for _, child := range typed {
			collectTokens(child, tokens)
		}
	}
}

func isTokenKey(key string) bool {
	return key == "token" || strings.HasSuffix(key, "Token")
}

func sortedIDs(values ...any) []string {
	seen := map[int64]bool{}
	for _, value := range values {
		for _, raw := range stringField(value, "id") {
			if id, err := strconv.ParseInt(raw, 10, 64); err == nil {
				seen[id] = true
			}
		}
	}
	ids := make([]int64, 0, len(seen))
	for id := range seen {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = strconv.FormatInt(id, 10)
	}
	return out
}

func stringField(value any, field string) []string {
	items, ok := value.([]any)
	if !ok {
		return nil
	}
	var out []string
	for _, item := range items {
		object, ok := item.(map[string]any)
		if !ok {
			continue
		}
		switch typed := object[field].(type) {
		case json.Number:
			out = append(out, typed.String())
		case string:
			out = append(out, typed)
		}
	}
	return out
}
