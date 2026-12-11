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
	crewTradeSeparator    = "\n"
)

const crewContactMatch = `(a.crew_name = k.name OR (regexp_replace(k.phone, '[^0-9]', '', 'g') <> '' AND regexp_replace(a.crew_phone, '[^0-9]', '', 'g') = regexp_replace(k.phone, '[^0-9]', '', 'g')))`

var nonDigits = regexp.MustCompile(`[^0-9]`)

type CrewContactInput struct {
	Name   string   `json:"name"`
	Trades []string `json:"trades"`
	Phone  string   `json:"phone"`
	LineID string   `json:"lineId"`
	Note   string   `json:"note"`
}

type CrewContact struct {
	ID           int64  `json:"id"`
	LastWorkedOn string `json:"lastWorkedOn"`
	CaseCount    int    `json:"caseCount"`
	CrewContactInput
}

type CrewContactAssignment struct {
	ID       int64      `json:"id"`
	CaseID   int64      `json:"caseId"`
	CaseName string     `json:"caseName"`
	Trade    string     `json:"trade"`
	StartsOn string     `json:"startsOn"`
	EndsOn   string     `json:"endsOn"`
	DoneAt   *time.Time `json:"doneAt"`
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

	StatementToken       string              `json:"statementToken"`
	StatementOpens       CrewStatementOpens  `json:"statementOpens"`
	LatestStatementReply *CrewStatementReply `json:"latestStatementReply"`
}

type CrewImportResult struct {
	Imported int `json:"imported"`
}

func phoneDigits(phone string) string {
	return nonDigits.ReplaceAllString(phone, "")
}

func normalizedTrades(trades []string) []string {
	result := []string{}
	for _, trade := range trades {
		trade = strings.TrimSpace(trade)
		if trade != "" && !slices.Contains(result, trade) {
			result = append(result, trade)
		}
	}
	return result
}

func (input CrewContactInput) normalized() (CrewContactInput, error) {
	input.Name = strings.Join(strings.Fields(input.Name), " ")
	input.Phone = strings.TrimSpace(input.Phone)
	input.LineID = strings.TrimSpace(input.LineID)
	input.Note = strings.TrimSpace(input.Note)
	input.Trades = normalizedTrades(input.Trades)
	if input.Name == "" {
		return input, fmt.Errorf("%w: crew name is required", ErrInvalid)
	}
	if len(input.Trades) > maxCrewContactTrades {
		return input, fmt.Errorf("%w: too many crew trades", ErrInvalid)
	}
	for _, trade := range input.Trades {
		if utf8.RuneCountInString(trade) > maxCrewTradeRunes {
			return input, fmt.Errorf("%w: too many crew trades", ErrInvalid)
		}
	}
	if utf8.RuneCountInString(input.Name) > maxCrewNameRunes || utf8.RuneCountInString(input.Phone) > maxCrewPhoneRunes ||
		utf8.RuneCountInString(input.LineID) > maxCrewLineIDRunes || utf8.RuneCountInString(input.Note) > maxCrewContactNote {
		return input, fmt.Errorf("%w: crew contact is too long", ErrInvalid)
	}
	return input, nil
}

func splitTrades(stored string) []string {
	if stored == "" {
		return []string{}
	}
	return strings.Split(stored, crewTradeSeparator)
}

func (s *Store) queryCrewContacts(ctx context.Context, where string, args ...any) ([]CrewContact, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT k.id, k.name, k.trades, k.phone, k.line_id, k.note, COALESCE(MAX(a.ends_on), ''), COUNT(DISTINCT a.case_id)
		 FROM crew_contacts k LEFT JOIN crew_assignments a ON `+crewContactMatch+`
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
		var trades string
		if err := rows.Scan(&contact.ID, &contact.Name, &trades, &contact.Phone, &contact.LineID, &contact.Note, &contact.LastWorkedOn, &contact.CaseCount); err != nil {
			return nil, fmt.Errorf("scan crew contact: %w", err)
		}
		contact.Trades = splitTrades(trades)
		contacts = append(contacts, contact)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew contacts: %w", err)
	}
	return contacts, nil
}

func (s *Store) ListCrewContacts(ctx context.Context) ([]CrewContact, error) {
	return s.queryCrewContacts(ctx, `TRUE`)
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

func ensureCrewNameFree(ctx context.Context, tx *Tx, name string, exceptID int64) error {
	var taken int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM crew_contacts WHERE name = ? AND id <> ?`, name, exceptID).Scan(&taken); err != nil {
		return fmt.Errorf("check crew contact name: %w", err)
	}
	if taken > 0 {
		return fmt.Errorf("%w: crew contact already exists", ErrInvalid)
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
		`INSERT INTO crew_contacts (name, trades, phone, line_id, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		input.Name, strings.Join(input.Trades, crewTradeSeparator), input.Phone, input.LineID, input.Note, now, now).Scan(&id)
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
		if err := ensureCrewNameFree(ctx, tx, input.Name, 0); err != nil {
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
		if err := ensureCrewNameFree(ctx, tx, input.Name, id); err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx,
			`UPDATE crew_contacts SET name = ?, trades = ?, phone = ?, line_id = ?, note = ?, updated_at = ? WHERE id = ?`,
			input.Name, strings.Join(input.Trades, crewTradeSeparator), input.Phone, input.LineID, input.Note, s.timestamp(), id)
		if err != nil {
			return fmt.Errorf("update crew contact: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return nil
	})
	if err != nil {
		return CrewContact{}, err
	}
	return s.getCrewContact(ctx, id)
}

func (s *Store) DeleteCrewContact(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM crew_contacts WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete crew contact: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) GetCrewContactDetail(ctx context.Context, id int64) (CrewContactDetail, error) {
	contact, err := s.getCrewContact(ctx, id)
	if err != nil {
		return CrewContactDetail{}, err
	}
	detail := CrewContactDetail{Contact: contact}
	if detail.Assignments, err = s.crewContactAssignments(ctx, id); err != nil {
		return CrewContactDetail{}, err
	}
	if detail.Payments, err = s.crewContactPayments(ctx, contact.Name); err != nil {
		return CrewContactDetail{}, err
	}
	for _, payment := range detail.Payments {
		detail.PaidTotal += payment.Paid
		detail.UnpaidTotal += payment.Unpaid
	}
	if detail.RecentPaid, err = s.listRecentlyPaid(ctx, s.Now(), contact.Name); err != nil {
		return CrewContactDetail{}, err
	}
	if detail.StatementToken, err = s.CrewStatementToken(ctx, id); err != nil {
		return CrewContactDetail{}, err
	}
	if detail.StatementOpens, err = s.crewStatementOpens(ctx, id); err != nil {
		return CrewContactDetail{}, err
	}
	if detail.LatestStatementReply, err = s.LatestCrewStatementReply(ctx, id); err != nil {
		return CrewContactDetail{}, err
	}
	return detail, nil
}

func (s *Store) crewContactAssignments(ctx context.Context, id int64) ([]CrewContactAssignment, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT a.id, a.case_id, c.name, a.trade, a.starts_on, a.ends_on, a.done_at
		 FROM crew_contacts k JOIN crew_assignments a ON `+crewContactMatch+` JOIN cases c ON c.id = a.case_id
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
		if err := rows.Scan(&assignment.ID, &assignment.CaseID, &assignment.CaseName, &assignment.Trade, &assignment.StartsOn, &assignment.EndsOn, &doneAt); err != nil {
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

func (s *Store) crewContactPayments(ctx context.Context, name string) ([]CrewCasePayment, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.case_id, c.name,
		        COALESCE(SUM(e.amount) FILTER (WHERE e.paid = 1), 0),
		        COALESCE(SUM(e.amount) FILTER (WHERE e.paid = 0), 0)
		 FROM case_expenses e JOIN cases c ON c.id = e.case_id
		 WHERE e.payee = ?
		 GROUP BY e.case_id, c.name
		 ORDER BY MAX(e.spent_on) DESC, e.case_id DESC`, name)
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
		return nil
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
		 WHERE a.crew_name <> '' AND NOT EXISTS (SELECT 1 FROM crew_contacts k WHERE k.name = a.crew_name)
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
