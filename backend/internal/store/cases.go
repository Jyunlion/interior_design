package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CaseInput struct {
	Name           string  `json:"name"`
	ClientName     string  `json:"clientName"`
	ClientPhone    string  `json:"clientPhone"`
	Address        string  `json:"address"`
	AreaPing       float64 `json:"areaPing"`
	NeedsPermit    bool    `json:"needsPermit"`
	Notes          string  `json:"notes"`
	WarrantyStart  string  `json:"warrantyStart"`
	WarrantyMonths int     `json:"warrantyMonths"`
}

type Case struct {
	ID int64 `json:"id"`
	CaseInput
	CreatedAt  time.Time        `json:"createdAt"`
	UpdatedAt  time.Time        `json:"updatedAt"`
	ArchivedAt *time.Time       `json:"archivedAt"`
	AcceptedAt *time.Time       `json:"acceptedAt"`
	AcceptedBy string           `json:"acceptedBy"`
	Warranty   *domain.Warranty `json:"warranty"`
}

type CaseSummary struct {
	ConfirmedQuoteTotal  int64   `json:"confirmedQuoteTotal"`
	ApprovedChangeTotal  int64   `json:"approvedChangeTotal"`
	PendingChangeTotal   int64   `json:"pendingChangeTotal"`
	ContractTotal        int64   `json:"contractTotal"`
	ChangeOrderPercent   float64 `json:"changeOrderPercent"`
	ChangeOrderWarning   bool    `json:"changeOrderWarning"`
	PaidTotal            int64   `json:"paidTotal"`
	OverduePaymentsCount int     `json:"overduePaymentsCount"`
	SignedDocumentsCount int     `json:"signedDocumentsCount"`
	OpenPunchItems       int     `json:"openPunchItems"`
}

type CaseWithSummary struct {
	Case
	Summary CaseSummary `json:"summary"`
}

func (input CaseInput) normalized() (CaseInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" {
		return input, fmt.Errorf("%w: case name is required", ErrInvalid)
	}
	if input.AreaPing < 0 {
		return input, fmt.Errorf("%w: area must not be negative", ErrInvalid)
	}
	input.WarrantyStart = strings.TrimSpace(input.WarrantyStart)
	if input.WarrantyStart != "" {
		if _, err := time.Parse(time.DateOnly, input.WarrantyStart); err != nil {
			return input, fmt.Errorf("%w: warranty start must be YYYY-MM-DD", ErrInvalid)
		}
	}
	if input.WarrantyMonths == 0 {
		input.WarrantyMonths = domain.DefaultWarrantyMonths
	}
	if input.WarrantyMonths < 0 || input.WarrantyMonths > domain.MaxWarrantyMonths {
		return input, fmt.Errorf("%w: warranty months must be between 1 and 120", ErrInvalid)
	}
	return input, nil
}

const caseColumns = `id, name, client_name, client_phone, address, area_ping, needs_permit, notes, created_at, updated_at, archived_at, accepted_at, accepted_by, warranty_start, warranty_months`

func scanCase(row interface{ Scan(...any) error }) (Case, error) {
	var c Case
	var needsPermit int
	var createdAt, updatedAt string
	var archivedAt, acceptedAt sql.NullString
	err := row.Scan(&c.ID, &c.Name, &c.ClientName, &c.ClientPhone, &c.Address, &c.AreaPing, &needsPermit, &c.Notes, &createdAt, &updatedAt, &archivedAt, &acceptedAt, &c.AcceptedBy, &c.WarrantyStart, &c.WarrantyMonths)
	if err != nil {
		return Case{}, err
	}
	c.NeedsPermit = needsPermit == 1
	c.CreatedAt = mustParseTime(createdAt)
	c.UpdatedAt = mustParseTime(updatedAt)
	c.ArchivedAt = parseTime(archivedAt)
	c.AcceptedAt = parseTime(acceptedAt)
	return c, nil
}

func (s *Store) CreateCase(ctx context.Context, input CaseInput) (Case, error) {
	input, err := input.normalized()
	if err != nil {
		return Case{}, err
	}
	now := s.timestamp()
	var id int64
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO cases (name, client_name, client_phone, address, area_ping, needs_permit, notes, warranty_start, warranty_months, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		input.Name, input.ClientName, input.ClientPhone, input.Address, input.AreaPing, boolToInt(input.NeedsPermit), input.Notes,
		input.WarrantyStart, input.WarrantyMonths, now, now).Scan(&id)
	if err != nil {
		return Case{}, fmt.Errorf("insert case: %w", err)
	}
	return s.GetCase(ctx, id)
}

func (s *Store) UpdateCase(ctx context.Context, id int64, input CaseInput) (Case, error) {
	input, err := input.normalized()
	if err != nil {
		return Case{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE cases SET name = ?, client_name = ?, client_phone = ?, address = ?, area_ping = ?, needs_permit = ?, notes = ?,
		 warranty_start = ?, warranty_months = ?, updated_at = ?
		 WHERE id = ?`,
		input.Name, input.ClientName, input.ClientPhone, input.Address, input.AreaPing, boolToInt(input.NeedsPermit), input.Notes,
		input.WarrantyStart, input.WarrantyMonths, s.timestamp(), id)
	if err != nil {
		return Case{}, fmt.Errorf("update case: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return Case{}, ErrNotFound
	}
	return s.GetCase(ctx, id)
}

func (s *Store) GetCase(ctx context.Context, id int64) (Case, error) {
	row := s.db.QueryRowContext(ctx, `SELECT `+caseColumns+` FROM cases WHERE id = ?`, id)
	c, err := scanCase(row)
	if err != nil {
		return Case{}, notFoundIfNoRows(err)
	}
	c.Warranty = warrantyOf(c, s.Now())
	return c, nil
}

func warrantyOf(c Case, now time.Time) *domain.Warranty {
	var start time.Time
	switch {
	case c.WarrantyStart != "":
		start, _ = time.Parse(time.DateOnly, c.WarrantyStart)
	case c.AcceptedAt != nil:
		start = c.AcceptedAt.In(domain.Taipei)
	default:
		return nil
	}
	warranty := domain.WarrantyFrom(start, c.WarrantyMonths, now)
	return &warranty
}

func (s *Store) ListCases(ctx context.Context, archived bool) ([]CaseWithSummary, error) {
	filter := `archived_at IS NULL`
	if archived {
		filter = `archived_at IS NOT NULL`
	}
	rows, err := s.db.QueryContext(ctx, `SELECT `+caseColumns+` FROM cases WHERE `+filter+` ORDER BY updated_at DESC, id DESC`)
	if err != nil {
		return nil, fmt.Errorf("list cases: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var cases []Case
	for rows.Next() {
		c, err := scanCase(rows)
		if err != nil {
			return nil, fmt.Errorf("scan case: %w", err)
		}
		c.Warranty = warrantyOf(c, s.Now())
		cases = append(cases, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate cases: %w", err)
	}
	result := make([]CaseWithSummary, 0, len(cases))
	for _, c := range cases {
		summary, err := s.CaseSummary(ctx, c.ID)
		if err != nil {
			return nil, err
		}
		result = append(result, CaseWithSummary{Case: c, Summary: summary})
	}
	return result, nil
}

func (s *Store) GetCaseWithSummary(ctx context.Context, id int64) (CaseWithSummary, error) {
	c, err := s.GetCase(ctx, id)
	if err != nil {
		return CaseWithSummary{}, err
	}
	summary, err := s.CaseSummary(ctx, id)
	if err != nil {
		return CaseWithSummary{}, err
	}
	return CaseWithSummary{Case: c, Summary: summary}, nil
}

func (s *Store) CaseSummary(ctx context.Context, caseID int64) (CaseSummary, error) {
	var summary CaseSummary
	err := s.db.QueryRowContext(ctx,
		`SELECT total FROM quotes WHERE case_id = ? AND status = ? ORDER BY version DESC LIMIT 1`,
		caseID, QuoteConfirmed).Scan(&summary.ConfirmedQuoteTotal)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return CaseSummary{}, fmt.Errorf("confirmed quote total: %w", err)
	}
	err = s.db.QueryRowContext(ctx,
		`SELECT
		   COALESCE(SUM(CASE WHEN status = ? THEN total END), 0),
		   COALESCE(SUM(CASE WHEN status = ? THEN total END), 0)
		 FROM change_orders WHERE case_id = ?`,
		ChangeOrderApproved, ChangeOrderSent, caseID).Scan(&summary.ApprovedChangeTotal, &summary.PendingChangeTotal)
	if err != nil {
		return CaseSummary{}, fmt.Errorf("change order totals: %w", err)
	}
	err = s.db.QueryRowContext(ctx,
		`SELECT
		   (SELECT COUNT(*) FROM quotes WHERE case_id = ? AND status = ?) +
		   (SELECT COUNT(*) FROM change_orders WHERE case_id = ? AND status IN (?, ?)) +
		   (SELECT COUNT(*) FROM cases WHERE id = ? AND accepted_at IS NOT NULL),
		   (SELECT COUNT(*) FROM punch_items WHERE case_id = ? AND status = ?)`,
		caseID, QuoteConfirmed, caseID, ChangeOrderApproved, ChangeOrderRejected, caseID, caseID, PunchOpen).
		Scan(&summary.SignedDocumentsCount, &summary.OpenPunchItems)
	if err != nil {
		return CaseSummary{}, fmt.Errorf("signed documents count: %w", err)
	}
	summary.ContractTotal = summary.ConfirmedQuoteTotal + summary.ApprovedChangeTotal
	changeNet := summary.ApprovedChangeTotal + summary.PendingChangeTotal
	summary.ChangeOrderPercent = domain.ChangeOrderPercent(changeNet, summary.ConfirmedQuoteTotal)
	summary.ChangeOrderWarning = domain.ExceedsChangeOrderWarning(changeNet, summary.ConfirmedQuoteTotal)

	milestones, err := s.ListPayments(ctx, caseID)
	if err != nil {
		return CaseSummary{}, err
	}
	for _, milestone := range milestones {
		summary.PaidTotal += milestone.PaidAmount
		if milestone.Status == domain.PaymentOverdue {
			summary.OverduePaymentsCount++
		}
	}
	return summary, nil
}

func touchCase(ctx context.Context, tx *Tx, caseID int64, now string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE cases SET updated_at = ? WHERE id = ?`, now, caseID); err != nil {
		return fmt.Errorf("touch case: %w", err)
	}
	return nil
}
