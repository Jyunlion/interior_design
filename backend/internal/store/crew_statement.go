package store

import (
	"context"
	"database/sql"
	"fmt"
)

const crewStatementReturnedDays = 60

type CrewStatementEntry struct {
	SpentOn string `json:"spentOn"`
	Trade   string `json:"trade"`
	Note    string `json:"note"`
	Amount  int64  `json:"amount"`
	Paid    bool   `json:"paid"`
	PaidOn  string `json:"paidOn"`

	ClaimedOn     string `json:"claimedOn"`
	ExpectedPayOn string `json:"expectedPayOn"`
	DueOn         string `json:"dueOn,omitempty"`
}

type CrewStatementCase struct {
	CaseName string               `json:"caseName"`
	Entries  []CrewStatementEntry `json:"entries"`
	Paid     int64                `json:"paid"`
	Unpaid   int64                `json:"unpaid"`
}

type CrewStatement struct {
	CrewName    string               `json:"crewName"`
	Cases       []CrewStatementCase  `json:"cases"`
	PaidTotal   int64                `json:"paidTotal"`
	UnpaidTotal int64                `json:"unpaidTotal"`
	Claims      []CrewStatementClaim `json:"claims"`
	Fingerprint string               `json:"fingerprint"`

	baseline  string
	contactID int64
}

type CrewStatementClaim struct {
	CaseName     string          `json:"caseName"`
	ClaimedOn    string          `json:"claimedOn"`
	Amount       int64           `json:"amount"`
	Description  string          `json:"description"`
	Status       CrewClaimStatus `json:"status"`
	ReturnReason string          `json:"returnReason"`
	Resubmitted  bool            `json:"resubmitted"`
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
		`UPDATE crew_contacts k SET statement_token = ?, statement_baseline = `+statementFingerprint+`, statement_first_opened_at = NULL, statement_last_opened_at = NULL,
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
	err := s.db.QueryRowContext(ctx, `SELECT k.id, k.name, k.statement_baseline, `+statementFingerprint+` FROM crew_contacts k WHERE k.statement_token = ?`, token).
		Scan(&statement.contactID, &statement.CrewName, &statement.baseline, &statement.Fingerprint)
	if err != nil {
		return CrewStatement{}, notFoundIfNoRows(err)
	}
	err = s.Together(ctx,
		readOf(&statement.Cases, statement.contactID, s.crewStatementCases),
		readOf(&statement.Claims, statement.contactID, s.crewStatementClaims))
	if err != nil {
		return CrewStatement{}, err
	}
	for _, c := range statement.Cases {
		statement.PaidTotal += c.Paid
		statement.UnpaidTotal += c.Unpaid
	}
	return statement, nil
}

func (statement CrewStatement) ContactID() int64 {
	return statement.contactID
}

func (s *Store) crewStatementCases(ctx context.Context, contactID int64) ([]CrewStatementCase, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.case_id, c.name, e.spent_on, e.trade, e.note, e.amount, e.paid, COALESCE(e.paid_on, ''), COALESCE(cl.created_at, ''), COALESCE(e.expected_pay_on, ''), COALESCE(cl.resolved_at, '')
		 FROM crew_contacts k JOIN case_expenses e ON `+crewPayeeMatch+` JOIN `+realCases+` c ON c.id = e.case_id
		 LEFT JOIN crew_claims cl ON cl.expense_id = e.id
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
		var claimedAt, claimRecordedAt string
		if err := rows.Scan(&caseID, &caseName, &entry.SpentOn, &entry.Trade, &entry.Note, &entry.Amount, &paid, &entry.PaidOn, &claimedAt, &entry.ExpectedPayOn, &claimRecordedAt); err != nil {
			return nil, fmt.Errorf("scan crew statement: %w", err)
		}
		entry.Paid = paid == 1
		entry.ClaimedOn = claimDate(claimedAt)
		if entry.Paid {
			entry.ExpectedPayOn = ""
		} else {
			entry.PaidOn = ""
			_, entry.DueOn = unpaidDueOn(entry.ExpectedPayOn, claimRecordedAt)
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

func claimDate(createdAt string) string {
	if createdAt == "" {
		return ""
	}
	created := mustParseTime(createdAt)
	return taipeiDate(&created)
}

func (s *Store) crewStatementClaims(ctx context.Context, contactID int64) ([]CrewStatementClaim, error) {
	since := formatTime(s.Now().AddDate(0, 0, -crewStatementReturnedDays))
	rows, err := s.db.QueryContext(ctx,
		`SELECT c.name, cl.created_at, cl.amount, cl.description, cl.status, cl.return_reason,
		 EXISTS (SELECT 1 FROM crew_claims r WHERE r.resubmitted_from = cl.id)
		 FROM crew_claims cl JOIN crew_assignments a ON a.id = cl.crew_assignment_id JOIN `+realCases+` c ON c.id = cl.case_id
		 JOIN crew_contacts k ON `+crewClaimMatch+`
		 WHERE k.id = ? AND (cl.status = ? OR (cl.status = ? AND cl.resolved_at > ?))
		 ORDER BY CASE WHEN cl.status = ? THEN 0 ELSE 1 END, cl.created_at DESC, cl.id DESC
		 LIMIT ?`, contactID, CrewClaimPending, CrewClaimReturned, since, CrewClaimPending, maxCrewContactHistory)
	if err != nil {
		return nil, fmt.Errorf("list crew statement claims: %w", err)
	}
	defer func() { _ = rows.Close() }()
	claims := []CrewStatementClaim{}
	for rows.Next() {
		var claim CrewStatementClaim
		var createdAt string
		if err := rows.Scan(&claim.CaseName, &createdAt, &claim.Amount, &claim.Description, &claim.Status, &claim.ReturnReason, &claim.Resubmitted); err != nil {
			return nil, fmt.Errorf("scan crew statement claim: %w", err)
		}
		claim.ClaimedOn = claimDate(createdAt)
		claims = append(claims, claim)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew statement claims: %w", err)
	}
	return claims, nil
}

func (s *Store) CrewStatementTokenForAssignment(ctx context.Context, assignmentID int64) (string, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT k.statement_token FROM crew_assignments a JOIN crew_contacts k ON `+crewContactMatch+`
		 WHERE a.id = ? LIMIT 2`, assignmentID)
	if err != nil {
		return "", fmt.Errorf("find crew statement token: %w", err)
	}
	defer func() { _ = rows.Close() }()
	tokens := []sql.NullString{}
	for rows.Next() {
		var token sql.NullString
		if err := rows.Scan(&token); err != nil {
			return "", fmt.Errorf("scan crew statement token: %w", err)
		}
		tokens = append(tokens, token)
	}
	if err := rows.Err(); err != nil {
		return "", fmt.Errorf("iterate crew statement tokens: %w", err)
	}
	if len(tokens) != 1 {
		return "", nil
	}
	return tokens[0].String, nil
}
