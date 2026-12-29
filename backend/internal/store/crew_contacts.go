package store

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxCrewContacts       = 500
	maxCrewContactTrades  = 5
	maxCrewTradeRunes     = 20
	maxCrewNameRunes      = 40
	maxCrewPhoneRunes     = 30
	maxCrewLineIDRunes    = 50
	maxCrewContactNote    = 500
	maxCrewContactHistory = 100
	maxCrewAliases        = 10
	maxCrewSuggestions    = 10
	maxPayeeCandidates    = 50
	crewListSeparator     = "\n"
)

const crewAliasesOf = `string_to_array(k.aliases, E'\n')`

const crewNameKeys = `(SELECT id AS contact_id, name AS crew_name FROM crew_contacts
		 UNION SELECT id, unnest(` + crewAliasesOf + `) FROM crew_contacts k)`

const crewAssignmentMatches = `(SELECT n.contact_id, a.id AS assignment_id FROM ` + crewNameKeys + ` n JOIN crew_assignments a ON a.crew_name = n.crew_name
		 UNION SELECT k.id, a.id FROM crew_contacts k JOIN crew_assignments a
		   ON regexp_replace(a.crew_phone, '[^0-9]', '', 'g') = regexp_replace(k.phone, '[^0-9]', '', 'g')
		 WHERE regexp_replace(k.phone, '[^0-9]', '', 'g') <> '')`

const crewPayeeMatch = `(e.payee = k.name OR e.payee = ANY(` + crewAliasesOf + `))`

const crewContactMatch = `(a.crew_name = k.name OR a.crew_name = ANY(` + crewAliasesOf + `) OR (regexp_replace(k.phone, '[^0-9]', '', 'g') <> '' AND regexp_replace(a.crew_phone, '[^0-9]', '', 'g') = regexp_replace(k.phone, '[^0-9]', '', 'g')))`

var nonDigits = regexp.MustCompile(`[^0-9]`)

type CrewContactInput struct {
	Name    string   `json:"name"`
	Trades  []string `json:"trades"`
	Phone   string   `json:"phone"`
	LineID  string   `json:"lineId"`
	Note    string   `json:"note"`
	Aliases []string `json:"aliases"`
}

type CrewAliasInput struct {
	Alias string `json:"alias"`
}

type CrewPayeeSuggestion struct {
	Payee  string   `json:"payee"`
	Count  int      `json:"count"`
	Trades []string `json:"trades"`
}

type CrewContact struct {
	ID           int64  `json:"id"`
	LastWorkedOn string `json:"lastWorkedOn"`
	CaseCount    int    `json:"caseCount"`
	CrewContactInput
	Insurance CrewInsurance `json:"insurance"`
	Track     *CrewTrack    `json:"track,omitempty"`
}

type CrewContactAssignment struct {
	ID       int64      `json:"id"`
	CaseID   int64      `json:"caseId"`
	CaseName string     `json:"caseName"`
	Trade    string     `json:"trade"`
	StartsOn string     `json:"startsOn"`
	EndsOn   string     `json:"endsOn"`
	DoneAt   *time.Time `json:"doneAt"`
	Archived bool       `json:"archived"`

	Confirmed bool `json:"confirmed"`
}

type CrewCasePayment struct {
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Paid     int64  `json:"paid"`
	Unpaid   int64  `json:"unpaid"`
}

type CrewContactDetail struct {
	Contact     CrewContact             `json:"contact"`
	Assignments []CrewContactAssignment `json:"assignments"`
	Payments    []CrewCasePayment       `json:"payments"`
	PaidTotal   int64                   `json:"paidTotal"`
	UnpaidTotal int64                   `json:"unpaidTotal"`
	RecentPaid  []Payable               `json:"recentPaid"`
	Claims      []CrewContactClaim      `json:"claims"`
	LastPays    []CrewLastPay           `json:"lastPays"`
	WorkPhotos  []CrewWorkPhoto         `json:"workPhotos"`
	Record      CrewRecord              `json:"record"`

	PayeeSuggestions []CrewPayeeSuggestion `json:"payeeSuggestions"`

	StatementToken       string              `json:"statementToken"`
	StatementOpens       CrewStatementOpens  `json:"statementOpens"`
	LatestStatementReply *CrewStatementReply `json:"latestStatementReply"`

	ScheduleToken        string     `json:"scheduleToken"`
	ScheduleLastOpenedAt *time.Time `json:"scheduleLastOpenedAt"`

	BankAccount *CrewBankAccount `json:"bankAccount"`

	PhoneAgreements []PlacedPhoneAgreement `json:"phoneAgreements"`
}

type CrewImportResult struct {
	Imported        int                   `json:"imported"`
	PayeeCandidates []CrewPayeeSuggestion `json:"payeeCandidates"`
}

func phoneDigits(phone string) string {
	return nonDigits.ReplaceAllString(phone, "")
}

func crewNameText(name string) string {
	return strings.Join(strings.Fields(name), " ")
}

func normalizedAliases(aliases []string, name string) []string {
	result := []string{}
	for _, alias := range aliases {
		alias = crewNameText(alias)
		if alias != "" && alias != name && !slices.Contains(result, alias) {
			result = append(result, alias)
		}
	}
	return result
}

func (contact CrewContact) payeeNames() []string {
	return append([]string{contact.Name}, contact.Aliases...)
}

func normalizedTrades(trades []string) []string {
	result := []string{}
	for _, trade := range trades {
		trade = strings.TrimSpace(trade)
		if trade != "" && !slices.ContainsFunc(result, func(kept string) bool { return domain.SameTrade(kept, trade) }) {
			result = append(result, trade)
		}
	}
	return result
}

func checkTradeLimits(trades []string) error {
	tooLong := func(trade string) bool { return utf8.RuneCountInString(trade) > maxCrewTradeRunes }
	if len(trades) > maxCrewContactTrades || slices.ContainsFunc(trades, tooLong) {
		return fmt.Errorf("%w: too many crew trades", ErrInvalid)
	}
	return nil
}

func (input CrewContactInput) normalized() (CrewContactInput, error) {
	input.Name = crewNameText(input.Name)
	input.Phone = strings.TrimSpace(input.Phone)
	input.LineID = strings.TrimSpace(input.LineID)
	input.Note = strings.TrimSpace(input.Note)
	input.Trades = normalizedTrades(input.Trades)
	input.Aliases = normalizedAliases(input.Aliases, input.Name)
	if input.Name == "" {
		return input, fmt.Errorf("%w: crew name is required", ErrInvalid)
	}
	if len(input.Aliases) > maxCrewAliases {
		return input, fmt.Errorf("%w: too many crew aliases", ErrInvalid)
	}
	for _, alias := range input.Aliases {
		if utf8.RuneCountInString(alias) > maxCrewNameRunes {
			return input, fmt.Errorf("%w: too many crew aliases", ErrInvalid)
		}
	}
	if err := checkTradeLimits(input.Trades); err != nil {
		return input, err
	}
	if utf8.RuneCountInString(input.Name) > maxCrewNameRunes || utf8.RuneCountInString(input.Phone) > maxCrewPhoneRunes ||
		utf8.RuneCountInString(input.LineID) > maxCrewLineIDRunes || utf8.RuneCountInString(input.Note) > maxCrewContactNote {
		return input, fmt.Errorf("%w: crew contact is too long", ErrInvalid)
	}
	return input, nil
}

func splitLines(stored string) []string {
	if stored == "" {
		return []string{}
	}
	return strings.Split(stored, crewListSeparator)
}

func (s *Store) queryCrewContacts(ctx context.Context, where string, args ...any) ([]CrewContact, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT k.id, k.name, k.trades, k.aliases, k.phone, k.line_id, k.note, COALESCE(MAX(a.ends_on), ''), COUNT(DISTINCT a.case_id),
		        k.insurance_expires_on, k.insurance_note, k.insurance_updated_at, k.insurance_updated_by
		 FROM crew_contacts k LEFT JOIN (`+crewAssignmentMatches+` m JOIN `+siteVisits+` a ON a.id = m.assignment_id AND `+notOfSample("a.case_id")+`) ON m.contact_id = k.id
		 WHERE `+where+`
		 GROUP BY k.id
		 ORDER BY COALESCE(MAX(a.ends_on), '') DESC, k.name, k.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list crew contacts: %w", err)
	}
	defer func() { _ = rows.Close() }()
	contacts := []CrewContact{}
	for rows.Next() {
		var contact CrewContact
		var trades, aliases, insuranceExpiresOn, insuranceNote, insuranceUpdatedBy string
		var insuranceUpdatedAt sql.NullString
		if err := rows.Scan(&contact.ID, &contact.Name, &trades, &aliases, &contact.Phone, &contact.LineID, &contact.Note, &contact.LastWorkedOn, &contact.CaseCount,
			&insuranceExpiresOn, &insuranceNote, &insuranceUpdatedAt, &insuranceUpdatedBy); err != nil {
			return nil, fmt.Errorf("scan crew contact: %w", err)
		}
		contact.Insurance = scanCrewInsurance(insuranceExpiresOn, insuranceNote, insuranceUpdatedAt, insuranceUpdatedBy)
		contact.Trades = splitLines(trades)
		contact.Aliases = splitLines(aliases)
		contacts = append(contacts, contact)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew contacts: %w", err)
	}
	return contacts, nil
}

func (s *Store) ListCrewContacts(ctx context.Context) ([]CrewContact, error) {
	var contacts []CrewContact
	var history crewWorkHistory
	err := s.Together(ctx,
		readInto(&contacts, func(ctx context.Context) ([]CrewContact, error) { return s.queryCrewContacts(ctx, `TRUE`) }),
		readInto(&history, s.allCrewWork))
	if err != nil {
		return nil, err
	}
	history.addTracks(contacts)
	return contacts, nil
}

func (s *Store) getCrewContact(ctx context.Context, id int64) (CrewContact, error) {
	contacts, err := s.queryCrewContacts(ctx, `k.id = ?`, id)
	if err != nil {
		return CrewContact{}, err
	}
	if len(contacts) == 0 {
		return CrewContact{}, ErrNotFound
	}
	return contacts[0], nil
}

func lockCrewContacts(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, `LOCK TABLE crew_contacts IN SHARE ROW EXCLUSIVE MODE`); err != nil {
		return fmt.Errorf("lock crew contacts: %w", err)
	}
	return nil
}

func ensureCrewNamesFree(ctx context.Context, tx *Tx, input CrewContactInput, exceptID int64) error {
	var nameTaken, nameIsAlias, aliasTaken bool
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(BOOL_OR(name = ?), FALSE),
		        COALESCE(BOOL_OR(? = ANY(`+crewAliasesOf+`)), FALSE),
		        COALESCE(BOOL_OR(name = ANY(?::text[]) OR `+crewAliasesOf+` && ?::text[]), FALSE)
		 FROM crew_contacts k WHERE id <> ?`,
		input.Name, input.Name, input.Aliases, input.Aliases, exceptID).Scan(&nameTaken, &nameIsAlias, &aliasTaken)
	if err != nil {
		return fmt.Errorf("check crew contact name: %w", err)
	}
	switch {
	case nameTaken:
		return fmt.Errorf("%w: crew contact already exists", ErrInvalid)
	case nameIsAlias:
		return fmt.Errorf("%w: crew name is another crew's alias", ErrInvalid)
	case aliasTaken:
		return fmt.Errorf("%w: crew alias is already used", ErrInvalid)
	}
	return nil
}

func countCrewContacts(ctx context.Context, tx *Tx) (int, error) {
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM crew_contacts`).Scan(&count); err != nil {
		return 0, fmt.Errorf("count crew contacts: %w", err)
	}
	return count, nil
}

func insertCrewContact(ctx context.Context, tx *Tx, input CrewContactInput, now string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO crew_contacts (name, trades, aliases, phone, line_id, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		input.Name, strings.Join(input.Trades, crewListSeparator), strings.Join(input.Aliases, crewListSeparator), input.Phone, input.LineID, input.Note, now, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert crew contact: %w", err)
	}
	return id, nil
}

func (s *Store) CreateCrewContact(ctx context.Context, input CrewContactInput) (CrewContact, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewContact{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCrewContacts(ctx, tx); err != nil {
			return err
		}
		if err := ensureCrewNamesFree(ctx, tx, input, 0); err != nil {
			return err
		}
		count, err := countCrewContacts(ctx, tx)
		if err != nil {
			return err
		}
		if count >= maxCrewContacts {
			return fmt.Errorf("%w: too many crew contacts", ErrInvalid)
		}
		id, err = insertCrewContact(ctx, tx, input, s.timestamp())
		return err
	})
	if err != nil {
		return CrewContact{}, err
	}
	return s.getCrewContact(ctx, id)
}

func (s *Store) UpdateCrewContact(ctx context.Context, id int64, input CrewContactInput) (CrewContact, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewContact{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCrewContacts(ctx, tx); err != nil {
			return err
		}
		return s.updateCrewContactTx(ctx, tx, id, input)
	})
	if err != nil {
		return CrewContact{}, err
	}
	return s.getCrewContact(ctx, id)
}

func (s *Store) updateCrewContactTx(ctx context.Context, tx *Tx, id int64, input CrewContactInput) error {
	if err := ensureCrewNamesFree(ctx, tx, input, id); err != nil {
		return err
	}
	if err := changePhoneOnOpenVisits(ctx, tx, id, input.Phone); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx,
		`UPDATE crew_contacts SET name = ?, trades = ?, aliases = ?, phone = ?, line_id = ?, note = ?, updated_at = ? WHERE id = ?`,
		input.Name, strings.Join(input.Trades, crewListSeparator), strings.Join(input.Aliases, crewListSeparator),
		input.Phone, input.LineID, input.Note, s.timestamp(), id)
	if err != nil {
		return fmt.Errorf("update crew contact: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func changePhoneOnOpenVisits(ctx context.Context, tx *Tx, id int64, phone string) error {
	if phoneDigits(phone) == "" {
		return nil
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments a SET crew_phone = ? FROM crew_contacts k
		 WHERE k.id = ? AND k.phone <> ? AND a.done_confirmed_at IS NULL AND `+crewContactMatch+`
		   AND regexp_replace(a.crew_phone, '[^0-9]', '', 'g') = regexp_replace(k.phone, '[^0-9]', '', 'g')
		   AND NOT EXISTS (SELECT 1 FROM `+crewNameKeys+` other WHERE other.crew_name = a.crew_name AND other.contact_id <> k.id)`,
		phone, id, phone); err != nil {
		return fmt.Errorf("change crew phone on open visits: %w", err)
	}
	return nil
}

func (s *Store) AddCrewAlias(ctx context.Context, id int64, alias CrewAliasInput) (CrewContact, error) {
	if crewNameText(alias.Alias) == "" {
		return CrewContact{}, fmt.Errorf("%w: crew alias is required", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCrewContacts(ctx, tx); err != nil {
			return err
		}
		var input CrewContactInput
		var trades, aliases string
		err := tx.QueryRowContext(ctx, `SELECT name, trades, aliases, phone, line_id, note FROM crew_contacts WHERE id = ?`, id).
			Scan(&input.Name, &trades, &aliases, &input.Phone, &input.LineID, &input.Note)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		input.Trades = splitLines(trades)
		input.Aliases = append(splitLines(aliases), alias.Alias)
		if input, err = input.normalized(); err != nil {
			return err
		}
		return s.updateCrewContactTx(ctx, tx, id, input)
	})
	if err != nil {
		return CrewContact{}, err
	}
	return s.getCrewContact(ctx, id)
}

func (s *Store) DeleteCrewContact(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM crew_phone_agreements WHERE crew_contact_id = ? AND case_id IS NULL`, id); err != nil {
			return fmt.Errorf("delete phone agreements of a crew: %w", err)
		}
		result, err := tx.ExecContext(ctx, `DELETE FROM crew_contacts WHERE id = ?`, id)
		if err != nil {
			return fmt.Errorf("delete crew contact: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return nil
	})
}

func (s *Store) GetCrewContactDetail(ctx context.Context, id int64) (CrewContactDetail, error) {
	contact, err := s.getCrewContact(ctx, id)
	if err != nil {
		return CrewContactDetail{}, err
	}
	detail := CrewContactDetail{Contact: contact}
	err = s.Together(ctx,
		readOf(&detail.Claims, id, s.crewContactClaims),
		readOf(&detail.Assignments, id, s.crewContactAssignments),
		readOf(&detail.LastPays, id, s.crewContactLastPays),
		readOf(&detail.Payments, id, s.crewContactPayments),
		readOf(&detail.WorkPhotos, id, s.crewContactPhotos),
		readOf(&detail.Record, id, s.crewRecord),
		readOf(&detail.StatementOpens, id, s.crewStatementOpens),
		readOf(&detail.LatestStatementReply, id, s.LatestCrewStatementReply),
		func(ctx context.Context) error { return s.readCrewLinks(ctx, id, &detail) },
		readOf(&detail.BankAccount, id, s.crewBankAccount),
		readOf(&detail.PhoneAgreements, id, s.contactPhoneAgreements),
		func(ctx context.Context) (err error) {
			detail.RecentPaid, err = s.listRecentlyPaid(ctx, s.Now(), contact.payeeNames())
			return err
		},
		func(ctx context.Context) (err error) {
			detail.PayeeSuggestions, err = s.crewPayeeSuggestions(ctx, contact.payeeNames())
			return err
		},
	)
	if err != nil {
		return CrewContactDetail{}, err
	}
	for _, payment := range detail.Payments {
		detail.PaidTotal += payment.Paid
		detail.UnpaidTotal += payment.Unpaid
	}
	return detail, nil
}

func (s *Store) readCrewLinks(ctx context.Context, id int64, detail *CrewContactDetail) error {
	var statement, schedule, lastOpened sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT statement_token, schedule_token, schedule_last_opened_at FROM crew_contacts WHERE id = ?`, id).
		Scan(&statement, &schedule, &lastOpened)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	detail.StatementToken, detail.ScheduleToken, detail.ScheduleLastOpenedAt = statement.String, schedule.String, parseTime(lastOpened)
	return nil
}

func (s *Store) crewContactAssignments(ctx context.Context, id int64) ([]CrewContactAssignment, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT a.id, a.case_id, c.name, a.trade, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on, a.done_at, c.archived_at IS NOT NULL, a.confirmed_at IS NOT NULL
		 FROM crew_contacts k JOIN `+siteVisits+` a ON `+crewContactMatch+` JOIN `+realCases+` c ON c.id = a.case_id
		 WHERE k.id = ?
		 ORDER BY a.starts_on DESC, a.id DESC
		 LIMIT ?`, id, maxCrewContactHistory)
	if err != nil {
		return nil, fmt.Errorf("list crew contact assignments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	assignments := []CrewContactAssignment{}
	for rows.Next() {
		var assignment CrewContactAssignment
		var doneAt sql.NullString
		if err := rows.Scan(&assignment.ID, &assignment.CaseID, &assignment.CaseName, &assignment.Trade, scanEntryDay(&assignment.StartsOn), &assignment.EndsOn, &doneAt, &assignment.Archived, &assignment.Confirmed); err != nil {
			return nil, fmt.Errorf("scan crew contact assignment: %w", err)
		}
		assignment.DoneAt = parseTime(doneAt)
		assignments = append(assignments, assignment)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew contact assignments: %w", err)
	}
	return assignments, nil
}

func (s *Store) crewContactPayments(ctx context.Context, contactID int64) ([]CrewCasePayment, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.case_id, c.name,
		        COALESCE(SUM(e.amount) FILTER (WHERE e.paid = 1), 0),
		        COALESCE(SUM(e.amount) FILTER (WHERE e.paid = 0), 0)
		 FROM crew_contacts k JOIN case_expenses e ON `+crewPayeeMatch+` JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE k.id = ?
		 GROUP BY e.case_id, c.name
		 ORDER BY MAX(e.spent_on) DESC, e.case_id DESC`, contactID)
	if err != nil {
		return nil, fmt.Errorf("list crew contact payments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	payments := []CrewCasePayment{}
	for rows.Next() {
		var payment CrewCasePayment
		if err := rows.Scan(&payment.CaseID, &payment.CaseName, &payment.Paid, &payment.Unpaid); err != nil {
			return nil, fmt.Errorf("scan crew contact payment: %w", err)
		}
		payments = append(payments, payment)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew contact payments: %w", err)
	}
	return payments, nil
}

var unmatchedPayeeSelect = `SELECT e.payee, COUNT(*),
		        COALESCE(array_to_string(array_agg(DISTINCT e.trade) FILTER (WHERE e.trade <> ''), E'\n'), '')
		 FROM case_expenses e
		 WHERE ` + notOfSample("e.case_id") + ` AND NOT EXISTS (SELECT 1 FROM ` + crewNameKeys + ` n WHERE n.crew_name = e.payee)`

func (s *Store) crewPayeeSuggestions(ctx context.Context, names []string) ([]CrewPayeeSuggestion, error) {
	return queryPayeeSuggestions(ctx, s.db,
		unmatchedPayeeSelect+`
		   AND EXISTS (SELECT 1 FROM unnest(?::text[]) n(v) WHERE strpos(e.payee, n.v) > 0 OR strpos(n.v, e.payee) > 0)
		 GROUP BY e.payee
		 ORDER BY COUNT(*) DESC, e.payee
		 LIMIT ?`, names, maxCrewSuggestions)
}

func unmatchedPayees(ctx context.Context, tx *Tx) ([]CrewPayeeSuggestion, error) {
	return queryPayeeSuggestions(ctx, tx,
		unmatchedPayeeSelect+`
		 GROUP BY e.payee
		 ORDER BY MAX(e.spent_on) DESC, e.payee
		 LIMIT ?`, maxPayeeCandidates)
}

func queryPayeeSuggestions(ctx context.Context, q queryer, query string, args ...any) ([]CrewPayeeSuggestion, error) {
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list unmatched payees: %w", err)
	}
	defer func() { _ = rows.Close() }()
	suggestions := []CrewPayeeSuggestion{}
	for rows.Next() {
		var suggestion CrewPayeeSuggestion
		var trades string
		if err := rows.Scan(&suggestion.Payee, &suggestion.Count, &trades); err != nil {
			return nil, fmt.Errorf("scan unmatched payee: %w", err)
		}
		suggestion.Trades = normalizedTrades(splitLines(trades))
		if len(suggestion.Trades) > maxCrewContactTrades {
			suggestion.Trades = suggestion.Trades[:maxCrewContactTrades]
		}
		suggestions = append(suggestions, suggestion)
	}
	return suggestions, rows.Err()
}

type pastCrew struct {
	name   string
	trades []string
	phone  string
}

func (s *Store) ImportCrewContacts(ctx context.Context) (CrewImportResult, error) {
	var result CrewImportResult
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCrewContacts(ctx, tx); err != nil {
			return err
		}
		known, err := knownCrewPhones(ctx, tx)
		if err != nil {
			return err
		}
		crews, err := pastCrewsNotInDirectory(ctx, tx)
		if err != nil {
			return err
		}
		count, err := countCrewContacts(ctx, tx)
		if err != nil {
			return err
		}
		now := s.timestamp()
		for _, crew := range crews {
			if count >= maxCrewContacts {
				break
			}
			digits := phoneDigits(crew.phone)
			if digits != "" && known[digits] {
				continue
			}
			input, err := CrewContactInput{Name: crew.name, Trades: crew.trades, Phone: crew.phone}.normalized()
			if err != nil {
				continue
			}
			if _, err := insertCrewContact(ctx, tx, input, now); err != nil {
				return err
			}
			if digits != "" {
				known[digits] = true
			}
			count++
			result.Imported++
		}
		result.PayeeCandidates, err = unmatchedPayees(ctx, tx)
		return err
	})
	return result, err
}

func knownCrewPhones(ctx context.Context, tx *Tx) (map[string]bool, error) {
	rows, err := tx.QueryContext(ctx, `SELECT phone FROM crew_contacts WHERE phone <> ''`)
	if err != nil {
		return nil, fmt.Errorf("list crew contact phones: %w", err)
	}
	defer func() { _ = rows.Close() }()
	known := map[string]bool{}
	for rows.Next() {
		var phone string
		if err := rows.Scan(&phone); err != nil {
			return nil, fmt.Errorf("scan crew contact phone: %w", err)
		}
		if digits := phoneDigits(phone); digits != "" {
			known[digits] = true
		}
	}
	return known, rows.Err()
}

func pastCrewsNotInDirectory(ctx context.Context, tx *Tx) ([]*pastCrew, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT a.crew_name, a.trade, a.crew_phone FROM crew_assignments a
		 WHERE `+notOfSample("a.case_id")+` AND a.crew_name <> '' AND NOT EXISTS (SELECT 1 FROM crew_contacts k WHERE k.name = a.crew_name OR a.crew_name = ANY(`+crewAliasesOf+`))
		 ORDER BY a.starts_on DESC, a.id DESC`)
	if err != nil {
		return nil, fmt.Errorf("list past crews: %w", err)
	}
	defer func() { _ = rows.Close() }()
	crews := []*pastCrew{}
	byName := map[string]*pastCrew{}
	for rows.Next() {
		var name, trade, phone string
		if err := rows.Scan(&name, &trade, &phone); err != nil {
			return nil, fmt.Errorf("scan past crew: %w", err)
		}
		crew, seen := byName[name]
		if !seen {
			crew = &pastCrew{name: name}
			byName[name] = crew
			crews = append(crews, crew)
		}
		trade = strings.TrimSpace(trade)
		if trade != "" && utf8.RuneCountInString(trade) <= maxCrewTradeRunes && len(crew.trades) < maxCrewContactTrades && !slices.Contains(crew.trades, trade) {
			crew.trades = append(crew.trades, trade)
		}
		if crew.phone == "" {
			crew.phone = phone
		}
	}
	return crews, rows.Err()
}
