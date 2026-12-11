package store

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SearchKind string

const (
	SearchCase          SearchKind = "case"
	SearchSiteLog       SearchKind = "site_log"
	SearchChangeOrder   SearchKind = "change_order"
	SearchTodo          SearchKind = "todo"
	SearchMeeting       SearchKind = "meeting"
	SearchClientRequest SearchKind = "client_request"
	SearchPunch         SearchKind = "punch"
	SearchRepair        SearchKind = "repair"
	SearchCrew          SearchKind = "crew"
)

const (
	maxSearchQueryRunes  = 100
	maxSearchTerms       = 5
	searchHitsPerKind    = 20
	snippetRunesBefore   = 12
	snippetRunes         = 60
	searchFieldSeparator = "\n"
)

type SearchHit struct {
	ID       int64  `json:"id"`
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Archived bool   `json:"archived"`
	Title    string `json:"title"`
	Snippet  string `json:"snippet"`
	Date     string `json:"date"`
}

type SearchGroup struct {
	Kind SearchKind  `json:"kind"`
	Hits []SearchHit `json:"hits"`
	More bool        `json:"more"`
}

type SearchResults struct {
	Terms  []string      `json:"terms"`
	Groups []SearchGroup `json:"groups"`
}

type searchSource struct {
	kind   SearchKind
	from   string
	extra  string
	id     string
	title  string
	body   string
	sortAt string
	cased  bool
}

const digitsOf = `regexp_replace(%s, '[^0-9]', '', 'g')`

var searchSources = []searchSource{
	{
		kind: SearchCase, from: `cases c`, id: `c.id`, title: `c.name`, cased: true,
		body:   `concat_ws(E'\n', c.client_name, c.client_phone, c.address, c.notes)`,
		extra:  fmt.Sprintf(digitsOf, `c.client_phone`),
		sortAt: `c.updated_at`,
	},
	{
		kind: SearchSiteLog, from: `site_logs l JOIN cases c ON c.id = l.case_id`, id: `l.id`, title: `l.log_date`, cased: true,
		body: `l.summary`, sortAt: `l.log_date || l.created_at`,
	},
	{
		kind: SearchChangeOrder, from: `change_orders o JOIN cases c ON c.id = o.case_id`, id: `o.id`, cased: true,
		title: `'#' || o.number || ' ' || o.title`,
		body: `concat_ws(E'\n', o.reason, o.reject_reason, (SELECT string_agg(li.name, E'\n' ORDER BY li.position) FROM line_items li
		         WHERE li.owner_kind = '` + string(ownerChangeOrder) + `' AND li.owner_id = o.id))`,
		sortAt: `o.created_at`,
	},
	{
		kind: SearchTodo, from: `case_todos t JOIN cases c ON c.id = t.case_id`, id: `t.id`, title: `t.title`, cased: true,
		body: `''`, sortAt: `t.created_at`,
	},
	{
		kind: SearchMeeting, from: `meeting_notes m JOIN cases c ON c.id = m.case_id`, id: `m.id`, title: `m.title`, cased: true,
		body: `concat_ws(E'\n', m.body, m.attendees)`, sortAt: `m.held_on || m.created_at`,
	},
	{
		kind: SearchClientRequest, from: `client_requests r JOIN cases c ON c.id = r.case_id`, id: `r.id`, title: `r.location`, cased: true,
		body: `concat_ws(E'\n', r.description, r.reply, r.requester)`, sortAt: `r.created_at`,
	},
	{
		kind: SearchPunch, from: `punch_items p JOIN cases c ON c.id = p.case_id`, id: `p.id`, title: `p.location`, cased: true,
		body: `concat_ws(E'\n', p.description, p.trade)`, sortAt: `p.created_at`,
	},
	{
		kind: SearchRepair, from: `repair_requests r JOIN cases c ON c.id = r.case_id`, id: `r.id`, title: `r.location`, cased: true,
		body: `concat_ws(E'\n', r.description, r.reporter)`, sortAt: `r.created_at`,
	},
	{
		kind: SearchCrew, from: `crew_contacts k`, id: `k.id`, title: `k.name`,
		body:   `concat_ws(E'\n', replace(k.trades, E'\n', '、'), k.phone, k.line_id, k.note)`,
		extra:  fmt.Sprintf(digitsOf, `k.phone`),
		sortAt: `k.updated_at`,
	},
}

func SearchTerms(query string) ([]string, error) {
	query = strings.TrimSpace(query)
	if utf8.RuneCountInString(query) > maxSearchQueryRunes {
		return nil, fmt.Errorf("%w: search query is too long", ErrInvalid)
	}
	terms := []string{}
	seen := map[string]bool{}
	for _, term := range strings.Fields(query) {
		key := strings.ToLower(term)
		if seen[key] {
			continue
		}
		seen[key] = true
		terms = append(terms, term)
		if len(terms) == maxSearchTerms {
			break
		}
	}
	return terms, nil
}

func likePattern(term string) string {
	escaped := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(term)
	return "%" + escaped + "%"
}

func (src searchSource) query(termCount int) string {
	caseColumns := `CAST(0 AS BIGINT) AS case_id, '' AS case_name, false AS archived`
	if src.cased {
		caseColumns = `c.id AS case_id, c.name AS case_name, c.archived_at IS NOT NULL AS archived`
	}
	extra := src.extra
	if extra == "" {
		extra = `''`
	}
	all := make([]string, termCount)
	some := make([]string, termCount)
	for i := range termCount {
		all[i] = `(own || E'\n' || case_name) ILIKE ? ESCAPE '\'`
		some[i] = `own ILIKE ? ESCAPE '\'`
	}
	return `SELECT id, case_id, case_name, archived, title, body, sort_at FROM (
	          SELECT ` + src.id + ` AS id, ` + caseColumns + `, ` + src.title + ` AS title, ` + src.body + ` AS body,
	                 concat_ws(E'\n', ` + src.title + `, ` + src.body + `, ` + extra + `) AS own, ` + src.sortAt + ` AS sort_at
	          FROM ` + src.from + `
	        ) hit
	        WHERE ` + strings.Join(all, " AND ") + ` AND (` + strings.Join(some, " OR ") + `)
	        ORDER BY sort_at DESC, id DESC
	        LIMIT ?`
}

func (s *Store) Search(ctx context.Context, query string) (SearchResults, error) {
	terms, err := SearchTerms(query)
	if err != nil {
		return SearchResults{}, err
	}
	results := SearchResults{Terms: terms, Groups: []SearchGroup{}}
	if len(terms) == 0 {
		return results, nil
	}
	patterns := make([]any, 0, 2*len(terms)+1)
	for range 2 {
		for _, term := range terms {
			patterns = append(patterns, likePattern(term))
		}
	}
	patterns = append(patterns, searchHitsPerKind+1)
	for _, src := range searchSources {
		group, err := s.searchSource(ctx, src, terms, patterns)
		if err != nil {
			return SearchResults{}, err
		}
		if len(group.Hits) > 0 {
			results.Groups = append(results.Groups, group)
		}
	}
	return results, nil
}

func (s *Store) searchSource(ctx context.Context, src searchSource, terms []string, args []any) (SearchGroup, error) {
	rows, err := s.db.QueryContext(ctx, src.query(len(terms)), args...)
	if err != nil {
		return SearchGroup{}, fmt.Errorf("search %s: %w", src.kind, err)
	}
	defer func() { _ = rows.Close() }()
	group := SearchGroup{Kind: src.kind, Hits: []SearchHit{}}
	for rows.Next() {
		var hit SearchHit
		var body, sortAt string
		if err := rows.Scan(&hit.ID, &hit.CaseID, &hit.CaseName, &hit.Archived, &hit.Title, &body, &sortAt); err != nil {
			return SearchGroup{}, fmt.Errorf("scan %s hit: %w", src.kind, err)
		}
		if len(group.Hits) == searchHitsPerKind {
			group.More = true
			break
		}
		hit.Snippet = Snippet(body, terms)
		hit.Date = searchDate(sortAt)
		group.Hits = append(group.Hits, hit)
	}
	if err := rows.Err(); err != nil {
		return SearchGroup{}, fmt.Errorf("iterate %s hits: %w", src.kind, err)
	}
	return group, nil
}

func searchDate(sortAt string) string {
	if t, err := time.Parse(time.RFC3339, sortAt); err == nil {
		return t.In(domain.Taipei).Format(time.DateOnly)
	}
	if len(sortAt) >= len(time.DateOnly) {
		return sortAt[:len(time.DateOnly)]
	}
	return ""
}

func lowerRunes(text string) []rune {
	runes := []rune(text)
	for i, r := range runes {
		runes[i] = unicode.ToLower(r)
	}
	return runes
}

func runeIndex(haystack, needle []rune) int {
	if len(needle) == 0 {
		return -1
	}
	for i := 0; i+len(needle) <= len(haystack); i++ {
		if string(haystack[i:i+len(needle)]) == string(needle) {
			return i
		}
	}
	return -1
}

func firstMatch(line string, terms []string) int {
	lowered := lowerRunes(line)
	best := -1
	for _, term := range terms {
		if at := runeIndex(lowered, lowerRunes(term)); at >= 0 && (best < 0 || at < best) {
			best = at
		}
	}
	return best
}

func matchingLine(lines, terms []string) (string, int) {
	for _, line := range lines {
		if match := firstMatch(line, terms); match >= 0 {
			return line, match
		}
	}
	for _, line := range lines {
		digits := phoneDigits(line)
		for _, term := range terms {
			if digits != "" && term == phoneDigits(term) && strings.Contains(digits, term) {
				return line, 0
			}
		}
	}
	return lines[0], 0
}

func Snippet(body string, terms []string) string {
	lines := []string{}
	for _, line := range strings.Split(body, searchFieldSeparator) {
		if line = strings.TrimSpace(line); line != "" {
			lines = append(lines, line)
		}
	}
	if len(lines) == 0 {
		return ""
	}
	chosen, at := matchingLine(lines, terms)
	runes := []rune(chosen)
	start := max(0, at-snippetRunesBefore)
	end := min(len(runes), start+snippetRunes)
	if end-start < snippetRunes {
		start = max(0, end-snippetRunes)
	}
	snippet := string(runes[start:end])
	if start > 0 {
		snippet = "…" + snippet
	}
	if end < len(runes) {
		snippet += "…"
	}
	return snippet
}
