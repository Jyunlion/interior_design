package main

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

const (
	backupPath = "/api/export"
	idsPerCase = 2

	refusedPerRoute = 2
)

var (
	routePattern    = regexp.MustCompile(`"GET (/api/[^"\s?%]*)"`)
	linkKindPattern = regexp.MustCompile(`\bShareKind = "([a-z_]+)"`)
)

var tablesByResource = map[string]string{
	"borrowed-sample-photos": "borrowed_sample_photos",
	"change-orders":          "change_orders",
	"client-intake-photos":   "client_intake_photos",
	"client-intakes":         "client_intakes",
	"construction-contracts": "construction_contracts",
	"crew-contacts":          "crew_contacts",
	"design-agreements":      "design_agreements",
	"documents":              "case_documents",
	"inspiration-photos":     "inspirations",
	"material-photos":        "material_photos",
	"materials":              "materials",
	"photos":                 "photos",
	"portfolio/photos":       "portfolio_photos",
	"portfolio/works":        "portfolio_works",
	"problem-reports":        "problem_reports",
	"proposals":              "design_proposals",
	"quote-bundles":          "quote_bundles",
	"quotes":                 "quotes",
	"schedule":               "crew_assignments",
	"selections":             "material_selections",
}

var pathsByRoute = map[string]string{ //nolint:gosec
	"/api/calendar/{file}":                              `SELECT '/api/calendar/' || token || '.ics' FROM calendar_feed`,
	"/api/cases/{id}/drawings/{groupId}/plan":           `SELECT DISTINCT '/api/cases/' || case_id || '/drawings/' || group_id || '/plan' FROM case_documents`,
	"/api/cases/{id}/line-days/{date}/messages":         `SELECT DISTINCT '/api/cases/' || case_id || '/line-days/' || sent_date || '/messages' FROM line_messages`,
	"/api/signatures/{kind}/{id}":                       `SELECT '/api/signatures/' || kind || '/' || target_id FROM signatures`,
	"/api/share/{token}/signatures/{kind}/{id}":         `SELECT '/api/share/' || l.token || '/signatures/' || s.kind || '/' || s.target_id FROM share_links l JOIN signatures s ON s.case_id = l.case_id WHERE l.kind = 'progress' AND l.revoked_at IS NULL`,
	"/api/share/{token}/photos/{id}":                    `SELECT '/api/share/' || l.token || '/photos/' || p.id FROM share_links l JOIN photos p ON p.case_id = l.case_id JOIN cases c ON c.id = l.case_id WHERE l.kind = 'progress' AND l.revoked_at IS NULL AND c.is_sample`,
	"/api/share/{token}/documents/{id}":                 `SELECT '/api/share/' || l.token || '/documents/' || d.id FROM share_links l JOIN case_documents d ON d.case_id = l.case_id WHERE l.kind = 'progress' AND l.revoked_at IS NULL`,
	"/api/share/{token}/intake-photos/{id}":             `SELECT '/api/share/' || i.token || '/intake-photos/' || p.id FROM client_intakes i JOIN client_intake_photos p ON p.intake_id = i.id`,
	"/api/share/{token}/portfolio-photos/{id}":          `SELECT '/api/share/' || l.token || '/portfolio-photos/' || p.id FROM portfolio_links l CROSS JOIN portfolio_photos p`,
	"/api/share/{token}/appointments/{id}/calendar.ics": `SELECT '/api/share/' || l.token || '/appointments/' || a.id || '/calendar.ics' FROM share_links l JOIN case_appointments a ON a.case_id = l.case_id WHERE l.kind = 'progress' AND l.revoked_at IS NULL`,
}

const casesToRead = `
(SELECT id FROM cases WHERE NOT is_sample AND archived_at IS NULL ORDER BY id LIMIT 1)
UNION (SELECT id FROM cases WHERE NOT is_sample AND archived_at IS NULL ORDER BY id DESC LIMIT 1)
UNION (SELECT id FROM cases WHERE NOT is_sample AND archived_at IS NOT NULL ORDER BY id LIMIT 1)
UNION (SELECT id FROM cases WHERE is_sample)
ORDER BY id`

const linksToRead = `
SELECT kind, token FROM (
    SELECT kind, token, row_number() OVER (PARTITION BY case_id, kind ORDER BY revoked_at IS NOT NULL, target_id DESC) AS place
    FROM share_links WHERE case_id = ANY($1)) AS links WHERE place <= 3
UNION ALL SELECT 'crew_statement', statement_token FROM (SELECT statement_token FROM crew_contacts WHERE statement_token <> '' ORDER BY id LIMIT 3) AS statements
UNION ALL SELECT 'crew_schedule', schedule_token FROM (SELECT schedule_token FROM crew_contacts WHERE schedule_token <> '' ORDER BY id LIMIT 3) AS schedules
UNION ALL SELECT 'client_intake', token FROM client_intakes
UNION ALL SELECT 'portfolio', token FROM portfolio_links`

type siteData struct {
	databaseURL string
	routes      []string
	cases       []int64
	pages       []page
	uncovered   []string
}

func readSource(dir string, pattern *regexp.Regexp) ([]string, error) {
	files, err := filepath.Glob(filepath.Join(dir, "*.go"))
	if err != nil {
		return nil, err
	}
	found := []string{}
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		source, err := os.ReadFile(file) //nolint:gosec
		if err != nil {
			return nil, err
		}
		for _, match := range pattern.FindAllStringSubmatch(string(source), -1) {
			found = append(found, match[1])
		}
	}
	if len(found) == 0 {
		return nil, fmt.Errorf("nothing in %s matches %s", dir, pattern)
	}
	slices.Sort(found)
	return slices.Compact(found), nil
}

func (s *siteData) read(ctx context.Context, c *client) (answers, error) {
	if s.cases == nil {
		if err := s.findPages(ctx); err != nil {
			return nil, err
		}
	}
	got := answers{}
	for _, page := range s.pages {
		answer, err := c.get(ctx, page)
		if err != nil {
			return nil, err
		}
		got[page.path] = answer
	}
	return got, nil
}

func (s *siteData) readSettled(ctx context.Context, c *client) (answers, error) {
	first, err := s.read(ctx, c)
	if err != nil {
		return nil, err
	}
	s.pages = worthComparing(s.pages, first)
	return s.read(ctx, c)
}

func worthComparing(pages []page, got answers) []page {
	refused := map[string]int{}
	return slices.DeleteFunc(slices.Clone(pages), func(page page) bool {
		if got[page.path].status < http.StatusBadRequest {
			return false
		}
		refused[page.route]++
		return refused[page.route] > refusedPerRoute
	})
}

func (s *siteData) findPages(ctx context.Context) (err error) {
	db, err := sql.Open("pgx", s.databaseURL)
	if err != nil {
		return err
	}
	defer func() { err = joinClose(err, db) }()
	if s.cases, err = selectAll[int64](ctx, db, casesToRead); err != nil {
		return err
	}
	links, err := selectLinks(ctx, db, s.cases)
	if err != nil {
		return err
	}
	s.pages, s.uncovered = nil, nil
	for _, route := range s.routes {
		found, covered, err := s.pagesOf(ctx, db, route, links)
		if err != nil {
			return fmt.Errorf("%s: %w", route, err)
		}
		if !covered {
			s.uncovered = append(s.uncovered, route)
		}
		s.pages = append(s.pages, found...)
	}
	return nil
}

func (s *siteData) pagesOf(ctx context.Context, db *sql.DB, route string, links []shareLink) ([]page, bool, error) {
	if !strings.Contains(route, "{") {
		return pagesWithQueries(route, time.Now()), true, nil
	}
	if query, ok := pathsByRoute[route]; ok {
		paths, err := selectAll[string](ctx, db, query+` ORDER BY 1`)
		pages := make([]page, 0, len(paths))
		for _, path := range paths {
			pages = append(pages, page{route: route, path: path})
		}
		return pages, true, err
	}
	if strings.Count(route, "{") > 1 {
		return nil, false, nil
	}
	if strings.HasPrefix(route, "/api/share/{token}") {
		pages := make([]page, 0, len(links))
		for _, link := range links {
			pages = append(pages, page{route: strings.Replace(route, "{token}", "{"+link.kind+"}", 1), path: strings.Replace(route, "{token}", link.token, 1)})
		}
		return pages, true, nil
	}
	resource, _, _ := strings.Cut(strings.TrimPrefix(route, "/api/"), "/{id}")
	ids := s.cases
	if resource != "cases" {
		table, ok := tablesByResource[resource]
		if !ok {
			return nil, false, nil
		}
		var err error
		if ids, err = s.idsIn(ctx, db, table); err != nil {
			return nil, false, err
		}
	}
	pages := make([]page, 0, len(ids))
	for _, id := range ids {
		pages = append(pages, page{route: route, path: strings.Replace(route, "{id}", fmt.Sprint(id), 1)})
	}
	return pages, true, nil
}

func (s *siteData) idsIn(ctx context.Context, db *sql.DB, table string) ([]int64, error) {
	var belongsToCase bool
	err := db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = $1 AND column_name = 'case_id')`, table).Scan(&belongsToCase)
	if err != nil {
		return nil, err
	}
	if !belongsToCase {
		return selectAll[int64](ctx, db, `SELECT id FROM `+table+` ORDER BY id LIMIT 5`)
	}
	return selectAll[int64](ctx, db, `SELECT id FROM (
		SELECT t.id, row_number() OVER (PARTITION BY t.case_id ORDER BY t.id DESC) AS place, c.is_sample
		FROM `+table+` t JOIN cases c ON c.id = t.case_id WHERE t.case_id = ANY($1)) AS rows
		WHERE place <= $2 OR is_sample ORDER BY id`, s.cases, idsPerCase)
}

func pagesWithQueries(route string, now time.Time) []page {
	today := now.UTC()
	weekAgo, inFiveWeeks := today.AddDate(0, 0, -7).Format(time.DateOnly), today.AddDate(0, 0, 35).Format(time.DateOnly)
	between := "from=" + weekAgo + "&to=" + inFiveWeeks
	month, lastMonth := today.Format("2006-01"), today.AddDate(0, 0, 1-today.Day()).AddDate(0, 0, -1).Format("2006-01")
	year := "year=" + today.Format("2006")
	taxPeriod := fmt.Sprintf("period=%d-%02d", today.Year(), (int(today.Month())-1)/2*2+1)
	searches := []string{"q=" + url.QueryEscape("水電"), "q=" + url.QueryEscape("王12先生 水電"), "q=" + url.QueryEscape("師傅3"), "q=" + url.QueryEscape("主臥")}
	queries := map[string][]string{
		"/api/appointments":           {between},
		"/api/cases":                  {"", "archived=true"},
		"/api/cash-flow":              {"days=60"},
		"/api/crew-week":              {"from=" + today.Format(time.DateOnly), "from=" + weekAgo},
		"/api/day-reminders":          {"day=" + today.AddDate(0, 0, 1).Format(time.DateOnly)},
		"/api/ledger.csv":             {"", year},
		"/api/reports/annual":         {year},
		"/api/reports/annual.csv":     {year},
		"/api/reports/monthly":        {"month=" + month, "month=" + lastMonth},
		"/api/reports/payees":         {year},
		"/api/reports/payees.csv":     {year},
		"/api/reports/tax-period":     {taxPeriod},
		"/api/reports/tax-period.csv": {taxPeriod},
		"/api/reports/year-end":       {year},
		"/api/schedule":               {between},
		"/api/schedule/sites":         {between},
		"/api/search":                 searches,
		"/api/search/answers":         searches,
		"/api/uninvoiced-payments":    {"", "month=" + month},
	}[route]
	if queries == nil {
		queries = []string{""}
	}
	pages := make([]page, 0, len(queries))
	for _, query := range queries {
		pages = append(pages, page{route: route, path: strings.TrimSuffix(route+"?"+query, "?")})
	}
	return pages
}

type shareLink struct {
	kind, token string
}

func selectLinks(ctx context.Context, db *sql.DB, cases []int64) (_ []shareLink, err error) {
	rows, err := db.QueryContext(ctx, linksToRead+` ORDER BY 1, 2`, cases)
	if err != nil {
		return nil, err
	}
	defer func() { err = joinClose(err, rows) }()
	links := []shareLink{}
	for rows.Next() {
		link := shareLink{}
		if err := rows.Scan(&link.kind, &link.token); err != nil {
			return nil, err
		}
		links = append(links, link)
	}
	return links, rows.Err()
}

func selectAll[T any](ctx context.Context, db *sql.DB, query string, args ...any) (_ []T, err error) {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { err = joinClose(err, rows) }()
	values := []T{}
	for rows.Next() {
		var value T
		if err := rows.Scan(&value); err != nil {
			return nil, err
		}
		values = append(values, value)
	}
	return values, rows.Err()
}
