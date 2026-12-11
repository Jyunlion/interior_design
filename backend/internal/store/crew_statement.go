package store

import (
	"context"
	"database/sql"
	"fmt"
)

type CrewStatementEntry struct {
	SpentOn string `json:"spentOn"`
	Trade   string `json:"trade"`
	Note    string `json:"note"`
	Amount  int64  `json:"amount"`
	Paid    bool   `json:"paid"`
	PaidOn  string `json:"paidOn"`
}

type CrewStatementCase struct {
	CaseName string               `json:"caseName"`
	Entries  []CrewStatementEntry `json:"entries"`
	Paid     int64                `json:"paid"`
	Unpaid   int64                `json:"unpaid"`
}

type CrewStatement struct {
	CrewName    string              `json:"crewName"`
	Cases       []CrewStatementCase `json:"cases"`
	PaidTotal   int64               `json:"paidTotal"`
	UnpaidTotal int64               `json:"unpaidTotal"`
}

func (s *Store) CrewStatementToken(ctx context.Context, contactID int64) (string, error) {
	var token sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT statement_token FROM crew_contacts WHERE id = ?`, contactID).Scan(&token)
	if err != nil {
		return "", notFoundIfNoRows(err)
	}
	return token.String, nil
}

func (s *Store) RotateCrewStatementLink(ctx context.Context, contactID int64) (string, error) {
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	if err := s.setCrewStatementToken(ctx, contactID, token); err != nil {
		return "", err
	}
	return token, nil
}

func (s *Store) RevokeCrewStatementLink(ctx context.Context, contactID int64) error {
	return s.setCrewStatementToken(ctx, contactID, nil)
}

func (s *Store) setCrewStatementToken(ctx context.Context, contactID int64, token any) error {
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_contacts SET statement_token = ?, statement_first_opened_at = NULL, statement_last_opened_at = NULL,
		   statement_open_count = 0, updated_at = ? WHERE id = ?`, token, s.timestamp(), contactID)
	if err != nil {
		return fmt.Errorf("set crew statement link: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CrewStatementByToken(ctx context.Context, token string) (CrewStatement, error) {
	var statement CrewStatement
	if token == "" {
		return statement, ErrNotFound
	}
	var contactID int64
	err := s.db.QueryRowContext(ctx, `SELECT id, name FROM crew_contacts WHERE statement_token = ?`, token).Scan(&contactID, &statement.CrewName)
	if err != nil {
		return CrewStatement{}, notFoundIfNoRows(err)
	}
	statement.Cases, err = s.crewStatementCases(ctx, contactID)
	if err != nil {
		return CrewStatement{}, err
	}
	for _, c := range statement.Cases {
		statement.PaidTotal += c.Paid
		statement.UnpaidTotal += c.Unpaid
	}
	return statement, nil
}

func (s *Store) crewStatementCases(ctx context.Context, contactID int64) ([]CrewStatementCase, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.case_id, c.name, e.spent_on, e.trade, e.note, e.amount, e.paid, COALESCE(e.paid_on, '')
		 FROM crew_contacts k JOIN case_expenses e ON `+crewPayeeMatch+` JOIN cases c ON c.id = e.case_id
		 WHERE k.id = ?
		 ORDER BY MAX(e.spent_on) OVER (PARTITION BY e.case_id) DESC, e.case_id DESC, e.spent_on DESC, e.id DESC`, contactID)
	if err != nil {
		return nil, fmt.Errorf("list crew statement: %w", err)
	}
	defer func() { _ = rows.Close() }()
	cases := []CrewStatementCase{}
	lastCaseID := int64(0)
	for rows.Next() {
		var caseID int64
		var caseName string
		var entry CrewStatementEntry
		var paid int
		if err := rows.Scan(&caseID, &caseName, &entry.SpentOn, &entry.Trade, &entry.Note, &entry.Amount, &paid, &entry.PaidOn); err != nil {
			return nil, fmt.Errorf("scan crew statement: %w", err)
		}
		entry.Paid = paid == 1
		if !entry.Paid {
			entry.PaidOn = ""
		}
		if caseID != lastCaseID {
			cases = append(cases, CrewStatementCase{CaseName: caseName, Entries: []CrewStatementEntry{}})
			lastCaseID = caseID
		}
		current := &cases[len(cases)-1]
		current.Entries = append(current.Entries, entry)
		if entry.Paid {
			current.Paid += entry.Amount
		} else {
			current.Unpaid += entry.Amount
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew statement: %w", err)
	}
	return cases, nil
}
