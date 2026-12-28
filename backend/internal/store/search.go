package store

import (
	"cmp"
	"context"
	"fmt"
	"slices"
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
	SearchProposal      SearchKind = "proposal"
	SearchMeeting       SearchKind = "meeting"
	SearchAgenda        SearchKind = "agenda"
	SearchClientRequest SearchKind = "client_request"
	SearchPunch         SearchKind = "punch"
	SearchRepair        SearchKind = "repair"
	SearchCrew          SearchKind = "crew"
	SearchQuoteItem     SearchKind = "quote_item"
	SearchSelection     SearchKind = "selection"
	SearchExpense       SearchKind = "expense"
	SearchDeposit       SearchKind = "deposit"
	SearchCrewRequest   SearchKind = "crew_request"
	SearchCrewIssue     SearchKind = "crew_issue"
	SearchAppointment   SearchKind = "appointment"
	SearchMeasurement   SearchKind = "measurement"
	SearchMaterial      SearchKind = "material"
	SearchNeed          SearchKind = "need"
	SearchOutlet        SearchKind = "outlet"
	SearchCabinet       SearchKind = "cabinet"
	SearchLight         SearchKind = "light"
	SearchDoor          SearchKind = "door"
	SearchAircon        SearchKind = "aircon"
	SearchSurface       SearchKind = "surface"

	SearchPhoneAgreement SearchKind = "phone_agreement"

	SearchDesignAgreement SearchKind = "design_agreement"

	SearchConstructionContract SearchKind = "construction_contract"
)

const (
	maxSearchQueryRunes  = 100
	maxSearchTerms       = 5
	wholePhoneDigits     = 8
	maxSearchesAtOnce    = 5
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
	Finished bool   `json:"finished"`
	Phone    string `json:"phone"`
	Title    string `json:"title"`
	Snippet  string `json:"snippet"`
	Date     string `json:"date"`
	ParentID int64  `json:"parentId"`
	Version  int64  `json:"version"`
	Status   string `json:"status"`
	Amount   int64  `json:"amount"`
}

type SearchGroup struct {
	Kind SearchKind  `json:"kind"`
	Hits []SearchHit `json:"hits"`
	More bool        `json:"more"`
}

type SearchResults struct {
	Terms    []string      `json:"terms"`
	Synonyms []string      `json:"synonyms"`
	Groups   []SearchGroup `json:"groups"`
}

type searchSource struct {
	kind    SearchKind
	from    string
	extra   string
	id      string
	title   string
	body    string
	sortAt  string
	cased   bool
	parent  string
	version string
	status  string
	amount  string
	order   string
	phone   string
}

const digitsOf = `regexp_replace(%s, '[^0-9]', '', 'g')`

const meetingSearchWords = `'開會 會議 會前'`

const caseSearchText = `concat_ws(E'\n', c.name, c.client_name, c.address, c.client_phone, regexp_replace(c.client_phone, '[^0-9]', '', 'g'))`

const crewNamesByPayee = `(SELECT n.payee, string_agg(concat_ws(E'\n', k.name, k.aliases), E'\n') AS names
	FROM crew_contacts k CROSS JOIN LATERAL unnest(ARRAY[k.name] || ` + crewAliasesOf + `) AS n(payee)
	GROUP BY n.payee)`

var searchSources = []searchSource{
	{
		kind: SearchCase, from: `cases c`, id: `c.id`, title: `c.name`, cased: true,
		body:  `concat_ws(E'\n', c.client_name, c.client_phone, c.address, c.notes)`,
		extra: fmt.Sprintf(digitsOf, `c.client_phone`), phone: `c.client_phone`,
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
		kind: SearchQuoteItem, id: `li.id`, title: `li.name`, cased: true,
		from: `line_items li JOIN quotes q ON li.owner_kind = '` + string(ownerQuote) + `' AND q.id = li.owner_id
		       JOIN (SELECT v.case_id, MAX(v.version) AS latest, MAX(v.version) FILTER (WHERE v.status = '` + string(QuoteConfirmed) + `') AS confirmed
		             FROM quotes v GROUP BY v.case_id) qv ON qv.case_id = q.case_id AND q.version IN (qv.latest, qv.confirmed)
		       JOIN cases c ON c.id = q.case_id`,
		body:   `concat_ws(E'\n', li.brand_model, li.note, li.trade)`,
		sortAt: `q.created_at`, parent: `q.id`, version: `q.version`, status: `q.status`, order: `version DESC, id`,
	},
	{
		kind: SearchSelection, from: `material_selections s JOIN cases c ON c.id = s.case_id`, id: `s.id`, cased: true,
		title:  `concat_ws(' ', NULLIF(s.location, ''), s.item)`,
		body:   `concat_ws(E'\n', s.spec, s.note)`,
		sortAt: `s.created_at`, status: `s.status`,
	},
	{
		kind: SearchMaterial, from: `materials m`, id: `m.id`,
		title:  `concat_ws(' ', m.name, NULLIF(m.spec, ''))`,
		body:   `concat_ws(E'\n', NULLIF(m.trade, ''), NULLIF(m.vendor, ''), NULLIF(m.vendor_contact, ''), NULLIF(m.note, ''))`,
		extra:  fmt.Sprintf(digitsOf, `m.vendor_contact`),
		sortAt: `m.updated_at`,
	},
	{
		kind: SearchTodo, from: `case_todos t JOIN cases c ON c.id = t.case_id`, id: `t.id`, title: `t.title`, cased: true,
		body: `''`, sortAt: `t.created_at`,
	},
	{
		kind: SearchMeeting, from: `meeting_notes m JOIN cases c ON c.id = m.case_id`, id: `m.id`, title: `m.title`, cased: true,
		body: `concat_ws(E'\n', m.body, m.attendees)`, extra: meetingSearchWords, sortAt: `m.held_on || m.created_at`,
	},
	{
		kind: SearchAgenda, from: `(SELECT * FROM cases WHERE archived_at IS NULL) c`, id: `c.id`, title: `'開會前準備：這次要談的'`, cased: true,
		body: `''`, extra: meetingSearchWords, sortAt: `c.updated_at`,
	},
	{
		kind: SearchDesignAgreement, id: `a.id`, title: `'設計委託單 第 ' || a.version || ' 版'`, cased: true,
		from: `design_agreements a
		       JOIN (SELECT v.case_id, MAX(v.version) AS latest, MAX(v.version) FILTER (WHERE v.confirmed_at IS NOT NULL) AS confirmed
		             FROM design_agreements v GROUP BY v.case_id) av ON av.case_id = a.case_id AND a.version IN (av.latest, av.confirmed)
		       JOIN cases c ON c.id = a.case_id`,
		body: `concat_ws(E'\n', (SELECT string_agg(line->>'name', E'\n') FROM jsonb_array_elements(a.deliverables::jsonb) line),
		         (SELECT string_agg(line->>'name', E'\n') FROM jsonb_array_elements(a.installments::jsonb) line), NULLIF(a.confirmed_by, ''))`,
		sortAt: `a.updated_at`, version: `a.version`, status: `a.status`, amount: `a.total`,
	},
	{
		kind: SearchConstructionContract, id: `a.id`, title: `'工程合約書 第 ' || a.version || ' 版'`, cased: true,
		from: `construction_contracts a
		       JOIN (SELECT v.case_id, MAX(v.version) AS latest, MAX(v.version) FILTER (WHERE v.confirmed_at IS NOT NULL) AS confirmed
		             FROM construction_contracts v GROUP BY v.case_id) cv ON cv.case_id = a.case_id AND a.version IN (cv.latest, cv.confirmed)
		       JOIN cases c ON c.id = a.case_id`,
		body:   `concat_ws(E'\n', '合約', (SELECT string_agg(clause->>'title', E'\n') FROM jsonb_array_elements(a.content::jsonb->'clauses') clause), NULLIF(a.confirmed_by, ''))`,
		sortAt: `a.updated_at`, version: `a.version`, status: `a.status`, amount: `a.total`,
	},
	{
		kind: SearchProposal, id: `p.id`, title: `p.title`, cased: true,
		from: `design_proposals p JOIN (SELECT v.group_id, MAX(v.version) AS latest FROM design_proposals v GROUP BY v.group_id) pv
		       ON pv.group_id = p.group_id AND pv.latest = p.version JOIN cases c ON c.id = p.case_id`,
		body: `concat_ws(E'\n', p.client_comment, p.designer_note,
		         (SELECT string_agg(concat_ws(' ', o.name, NULLIF(o.description, ''), NULLIF(s.name, ''), NULLIF(s.description, '')), E'\n' ORDER BY o.position, s.position)
		          FROM design_proposal_options o LEFT JOIN design_proposal_sections s ON s.option_id = o.id WHERE o.proposal_id = p.id),
		         (SELECT string_agg(concat_ws(' ', NULLIF(i.title, ''), NULLIF(i.spec, '')), E'\n' ORDER BY i.id)
		          FROM design_proposal_items i JOIN design_proposal_sections s ON s.id = i.section_id JOIN design_proposal_options o ON o.id = s.option_id WHERE o.proposal_id = p.id))`,
		sortAt: `p.updated_at`,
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
		kind: SearchExpense, id: `e.id`, title: `e.payee`, cased: true,
		from:   `case_expenses e JOIN cases c ON c.id = e.case_id LEFT JOIN ` + crewNamesByPayee + ` kn ON kn.payee = e.payee`,
		body:   `concat_ws(E'\n', e.note, e.trade)`,
		extra:  `kn.names`,
		sortAt: `e.spent_on || e.created_at`, amount: `e.amount`,
	},
	{
		kind: SearchDeposit, id: `d.id`, title: `d.payee`, cased: true,
		from:   `case_deposits d JOIN cases c ON c.id = d.case_id LEFT JOIN ` + crewNamesByPayee + ` kn ON kn.payee = d.payee`,
		body:   `d.note`,
		extra:  `kn.names`,
		sortAt: `d.paid_on || d.created_at`, amount: `d.amount`,
		status: `CASE WHEN d.refunded_on <> '' THEN 'refunded' ELSE 'held' END`,
	},
	{
		kind: SearchCrewRequest, from: `crew_requests q JOIN cases c ON c.id = q.case_id`, id: `q.id`, cased: true,
		title:  `concat_ws(' ', q.item, NULLIF(q.quantity, ''))`,
		body:   `concat_ws(E'\n', q.reply, q.requester)`,
		sortAt: `q.created_at`, status: `q.status`,
	},
	{
		kind: SearchCrewIssue, from: `crew_issues i JOIN cases c ON c.id = i.case_id JOIN crew_assignments a ON a.id = i.crew_assignment_id`, id: `i.id`, cased: true,
		title:  `concat_ws(' ', NULLIF(btrim(a.trade), ''), i.reporter)`,
		body:   `concat_ws(E'\n', i.description, i.reply)`,
		sortAt: `i.created_at`, status: `CASE WHEN i.fix_asked_at IS NOT NULL AND i.fix_done_at IS NULL THEN 'fixing' ELSE i.status END`,
	},
	{
		kind: SearchPhoneAgreement, id: `said.id`, cased: true,
		from:   `crew_phone_agreements said LEFT JOIN cases c ON c.id = said.case_id LEFT JOIN crew_assignments a ON a.id = said.crew_assignment_id`,
		title:  `concat_ws(' ', NULLIF(btrim(a.trade), ''), COALESCE(NULLIF(said.crew_name, ''), '師傅'))`,
		body:   `said.said`,
		extra:  `'電話講好'`,
		sortAt: `said.agreed_at`, status: `said.kind`, parent: `COALESCE(a.id, CASE WHEN c.id IS NULL THEN said.crew_contact_id END, 0)`,
	},
	{
		kind: SearchAppointment, from: `case_appointments a JOIN cases c ON c.id = a.case_id`, id: `a.id`, title: `a.title`, cased: true,
		body:   `concat_ws(E'\n', a.place, a.note, a.reply_message)`,
		extra:  meetingSearchWords,
		sortAt: `a.starts_on || 'T' || a.starts_at`, status: `a.reply_status`,
	},
	{
		kind: SearchMeasurement, from: `case_measurements m JOIN cases c ON c.id = m.case_id`, id: `m.id`, title: `m.name`, cased: true,
		body: `m.note`, sortAt: `''`, order: `case_id DESC, id`,
	},
	{
		kind: SearchNeed, from: `client_needs n JOIN cases c ON c.id = n.case_id`, id: `n.id`, title: `n.text`, cased: true,
		body: `concat_ws(E'\n', n.space, NULLIF(n.client_note, ''), NULLIF(n.skip_reason, ''))`, sortAt: `n.created_at`, status: `CASE WHEN n.priority = '` + string(NeedFact) + `' THEN '' ELSE n.status END`,
	},
	{
		kind: SearchOutlet, from: `case_outlets o JOIN cases c ON c.id = o.case_id`, id: `o.id`, cased: true,
		title:  `o.space || ' ' || o.kind || ' ×' || o.quantity`,
		body:   `concat_ws(E'\n', NULLIF(o.purpose, ''), NULLIF(o.note, ''), NULLIF(o.client_note, ''))`,
		sortAt: `o.created_at`,
	},
	{
		kind: SearchCabinet, from: `case_cabinets k JOIN cases c ON c.id = k.case_id`, id: `k.id`, cased: true,
		title:  `k.space || ' ' || k.name`,
		body:   `concat_ws(E'\n', k.kind || ' ' || k.form, NULLIF(k.door, ''), NULLIF(k.board, ''), NULLIF(k.hardware, ''), NULLIF(k.interior, ''), NULLIF(k.note, ''), NULLIF(k.client_note, ''))`,
		sortAt: `k.created_at`,
	},
	{
		kind: SearchLight, from: `case_lights l JOIN cases c ON c.id = l.case_id`, id: `l.id`, cased: true,
		title:  `l.space || ' ' || l.kind || CASE WHEN l.length_cm IS NULL THEN ' ×' || l.quantity ELSE ' ' || l.length_cm || ' cm' END`,
		body:   `concat_ws(E'\n', l.watts || 'W', l.kelvin || 'K', NULLIF(l.purpose, ''), NULLIF(l.model, ''), NULLIF(l.hole, ''), NULLIF(l.note, ''), NULLIF(l.client_note, ''))`,
		sortAt: `l.created_at`,
	},
	{
		kind: SearchDoor, from: `case_doors d JOIN cases c ON c.id = d.case_id`, id: `d.id`, cased: true,
		title:  `d.space || ' ' || d.kind || ' ×' || d.quantity`,
		body:   `concat_ws(E'\n', NULLIF(d.place, ''), d.width_cm || ' × ' || d.height_cm || ' cm', NULLIF(concat_ws(' ', NULLIF(d.opening, ''), NULLIF(d.swing, '')), ''), NULLIF(d.finish, ''), NULLIF(d.lock, ''), NULLIF(d.stopper, ''), NULLIF(d.note, ''), NULLIF(d.client_note, ''))`,
		sortAt: `d.created_at`,
	},
	{
		kind: SearchAircon, from: `case_aircons d JOIN cases c ON c.id = d.case_id`, id: `d.id`, cased: true,
		title:  `d.space || ' ' || d.kind || ' ×' || d.quantity`,
		body:   `concat_ws(E'\n', NULLIF(d.place, ''), TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM (d.cooling_w / 1000.0)::numeric(6,3)::text)) || ' kW', NULLIF('室外機 ' || d.outdoor, '室外機 '), NULLIF(concat_ws(' ', NULLIF(d.drain, ''), NULLIF(d.power, '')), ''), NULLIF(d.also_cools, ''), NULLIF(d.note, ''), NULLIF(d.client_note, ''))`,
		sortAt: `d.created_at`,
	},
	{
		kind: SearchSurface, id: `f.id`, cased: true,
		from:   `case_surfaces f JOIN cases c ON c.id = f.case_id LEFT JOIN material_selections m ON m.id = f.selection_id`,
		title:  `f.space || ' ' || CASE f.surface WHEN 'floor' THEN '地板' WHEN 'wall' THEN '牆面' WHEN 'ceiling' THEN '天花' ELSE '踢腳' END || CASE WHEN f.part <> '' THEN '（' || f.part || '）' ELSE '' END`,
		body:   `concat_ws(E'\n', NULLIF(f.material, ''), m.item, CASE WHEN f.skipped THEN '不做' END)`,
		sortAt: `f.created_at`,
	},
	{
		kind: SearchCrew, from: `crew_contacts k`, id: `k.id`, title: `k.name`,
		body:  `concat_ws(E'\n', replace(k.trades, E'\n', '、'), replace(k.aliases, E'\n', '、'), k.phone, k.line_id, k.note)`,
		extra: fmt.Sprintf(digitsOf, `k.phone`), phone: `k.phone`,
		sortAt: `k.updated_at`,
	},
}

func SearchTerms(query string) ([]string, error) {
	query = strings.TrimSpace(query)
	if phone := domain.PhoneOf(query); len(phone) >= wholePhoneDigits {
		return []string{phone}, nil
	}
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

func orDefault(expr, fallback string) string {
	if expr == "" {
		return fallback
	}
	return expr
}

func (src searchSource) query(groups [][]string) (string, []any) {
	caseColumns := `CAST(0 AS BIGINT) AS case_id, '' AS case_name, false AS archived, false AS finished, '' AS case_text`
	if src.cased {
		caseColumns = `COALESCE(c.id, 0) AS case_id, COALESCE(c.name, '') AS case_name, c.archived_at IS NOT NULL AS archived, c.accepted_at IS NOT NULL AS finished, ` + caseSearchText + ` AS case_text`
	}
	all := make([]string, len(groups))
	some := []string{}
	allArgs := []any{}
	someArgs := []any{}
	for i, group := range groups {
		alternatives := make([]string, len(group))
		for j, word := range group {
			alternatives[j] = `(own || E'\n' || case_text) ILIKE ? ESCAPE '\'`
			some = append(some, `own ILIKE ? ESCAPE '\'`)
			allArgs = append(allArgs, likePattern(word))
			someArgs = append(someArgs, likePattern(word))
		}
		all[i] = `(` + strings.Join(alternatives, " OR ") + `)`
	}
	sql := `SELECT id, case_id, case_name, archived, title, body, sort_at, parent_id, version, status, amount, finished, phone FROM (
	          SELECT ` + src.id + ` AS id, ` + caseColumns + `, ` + src.title + ` AS title, ` + src.body + ` AS body,
	                 concat_ws(E'\n', ` + src.title + `, ` + src.body + `, ` + orDefault(src.extra, `''`) + `) AS own, ` + src.sortAt + ` AS sort_at,
	                 ` + orDefault(src.parent, `CAST(0 AS BIGINT)`) + ` AS parent_id, ` + orDefault(src.version, `CAST(0 AS BIGINT)`) + ` AS version,
	                 ` + orDefault(src.status, `''`) + ` AS status, ` + orDefault(src.amount, `CAST(0 AS BIGINT)`) + ` AS amount, ` + orDefault(src.phone, `''`) + ` AS phone
	          FROM ` + src.from + `
	        ) hit
	        WHERE ` + strings.Join(all, " AND ") + ` AND (` + strings.Join(some, " OR ") + `)
	        ORDER BY archived, finished, sort_at DESC, ` + orDefault(src.order, `id DESC`) + `
	        LIMIT ?`
	args := make([]any, 0, len(allArgs)+len(someArgs)+1)
	args = append(args, allArgs...)
	args = append(args, someArgs...)
	return sql, append(args, searchHitsPerKind+1)
}

func (s *Store) Search(ctx context.Context, query string) (SearchResults, error) {
	terms, err := SearchTerms(query)
	if err != nil {
		return SearchResults{}, err
	}
	results := SearchResults{Terms: terms, Synonyms: []string{}, Groups: []SearchGroup{}}
	if len(terms) == 0 {
		return results, nil
	}
	groups := make([][]string, len(terms))
	words := []string{}
	seen := map[string]bool{}
	for _, term := range terms {
		seen[strings.ToLower(term)] = true
	}
	for i, term := range terms {
		groups[i] = ExpandSearchTerm(term)
		if phone := domain.PhoneOf(term); len(phone) >= phoneSearchDigits && phone != term {
			groups[i] = append(groups[i], phone)
		}
		words = append(words, groups[i]...)
		for _, synonym := range ExpandSearchTerm(term)[1:] {
			if key := strings.ToLower(synonym); !seen[key] {
				seen[key] = true
				results.Synonyms = append(results.Synonyms, synonym)
			}
		}
	}
	found := make([]SearchGroup, len(searchSources))
	steps := make([]func(context.Context) error, len(searchSources))
	for i, src := range searchSources {
		steps[i] = func(ctx context.Context) error {
			var err error
			found[i], err = s.searchSource(ctx, src, groups, words)
			return err
		}
	}
	if err := s.concurrentlyUpTo(ctx, maxSearchesAtOnce, steps...); err != nil {
		return SearchResults{}, err
	}
	if len(terms) == 1 && len(domain.PhoneOf(terms[0])) >= phoneSearchDigits {
		slices.SortStableFunc(found, func(a, b SearchGroup) int { return cmp.Compare(phoneOrder(a.Kind), phoneOrder(b.Kind)) })
	}
	for _, group := range found {
		if len(group.Hits) > 0 {
			results.Groups = append(results.Groups, group)
		}
	}
	return results, nil
}

func phoneOrder(kind SearchKind) int {
	switch kind {
	case SearchCrew:
		return 0
	case SearchCase:
		return 1
	default:
		return 2
	}
}

func (s *Store) searchSource(ctx context.Context, src searchSource, groups [][]string, words []string) (SearchGroup, error) {
	sql, args := src.query(groups)
	rows, err := s.db.QueryContext(ctx, sql, args...)
	if err != nil {
		return SearchGroup{}, fmt.Errorf("search %s: %w", src.kind, err)
	}
	defer func() { _ = rows.Close() }()
	group := SearchGroup{Kind: src.kind, Hits: []SearchHit{}}
	for rows.Next() {
		var hit SearchHit
		var body, sortAt string
		if err := rows.Scan(&hit.ID, &hit.CaseID, &hit.CaseName, &hit.Archived, &hit.Title, &body, &sortAt, &hit.ParentID, &hit.Version, &hit.Status, &hit.Amount, &hit.Finished, &hit.Phone); err != nil {
			return SearchGroup{}, fmt.Errorf("scan %s hit: %w", src.kind, err)
		}
		if len(group.Hits) == searchHitsPerKind {
			group.More = true
			break
		}
		hit.Snippet = Snippet(body, words)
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
