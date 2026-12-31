package main

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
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

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/httpapi"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/jackc/pgx/v5"
)

const benchPassword = "seedbig-pass"

type queryCounter struct {
	count      atomic.Int64
	latency    time.Duration
	mu         sync.Mutex
	statements map[string]statementCost
	roundTrips int
}

type statementCost struct {
	runs int
	took time.Duration
}

type startedQuery struct {
	depth     int
	statement string
	at        time.Time
}

type startedQueryKey struct{}

func (c *queryCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	c.count.Add(1)
	c.mu.Lock()
	depth := c.roundTrips + 1
	c.mu.Unlock()
	time.Sleep(c.latency)
	return context.WithValue(ctx, startedQueryKey{}, startedQuery{depth: depth, statement: data.SQL, at: time.Now()})
}

func (c *queryCounter) takeRoundTrips() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	taken := c.roundTrips
	c.roundTrips = 0
	return taken
}

func (c *queryCounter) record() {
	c.mu.Lock()
	c.statements = map[string]statementCost{}
	c.mu.Unlock()
}

func (c *queryCounter) recorded() map[string]statementCost {
	c.mu.Lock()
	defer c.mu.Unlock()
	statements := c.statements
	c.statements = nil
	return statements
}

func (c *queryCounter) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryEndData) {
	started, _ := ctx.Value(startedQueryKey{}).(startedQuery)
	c.mu.Lock()
	defer c.mu.Unlock()
	c.roundTrips = max(c.roundTrips, started.depth)
	if c.statements == nil {
		return
	}
	statement := strings.Join(strings.Fields(started.statement), " ")
	cost := c.statements[statement]
	c.statements[statement] = statementCost{runs: cost.runs + 1, took: cost.took + time.Since(started.at)}
}

type endpointResult struct {
	path      string
	status    int
	bytes     int
	firstMs   float64
	medianMs  float64
	queries   int64
	warmQuery int64

	roundTrips int
}

type benchClient struct {
	base    string
	client  *http.Client
	counter *queryCounter
}

type measureMode struct {
	runs      int
	tracePath string
	home      bool
}

func measure(ctx context.Context, db *sql.DB, dataStore *store.Store, counter *queryCounter, mode measureMode, out io.Writer) error {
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
	if mode.home {
		return bench.homeLoad(homePaths(time.Now()), mode.runs, out)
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
	targets, err := lookupTargets(ctx, db, caseID)
	if err != nil {
		return err
	}
	targets.caseID, targets.quoteID, targets.progressToken, targets.calendarToken = caseID, quoteID, progressToken, calendarToken
	if mode.tracePath != "" {
		return bench.trace(targets.expand(mode.tracePath), out)
	}
	paths := benchPaths(targets)
	results := make([]endpointResult, 0, len(paths))
	for _, path := range paths {
		result, err := bench.time(path, mode.runs)
		if err != nil {
			return err
		}
		results = append(results, result)
	}
	labels := targets.shareLabels()
	for i := range results {
		results[i].path = labels.Replace(results[i].path)
	}
	writeResults(out, results)
	return nil
}

type benchTargets struct {
	caseID, quoteID, crewContactID                            int64
	progressToken, calendarToken                              string
	quoteToken, sentQuoteToken, paymentToken, changeToken     string
	crewToken, statementToken, crewScheduleToken              string
	intakeToken, proposalToken, agreementToken, estimateToken string
	selectionsToken, drawingToken, needsToken, outletsToken   string
	cabinetsToken, lightsToken, doorsToken, airconsToken      string
}

func lookupTargets(ctx context.Context, db *sql.DB, caseID int64) (benchTargets, error) {
	targets := benchTargets{}
	shareToken := func(kind, where string) (string, error) {
		var token string
		err := db.QueryRowContext(ctx, `SELECT l.token FROM share_links l WHERE l.case_id = $1 AND l.kind = $2 AND `+where+` ORDER BY l.target_id DESC LIMIT 1`,
			caseID, kind).Scan(&token)
		if err != nil {
			return "", fmt.Errorf("find %s share link: %w", kind, err)
		}
		return token, nil
	}
	var err error
	if targets.quoteToken, err = shareToken("quote", `l.target_id IN (SELECT id FROM quotes WHERE status = 'confirmed')`); err != nil {
		return targets, err
	}
	if targets.sentQuoteToken, err = shareToken("quote", `l.target_id IN (SELECT id FROM quotes WHERE status = 'sent')`); err != nil {
		return targets, err
	}
	if targets.paymentToken, err = shareToken("payment", `l.target_id IN (SELECT id FROM payment_milestones WHERE paid_at IS NULL)`); err != nil {
		return targets, err
	}
	if targets.changeToken, err = shareToken("change_order", `TRUE`); err != nil {
		return targets, err
	}
	if targets.crewToken, err = shareToken("crew", `TRUE`); err != nil {
		return targets, err
	}
	if targets.proposalToken, err = shareToken("proposal", `TRUE`); err != nil {
		return targets, err
	}
	if targets.agreementToken, err = shareToken("design_agreement", `TRUE`); err != nil {
		return targets, err
	}
	if targets.estimateToken, err = shareToken("estimate", `TRUE`); err != nil {
		return targets, err
	}
	if targets.selectionsToken, err = shareToken("selections", `TRUE`); err != nil {
		return targets, err
	}
	if targets.drawingToken, err = shareToken("drawing_approval", `TRUE`); err != nil {
		return targets, err
	}
	if targets.needsToken, err = shareToken("needs", `TRUE`); err != nil {
		return targets, err
	}
	if targets.outletsToken, err = shareToken("outlets", `TRUE`); err != nil {
		return targets, err
	}
	if targets.cabinetsToken, err = shareToken("cabinets", `TRUE`); err != nil {
		return targets, err
	}
	if targets.lightsToken, err = shareToken("lights", `TRUE`); err != nil {
		return targets, err
	}
	if targets.doorsToken, err = shareToken("doors", `TRUE`); err != nil {
		return targets, err
	}
	if targets.airconsToken, err = shareToken("aircons", `TRUE`); err != nil {
		return targets, err
	}
	err = db.QueryRowContext(ctx, `SELECT c.id, c.statement_token, c.schedule_token FROM crew_contacts c
		 JOIN crew_assignments a ON a.crew_name = c.name GROUP BY c.id ORDER BY COUNT(*) DESC, c.id LIMIT 1`).
		Scan(&targets.crewContactID, &targets.statementToken, &targets.crewScheduleToken)
	if err != nil {
		return targets, fmt.Errorf("find crew contact: %w", err)
	}
	err = db.QueryRowContext(ctx, `SELECT token FROM client_intakes WHERE submitted_at IS NOT NULL AND case_id IS NULL ORDER BY id LIMIT 1`).
		Scan(&targets.intakeToken)
	if err != nil {
		return targets, fmt.Errorf("find client intake: %w", err)
	}
	return targets, nil
}

func (t benchTargets) expand(path string) string {
	return strings.NewReplacer("{case}", fmt.Sprint(t.caseID), "{quote}", fmt.Sprint(t.quoteID), "{crew}", fmt.Sprint(t.crewContactID),
		"{progress}", t.progressToken, "{confirmed quote}", t.quoteToken, "{sent quote}", t.sentQuoteToken, "{payment}", t.paymentToken,
		"{change order}", t.changeToken, "{crew link}", t.crewToken, "{crew statement}", t.statementToken, "{crew schedule}", t.crewScheduleToken,
		"{client intake}", t.intakeToken, "{proposal}", t.proposalToken, "{design agreement}", t.agreementToken, "{estimate}", t.estimateToken,
		"{selections}", t.selectionsToken, "{drawing approval}", t.drawingToken,
		"{needs}", t.needsToken, "{outlets}", t.outletsToken, "{cabinets}", t.cabinetsToken, "{lights}", t.lightsToken, "{doors}", t.doorsToken, "{aircons}", t.airconsToken).Replace(path)
}

func (t benchTargets) shareLabels() *strings.Replacer {
	return strings.NewReplacer(
		t.calendarToken, "{calendar}", t.progressToken, "{progress}", t.quoteToken, "{confirmed quote}", t.sentQuoteToken, "{sent quote}",
		t.paymentToken, "{payment}", t.changeToken, "{change order}", t.crewToken, "{crew link}", t.statementToken, "{crew statement}",
		t.crewScheduleToken, "{crew schedule}", t.intakeToken, "{client intake}",
		t.proposalToken, "{proposal}", t.agreementToken, "{design agreement}", t.estimateToken, "{estimate}",
		t.selectionsToken, "{selections}", t.drawingToken, "{drawing approval}",
		t.needsToken, "{needs}", t.outletsToken, "{outlets}", t.cabinetsToken, "{cabinets}", t.lightsToken, "{lights}", t.doorsToken, "{doors}", t.airconsToken, "{aircons}")
}

func benchPaths(t benchTargets) []string {
	now := time.Now()
	month := now.Format("2006-01")
	weekAgo, inFiveWeeks := now.AddDate(0, 0, -7).Format(time.DateOnly), now.AddDate(0, 0, 35).Format(time.DateOnly)
	casePath := fmt.Sprintf("/api/cases/%d", t.caseID)
	paths := []string{
		"/api/cases",
		"/api/cases?archived=true",
		"/api/activity",
		"/api/todos/due",
		"/api/client-intakes",
		"/api/day-reminders?day=" + now.AddDate(0, 0, 1).Format(time.DateOnly),
		"/api/appointments?from=" + weekAgo + "&to=" + inFiveWeeks,
		"/api/schedule/sites?from=" + weekAgo + "&to=" + inFiveWeeks,
		"/api/backup-status",
		"/api/studio",
		"/api/receivables",
		"/api/uninvoiced-payments",
		"/api/uninvoiced-payments?month=" + month,
		"/api/reports/monthly?month=" + month,
		"/api/reports/tax-period?period=" + taxPeriod(now),
		"/api/reports/annual?year=" + now.Format("2006"),
		"/api/reports/payees?year=" + now.Format("2006"),
		"/api/reports/year-end?year=" + now.Format("2006"),
		"/api/cash-flow?days=60",
		"/api/search?q=" + "水電",
		"/api/search?q=" + url.QueryEscape("王12先生 水電"),
		"/api/search?q=" + url.QueryEscape("師傅3"),
		"/api/search/answers?q=" + url.QueryEscape("主臥"),
		"/api/search/answers?q=" + url.QueryEscape("中山12 主臥"),
		"/api/search/answers?q=" + url.QueryEscape("板橋 水電"),
		"/api/schedule?from=" + weekAgo + "&to=" + inFiveWeeks,
		"/api/crews",
		"/api/crew-contacts",
		"/api/crew-book",
		fmt.Sprintf("/api/crew-contacts/%d", t.crewContactID),
		"/api/crew-name-dismissals",
		"/api/stop-notices",
		"/api/away-periods",
		"/api/payables/due",
		"/api/overpayments",
		"/api/leads",
		"/api/design-board",
		"/api/material-orders",
		"/api/site-materials",
		"/api/materials",
		"/api/borrowed-samples",
		"/api/inspirations",
		"/api/portfolio",
		"/api/task-snoozes",
		"/api/work-standards",
		"/api/calendar/" + t.calendarToken + ".ics",
		"/api/export",
		casePath,
	}
	for _, tab := range []string{"quotes", "change-orders", "payments", "deposits", "site-logs", "expenses", "schedule", "todos", "client-todos",
		"client-requests", "crew-requests", "crew-issues", "crew-claims", "appointments", "selections", "proposals", "inspirations", "portfolio-source", "design-agreements", "estimates", "needs", "outlets", "outlets/sources", "cabinets", "cabinets/sources", "lights", "lights/sources", "doors", "doors/sources", "aircons", "aircons/sources", "surfaces", "design-steps", "selection-orders", "selection-take-backs", "material-orders", "concealed-photos", "drawing-views", "plan-spots", "punch-items", "settlement", "link-states", "documents", "client-items", "meetings", "crew-prices", "final-design", "meeting-agenda", "profit", "export"} {
		paths = append(paths, casePath+"/"+tab)
	}
	paths = append(paths, fmt.Sprintf("/api/quotes/%d", t.quoteID))
	for _, token := range []string{t.progressToken, t.quoteToken, t.sentQuoteToken, t.paymentToken, t.changeToken, t.crewToken,
		t.statementToken, t.crewScheduleToken, t.intakeToken, t.proposalToken, t.agreementToken, t.estimateToken, t.selectionsToken, t.drawingToken,
		t.needsToken, t.outletsToken, t.cabinetsToken, t.lightsToken, t.doorsToken, t.airconsToken} {
		paths = append(paths, "/api/share/"+token)
	}
	return paths
}

func taxPeriod(now time.Time) string {
	return fmt.Sprintf("%d-%02d", now.Year(), (int(now.Month())-1)/2*2+1)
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
		b.counter.takeRoundTrips()
		started := time.Now()
		response, err := b.getAsPhone(path)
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
		roundTrips := b.counter.takeRoundTrips()
		if run == 0 {
			result.status, result.bytes, result.firstMs, result.queries = response.StatusCode, len(body), elapsed, queries
			result.roundTrips = roundTrips
		} else if queries == result.queries {
			result.roundTrips = min(result.roundTrips, roundTrips)
		}
		result.warmQuery = queries
		durations = append(durations, elapsed)
	}
	result.medianMs = median(durations)
	return result, nil
}

func (b benchClient) getAsPhone(path string) (*http.Response, error) {
	request, err := http.NewRequest(http.MethodGet, b.base+path, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Accept-Encoding", "gzip")
	return b.client.Do(request)
}

func writeResults(out io.Writer, results []endpointResult) {
	table := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
	_, _ = fmt.Fprintln(table, "| endpoint\t| status\t| KB sent\t| first ms\t| median ms\t| queries\t| in a row\t| warm queries\t|")
	for _, r := range results {
		_, _ = fmt.Fprintf(table, "| %s\t| %d\t| %.1f\t| %.1f\t| %.1f\t| %d\t| %d\t| %d\t|\n",
			r.path, r.status, float64(r.bytes)/1024, r.firstMs, r.medianMs, r.queries, r.roundTrips, r.warmQuery)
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
	slices.SortFunc(keys, func(x, y string) int {
		return cmp.Or(statements[y].runs-statements[x].runs, cmp.Compare(statements[y].took, statements[x].took))
	})
	_, _ = fmt.Fprintf(out, "GET %s: status %d, %d distinct statements\n", path, response.StatusCode, len(keys))
	for _, statement := range keys {
		_, _ = fmt.Fprintf(out, "%6d  %7.1f ms  %s\n", statements[statement].runs, float64(statements[statement].took.Microseconds())/1000, truncate(statement, 180))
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

func homePaths(now time.Time) []string {
	today := now.In(domain.Taipei).Format(time.DateOnly)
	tomorrow := now.In(domain.Taipei).AddDate(0, 0, 1).Format(time.DateOnly)
	inTwoWeeks := now.In(domain.Taipei).AddDate(0, 0, 13).Format(time.DateOnly)
	return []string{
		"/api/auth/me", "/api/studio", "/api/todos/due",
		"/api/appointments?from=" + today + "&to=" + inTwoWeeks, "/api/schedule?from=" + today + "&to=" + today,
		"/api/day-reminders?day=" + tomorrow, "/api/backup-status", "/api/activity", "/api/cases",
		"/api/payables/due", "/api/stop-notices", "/api/away-periods", "/api/overpayments", "/api/leads", "/api/task-snoozes", "/api/borrowed-samples/due", "/api/archived-replies",
	}
}

func (b benchClient) homeLoad(paths []string, runs int, out io.Writer) error {
	totals := make([]float64, 0, runs)
	perPath := make([][]float64, len(paths))
	statuses := make([]int, len(paths))
	errs := make([]error, len(paths))
	for range max(runs, 1) {
		var wg sync.WaitGroup
		started := time.Now()
		for i, path := range paths {
			wg.Go(func() {
				requestStarted := time.Now()
				response, err := b.client.Get(b.base + path)
				if err != nil {
					errs[i] = err
					return
				}
				_, _ = io.Copy(io.Discard, response.Body)
				_ = response.Body.Close()
				statuses[i] = response.StatusCode
				perPath[i] = append(perPath[i], float64(time.Since(requestStarted).Microseconds())/1000)
			})
		}
		wg.Wait()
		if err := errors.Join(errs...); err != nil {
			return err
		}
		totals = append(totals, float64(time.Since(started).Microseconds())/1000)
	}
	table := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
	_, _ = fmt.Fprintln(table, "| home request (all fired together)\t| status\t| median ms\t|")
	for i, path := range paths {
		_, _ = fmt.Fprintf(table, "| %s\t| %d\t| %.1f\t|\n", path, statuses[i], median(perPath[i]))
	}
	_, _ = fmt.Fprintf(table, "| all %d requests done\t| \t| %.1f\t|\n", len(paths), median(totals))
	return table.Flush()
}

func median(values []float64) float64 {
	sorted := slices.Clone(values)
	slices.Sort(sorted)
	return sorted[len(sorted)/2]
}
