package store

import (
	"cmp"
	"context"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CaseState string

const (
	CaseRunning  CaseState = "running"
	CaseFinished CaseState = "finished"
	CaseArchived CaseState = "archived"
)

const SearchedCase domain.AskKind = "case"

const (
	mostRunningAnswers = 60
	mostEndedAnswers   = 8
	mostEndedSearched  = 40
	mostSpacesOfCase   = 3
	mostVisitsShown    = 3
	phoneSearchDigits  = 4
)

type SpaceAnswer struct {
	Sheet     SpaceSheet    `json:"sheet"`
	Choices   []SpaceChoice `json:"choices"`
	Scheduled bool          `json:"scheduled"`
}

type VisitAnswer struct {
	ID        int64  `json:"id"`
	Trade     string `json:"trade"`
	CrewName  string `json:"crewName"`
	Phone     string `json:"phone"`
	StartsOn  string `json:"startsOn"`
	EndsOn    string `json:"endsOn"`
	Done      bool   `json:"done"`
	Confirmed bool   `json:"confirmed"`
}

type QuoteAnswer struct {
	ID         int64       `json:"id"`
	Version    int64       `json:"version"`
	Status     QuoteStatus `json:"status"`
	Total      int64       `json:"total"`
	ValidUntil string      `json:"validUntil"`
}

type PaymentAnswer struct {
	ID               int64  `json:"id"`
	Label            string `json:"label"`
	Amount           int64  `json:"amount"`
	DueOn            string `json:"dueOn"`
	DaysOverdue      int    `json:"daysOverdue"`
	Requested        bool   `json:"requested"`
	TransferReported bool   `json:"transferReported"`
}

type SearchAnswer struct {
	Kind          domain.AskKind  `json:"kind"`
	CaseID        int64           `json:"caseId"`
	CaseName      string          `json:"caseName"`
	ClientName    string          `json:"clientName"`
	State         CaseState       `json:"state"`
	Trade         string          `json:"trade,omitempty"`
	Space         *SpaceAnswer    `json:"space,omitempty"`
	Visits        []VisitAnswer   `json:"visits,omitempty"`
	Quotes        []QuoteAnswer   `json:"quotes,omitempty"`
	Payments      []PaymentAnswer `json:"payments,omitempty"`
	ProgressToken string          `json:"progressToken,omitempty"`
}

type SearchAnswers struct {
	Answers []SearchAnswer `json:"answers"`

	MoveInWord string `json:"-"`
	NamesCase  bool   `json:"-"`
}

type searchedCase struct {
	id                     int64
	name, client, clientAt string
	phone                  string
	state                  CaseState
}

func (c searchedCase) match(term string) domain.NameMatch {
	if matched := domain.MatchName(c.name+"\n"+c.client+"\n"+c.clientAt, term); matched != domain.NameMissing {
		return matched
	}
	if digits := domain.PhoneOf(term); len(digits) >= phoneSearchDigits && strings.Contains(c.phone, digits) {
		return domain.NameWritten
	}
	return domain.NameMissing
}

func (c searchedCase) answer(kind domain.AskKind) SearchAnswer {
	return SearchAnswer{Kind: kind, CaseID: c.id, CaseName: c.name, ClientName: c.client, State: c.state}
}

func (s *Store) searchedCases(ctx context.Context) ([]searchedCase, error) {
	cases := []searchedCase{}
	err := eachRow(ctx, s.db, "cases to answer about", `SELECT id, name, client_name, address, regexp_replace(client_phone, '[^0-9]', '', 'g'),
		CASE WHEN archived_at IS NOT NULL THEN 'archived' WHEN accepted_at IS NOT NULL THEN 'finished' ELSE 'running' END
		FROM cases WHERE NOT is_sample ORDER BY archived_at IS NOT NULL, accepted_at IS NOT NULL, updated_at DESC, id DESC`, nil, func(row rowScanner) error {
		var c searchedCase
		err := row.Scan(&c.id, &c.name, &c.client, &c.clientAt, &c.phone, &c.state)
		cases = append(cases, c)
		return err
	})
	return cases, err
}

func matchingAll(cases []searchedCase, terms []string) []searchedCase {
	return slices.DeleteFunc(slices.Clone(cases), func(c searchedCase) bool {
		return slices.ContainsFunc(terms, func(term string) bool { return c.match(term) == domain.NameMissing })
	})
}

func withoutEnded(cases []searchedCase, mostEnded int) []searchedCase {
	kept, ended := []searchedCase{}, 0
	for _, c := range cases {
		if c.state != CaseRunning {
			if ended++; ended > mostEnded {
				break
			}
		}
		kept = append(kept, c)
	}
	return kept
}

func unglued(terms []string, cases []searchedCase) []string {
	pulledApart := []string{}
	for _, term := range terms {
		rest, ask, found := domain.SplitAsk(term)
		if _, alsoAsk := domain.AskOf(rest); found && !alsoAsk && len(matchingAll(cases, []string{rest})) > 0 {
			pulledApart = append(pulledApart, rest, ask.Word)
			continue
		}
		pulledApart = append(pulledApart, term)
	}
	return pulledApart
}

func (s *Store) SearchAnswers(ctx context.Context, query string) (SearchAnswers, error) {
	found := SearchAnswers{Answers: []SearchAnswer{}}
	terms, err := SearchTerms(query)
	if err != nil || len(terms) == 0 {
		return found, err
	}
	cases, err := s.searchedCases(ctx)
	if err != nil {
		return found, err
	}
	terms = unglued(terms, cases)
	for _, knownWord := range []bool{true, false} {
		for i, term := range terms {
			ask, known := domain.AskOf(term)
			asked := matchingAll(cases, slices.Delete(slices.Clone(terms), i, i+1))
			if known != knownWord || len(asked) == 0 || (len(terms) == 1 && !slices.Contains([]domain.AskKind{domain.AskSpace, domain.AskHistory, domain.AskLookback, domain.AskMoveIn}, ask.Kind)) {
				continue
			}
			asks := []domain.SearchAsk{ask}
			if !known {
				asks = []domain.SearchAsk{{Kind: domain.AskSpace, Word: term}, {Kind: domain.AskTrade, Word: term}}
			}
			for _, ask := range asks {
				answers, err := s.answersTo(ctx, ask, known, asked)
				if err != nil {
					return found, err
				}
				if len(answers) > 0 {
					found.Answers, found.NamesCase = answers, len(terms) > 1
					if ask.Kind == domain.AskMoveIn {
						found.MoveInWord = ask.Word
					}
					return found, nil
				}
			}
		}
	}
	for _, c := range withoutEnded(matchingAll(cases, terms), mostEndedAnswers) {
		if slices.ContainsFunc(terms, func(term string) bool { return c.match(term) == domain.NameInPieces }) && len(found.Answers) < mostEndedAnswers {
			found.Answers = append(found.Answers, c.answer(SearchedCase))
		}
	}
	return found, nil
}

func (s *Store) answersTo(ctx context.Context, ask domain.SearchAsk, known bool, cases []searchedCase) ([]SearchAnswer, error) {
	if ask.Kind == domain.AskSpace {
		return s.spaceAnswers(ctx, ask.Word, withoutEnded(cases, mostEndedSearched))
	}
	cases = withoutEnded(cases, mostEndedAnswers)
	cases = cases[:min(len(cases), mostRunningAnswers)]
	scope := someCases(idsOf(cases))
	switch ask.Kind {
	case domain.AskTrade:
		return s.tradeAnswers(ctx, ask.Word, known, scope, cases)
	case domain.AskQuote:
		return s.quoteAnswers(ctx, scope, cases)
	case domain.AskPayment:
		return s.paymentAnswers(ctx, scope, cases)
	case domain.AskHistory:
		return answersOf(domain.AskHistory, cases, func(*SearchAnswer) {}), nil
	case domain.AskLookback, domain.AskMoveIn:
		answers := []SearchAnswer{}
		for _, c := range cases {
			if (c.state == CaseRunning) == (ask.Kind == domain.AskMoveIn) {
				answers = append(answers, c.answer(ask.Kind))
			}
		}
		return answers, nil
	default:
		return s.progressAnswers(ctx, scope, cases)
	}
}

func idsOf(cases []searchedCase) []int64 {
	ids := make([]int64, len(cases))
	for i, c := range cases {
		ids[i] = c.id
	}
	return ids
}

func spacesCalled(word string, spaces []SpaceSheet) []SpaceSheet {
	keys := []string{}
	for _, spelled := range ExpandSearchTerm(word) {
		keys = append(keys, domain.SpaceKey(spelled))
	}
	called := func(fits func(key, wanted string) bool) []SpaceSheet {
		found := []SpaceSheet{}
		for _, space := range spaces {
			if space.Kind != SpaceUnplaced && slices.ContainsFunc(space.Names, func(name string) bool {
				return slices.ContainsFunc(keys, func(wanted string) bool { return fits(domain.SpaceKey(name), wanted) })
			}) {
				found = append(found, space)
			}
		}
		return found[:min(len(found), mostSpacesOfCase)]
	}
	if domain.IsWholeHome(strings.TrimSpace(word)) {
		return slices.DeleteFunc(slices.Clone(spaces), func(space SpaceSheet) bool { return space.Kind != SpaceWhole })
	}
	if exact := called(func(key, wanted string) bool { return key == wanted }); len(exact) > 0 {
		return exact
	}
	return called(strings.Contains)
}

type askedSpaces struct {
	searchedCase
	spaces []SpaceSheet
}

func (s *Store) spaceAnswers(ctx context.Context, word string, cases []searchedCase) ([]SearchAnswer, error) {
	places := newSpaceSources()
	if err := s.readPlacesWithQuotes(ctx, someCases(idsOf(cases)), places); err != nil {
		return nil, err
	}
	asked, shown, ended := []askedSpaces{}, []searchedCase{}, 0
	for _, c := range cases {
		called := spacesCalled(word, places.spacesOf(Case{ID: c.id}).Spaces)
		if len(called) == 0 || (c.state == CaseRunning && len(asked) == mostRunningAnswers) || (c.state != CaseRunning && ended == mostEndedAnswers) {
			continue
		}
		if c.state != CaseRunning {
			ended++
		}
		asked, shown = append(asked, askedSpaces{c, called}), append(shown, c)
	}
	if len(asked) == 0 {
		return nil, nil
	}
	found, err := s.readDecidedInSpaces(ctx, someCases(idsOf(shown)))
	if err != nil {
		return nil, err
	}
	answers := []SearchAnswer{}
	for _, c := range asked {
		filled := found.spacesOf(Case{ID: c.id})
		scheduled := slices.ContainsFunc(filled.Spaces, func(sheet SpaceSheet) bool { return len(sheet.Surfaces) > 0 })
		for _, space := range c.spaces {
			sheet := *newSpaceSheet(space.Name, space.Kind)
			if at := slices.IndexFunc(filled.Spaces, space.isSameAs); at >= 0 {
				sheet = filled.Spaces[at]
				sheet.Name = space.Name
			}
			answer := c.answer(domain.AskSpace)
			answer.Space = &SpaceAnswer{Sheet: sheet, Choices: sheet.choicesOf(filled.Choices), Scheduled: scheduled}
			answers = append(answers, answer)
		}
	}
	return answers, nil
}

func (sheet SpaceSheet) isSameAs(other SpaceSheet) bool {
	return sheet.Kind == other.Kind && (sheet.Kind != SpaceRoom || slices.ContainsFunc(other.Names, func(name string) bool { return slices.Contains(sheet.Names, name) }))
}

func (sheet SpaceSheet) choicesOf(choices []SpaceChoice) []SpaceChoice {
	return slices.DeleteFunc(slices.Clone(choices), func(choice SpaceChoice) bool {
		return !slices.Contains(sheet.Choices, choice.ID) && !slices.ContainsFunc(sheet.Surfaces, func(finish SurfaceFinish) bool { return finish.SelectionID == choice.ID })
	})
}

func (s *Store) readDecidedInSpaces(ctx context.Context, scope caseScope) (*spaceSources, error) {
	found := newSpaceSources()
	return found, s.Together(ctx,
		func(ctx context.Context) (err error) {
			found.selections, err = s.listSelections(ctx, scope)
			return err
		},
		func(ctx context.Context) (err error) { found.rooms, err = s.listMeasurements(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.needs, err = s.listNeeds(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.outlets, err = s.listOutlets(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.cabinets, err = s.listCabinets(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.lights, err = s.listLights(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.doors, err = s.listDoors(ctx, scope); return err },
		func(ctx context.Context) (err error) {
			found.surfaces, err = s.listSurfaceFinishes(ctx, scope)
			return err
		},
		func(ctx context.Context) (err error) { found.items, err = s.listClientItems(ctx, scope); return err })
}

func (s *Store) tradeAnswers(ctx context.Context, word string, known bool, scope caseScope, cases []searchedCase) ([]SearchAnswer, error) {
	where, args := scope.filter("a.case_id")
	visits := byCase[VisitAnswer]{}
	err := eachRow(ctx, s.db, "visits of a trade", `SELECT a.case_id, a.id, a.trade, a.crew_name,
		COALESCE(NULLIF(a.crew_phone, ''), (SELECT k.phone FROM crew_contacts k WHERE a.crew_name <> '' AND (k.name = a.crew_name OR a.crew_name = ANY(`+crewAliasesOf+`)) ORDER BY k.id LIMIT 1), ''),
		a.starts_on, a.ends_on, a.done_at IS NOT NULL, a.confirmed_at IS NOT NULL FROM `+siteVisits+` a WHERE `+where+` ORDER BY a.starts_on, a.id`, args, func(row rowScanner) error {
		var caseID int64
		var visit VisitAnswer
		err := row.Scan(&caseID, &visit.ID, &visit.Trade, &visit.CrewName, &visit.Phone, &visit.StartsOn, &visit.EndsOn, &visit.Done, &visit.Confirmed)
		if slices.ContainsFunc(domain.SplitTrades(visit.Trade), func(trade string) bool { return sameTradeInSearch(trade, word) }) {
			visits.add(caseID, visit)
		}
		return err
	})
	if err != nil || (len(visits) == 0 && !known) {
		return nil, err
	}
	answers := []SearchAnswer{}
	for _, c := range cases {
		answer := c.answer(domain.AskTrade)
		answer.Trade = word
		answer.Visits = visitsToTell(visits.of(c.id))
		if len(answer.Visits) > 0 || c.state == CaseRunning {
			answers = append(answers, answer)
		}
	}
	slices.SortStableFunc(answers, func(a, b SearchAnswer) int {
		return cmp.Or(cmp.Compare(caseStateOrder[a.State], caseStateOrder[b.State]), cmp.Compare(min(len(b.Visits), 1), min(len(a.Visits), 1)))
	})
	return answers, nil
}

var caseStateOrder = map[CaseState]int{CaseRunning: 0, CaseFinished: 1, CaseArchived: 2}

func sameTradeInSearch(trade, word string) bool {
	return slices.ContainsFunc(ExpandSearchTerm(word), func(spelled string) bool { return domain.SameTrade(trade, spelled) })
}

func visitsToTell(visits []VisitAnswer) []VisitAnswer {
	left := slices.DeleteFunc(slices.Clone(visits), func(visit VisitAnswer) bool { return visit.Done })
	if len(left) > 0 {
		return left[:min(len(left), mostVisitsShown)]
	}
	return visits[max(0, len(visits)-1):]
}

func (s *Store) quoteAnswers(ctx context.Context, scope caseScope, cases []searchedCase) ([]SearchAnswer, error) {
	where, args := scope.filter("q.case_id")
	quotes := byCase[QuoteAnswer]{}
	err := eachRow(ctx, s.db, "quotes of cases", `SELECT q.case_id, q.id, q.version, q.status, q.total, COALESCE(q.valid_until, '') FROM quotes q
		JOIN (SELECT v.case_id, MAX(v.version) AS latest, MAX(v.version) FILTER (WHERE v.status = ?) AS confirmed FROM quotes v GROUP BY v.case_id) v ON v.case_id = q.case_id AND q.version IN (v.latest, v.confirmed)
		WHERE `+where+` ORDER BY q.version DESC`, append([]any{QuoteConfirmed}, args...), func(row rowScanner) error {
		var caseID int64
		var quote QuoteAnswer
		err := row.Scan(&caseID, &quote.ID, &quote.Version, &quote.Status, &quote.Total, &quote.ValidUntil)
		quotes.add(caseID, quote)
		return err
	})
	return answersOf(domain.AskQuote, cases, func(answer *SearchAnswer) { answer.Quotes = quotes.of(answer.CaseID) }), err
}

func answersOf(kind domain.AskKind, cases []searchedCase, fill func(*SearchAnswer)) []SearchAnswer {
	answers := make([]SearchAnswer, len(cases))
	for i, c := range cases {
		answers[i] = c.answer(kind)
		fill(&answers[i])
	}
	return answers
}

func (s *Store) paymentAnswers(ctx context.Context, scope caseScope, cases []searchedCase) ([]SearchAnswer, error) {
	var due []Receivable
	next := map[int64]PaymentAnswer{}
	err := s.Together(ctx,
		readInto(&due, func(ctx context.Context) ([]Receivable, error) { return s.listReceivables(ctx, scope, s.Now()) }),
		func(ctx context.Context) error { return s.readNextInstallments(ctx, scope, next) })
	if err != nil {
		return nil, err
	}
	payments := byCase[PaymentAnswer]{}
	for _, r := range due {
		payments.add(r.CaseID, PaymentAnswer{ID: r.MilestoneID, Label: r.Name, Amount: r.Amount, DueOn: r.DueOn, DaysOverdue: r.DaysOverdue, Requested: true, TransferReported: r.TransferReported})
	}
	return answersOf(domain.AskPayment, cases, func(answer *SearchAnswer) {
		answer.Payments = payments.of(answer.CaseID)
		if coming, planned := next[answer.CaseID]; len(answer.Payments) == 0 && planned {
			answer.Payments = []PaymentAnswer{coming}
		}
	}), nil
}

func (s *Store) readNextInstallments(ctx context.Context, scope caseScope, next map[int64]PaymentAnswer) error {
	where, args := scope.filter("c.id")
	return eachRow(ctx, s.db, "next installments", `SELECT DISTINCT ON (c.id) c.id, m.id, `+installmentLabel+`, m.amount FROM payment_milestones m JOIN cases c ON c.id = m.case_id
		WHERE m.requested_at IS NULL AND m.paid_at IS NULL AND m.amount > 0 AND `+where+` ORDER BY c.id, m.kind <> ?, m.position, m.id`, append(args, MilestoneDesign), func(row rowScanner) error {
		var caseID int64
		var payment PaymentAnswer
		err := row.Scan(&caseID, &payment.ID, &payment.Label, &payment.Amount)
		next[caseID] = payment
		return err
	})
}

func (s *Store) progressAnswers(ctx context.Context, scope caseScope, cases []searchedCase) ([]SearchAnswer, error) {
	tokens, err := activeShareTokensForCase(ctx, s.db, ShareProgress, scope)
	return answersOf(domain.AskProgress, cases, func(answer *SearchAnswer) { answer.ProgressToken = tokens[answer.CaseID] }), err
}
