package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf8"
)

type CrewClaimStatus string

const (
	CrewClaimPending   CrewClaimStatus = "pending"
	CrewClaimRecorded  CrewClaimStatus = "recorded"
	CrewClaimReturned  CrewClaimStatus = "returned"
	CrewClaimWithdrawn CrewClaimStatus = "withdrawn"
	CrewClaimPaid      CrewClaimStatus = "paid"
)

const (
	MaxCrewClaimPhotos           = 3
	MaxCrewClaimAmount           = 99_999_999
	maxCrewClaimUploads          = maxCrewRequestUploads
	maxPendingCrewClaimUploads   = maxPendingCrewRequestUploads
	maxPendingCrewClaims         = 20
	maxCrewClaimDescriptionRunes = 200
	maxCrewClaimReasonRunes      = 200
)

type CrewClaimInput struct {
	Name            string  `json:"name"`
	Amount          int64   `json:"amount"`
	Description     string  `json:"description"`
	PhotoIDs        []int64 `json:"photoIds"`
	ResubmittedFrom *int64  `json:"resubmittedFrom"`
}

type CrewClaimRecordInput struct {
	Amount  int64  `json:"amount"`
	SpentOn string `json:"spentOn"`
	Payee   string `json:"payee"`
	Note    string `json:"note"`
	Paid    bool   `json:"paid"`
	PaidOn  string `json:"paidOn"`

	ExpectedPayOn string `json:"expectedPayOn"`
	AdjustReason  string `json:"adjustReason"`
}

type CrewClaimReturnInput struct {
	Reason string `json:"reason"`
}

type CrewClaim struct {
	ID               int64           `json:"id"`
	CaseID           int64           `json:"caseId"`
	CrewAssignmentID int64           `json:"crewAssignmentId"`
	Trade            string          `json:"trade"`
	CrewName         string          `json:"crewName"`
	Amount           int64           `json:"amount"`
	Description      string          `json:"description"`
	Claimant         string          `json:"claimant"`
	Status           CrewClaimStatus `json:"status"`
	ReturnReason     string          `json:"returnReason"`
	AdjustReason     string          `json:"adjustReason"`
	ExpenseID        *int64          `json:"expenseId"`
	ExpensePaid      bool            `json:"expensePaid"`
	ExpenseAmount    *int64          `json:"expenseAmount"`
	CreatedAt        time.Time       `json:"createdAt"`
	ResolvedAt       *time.Time      `json:"resolvedAt"`
	PhotoIDs         []int64         `json:"photoIds"`
	ResubmittedFrom  *int64          `json:"resubmittedFrom"`
	Resubmitted      bool            `json:"resubmitted"`
	Pay              CrewClaimPay    `json:"pay"`
}

func (claim CrewClaim) CrewStatus() CrewClaimStatus {
	if claim.Status == CrewClaimRecorded && claim.ExpensePaid {
		return CrewClaimPaid
	}
	return claim.Status
}

func (claim CrewClaim) AdjustedAmount() *int64 {
	if claim.ExpenseAmount == nil || *claim.ExpenseAmount == claim.Amount {
		return nil
	}
	return claim.ExpenseAmount
}

func (claim CrewClaim) ShortfallReason() string {
	if claim.ExpenseAmount == nil || *claim.ExpenseAmount >= claim.Amount {
		return ""
	}
	return claim.AdjustReason
}

func (claim CrewClaim) Payee() string {
	if name := strings.TrimSpace(claim.CrewName); name != "" {
		return name
	}
	return claim.Claimant
}

var crewClaimColumns = `k.id, k.case_id, k.crew_assignment_id, a.trade, a.crew_name, k.amount, k.description, k.claimant, k.status, k.return_reason, k.adjust_reason,
	k.expense_id, COALESCE(e.paid, 0) = 1, e.amount, k.created_at, k.resolved_at, k.resubmitted_from,
	EXISTS (SELECT 1 FROM crew_claims r WHERE r.resubmitted_from = k.id), ` + crewClaimPayColumns("k.id")

const crewClaimFrom = ` FROM crew_claims k JOIN crew_assignments a ON a.id = k.crew_assignment_id LEFT JOIN case_expenses e ON e.id = k.expense_id`

func normalizedCrewClaim(input CrewClaimInput) (CrewClaimInput, error) {
	input.Description = strings.TrimSpace(input.Description)
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	if input.Amount <= 0 || input.Amount > MaxCrewClaimAmount {
		return input, fmt.Errorf("%w: claim amount must be between 1 and %d", ErrInvalid, MaxCrewClaimAmount)
	}
	if input.Description == "" {
		return input, fmt.Errorf("%w: claim description is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Description) > maxCrewClaimDescriptionRunes {
		return input, fmt.Errorf("%w: claim description is too long", ErrInvalid)
	}
	if len(input.PhotoIDs) > MaxCrewClaimPhotos {
		return input, fmt.Errorf("%w: at most %d photos", ErrInvalid, MaxCrewClaimPhotos)
	}
	return input, nil
}

func scanCrewClaim(row interface{ Scan(...any) error }) (CrewClaim, error) {
	var claim CrewClaim
	var createdAt string
	var resolvedAt sql.NullString
	var expenseID, expenseAmount, resubmittedFrom sql.NullInt64
	var pay crewClaimPayScan
	if err := row.Scan(append([]any{&claim.ID, &claim.CaseID, &claim.CrewAssignmentID, &claim.Trade, &claim.CrewName, &claim.Amount, &claim.Description,
		&claim.Claimant, &claim.Status, &claim.ReturnReason, &claim.AdjustReason, &expenseID, &claim.ExpensePaid, &expenseAmount, &createdAt, &resolvedAt,
		&resubmittedFrom, &claim.Resubmitted}, pay.targets()...)...); err != nil {
		return CrewClaim{}, err
	}
	var err error
	if claim.Pay, err = pay.of(tradedVisit{ID: claim.CrewAssignmentID, Trade: claim.Trade}); err != nil {
		return CrewClaim{}, err
	}
	claim.ExpenseAmount = nullableID(expenseAmount)
	claim.ExpenseID = nullableID(expenseID)
	claim.ResubmittedFrom = nullableID(resubmittedFrom)
	claim.CreatedAt = mustParseTime(createdAt)
	claim.ResolvedAt = parseTime(resolvedAt)
	return claim, nil
}

func (s *Store) ListCrewClaims(ctx context.Context, caseID int64) ([]CrewClaim, error) {
	return listOfCase(ctx, s, caseID, s.listCrewClaims)
}

func (s *Store) ListAssignmentCrewClaims(ctx context.Context, assignment CrewAssignment) ([]CrewClaim, error) {
	claims, err := s.ListCrewClaims(ctx, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	own := []CrewClaim{}
	for _, claim := range claims {
		if claim.CrewAssignmentID == assignment.ID {
			own = append(own, claim)
		}
	}
	return own, nil
}

func (s *Store) listCrewClaims(ctx context.Context, scope caseScope) (byCase[CrewClaim], error) {
	where, args := scope.filter("k.case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerCrewClaim, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+crewClaimColumns+crewClaimFrom+` WHERE `+where+` ORDER BY CASE WHEN k.status = ? THEN 0 ELSE 1 END, k.id DESC`,
		append(args, CrewClaimPending)...)
	if err != nil {
		return nil, fmt.Errorf("list crew claims: %w", err)
	}
	defer func() { _ = rows.Close() }()
	claims := byCase[CrewClaim]{}
	for rows.Next() {
		claim, err := scanCrewClaim(rows)
		if err != nil {
			return nil, fmt.Errorf("scan crew claim: %w", err)
		}
		claim.PhotoIDs = nonNilIDs(photos[claim.ID])
		claims.add(claim.CaseID, claim)
	}
	return claims, rows.Err()
}

func (s *Store) GetCrewClaim(ctx context.Context, id int64) (CrewClaim, error) {
	claim, err := scanCrewClaim(s.db.QueryRowContext(ctx, `SELECT `+crewClaimColumns+crewClaimFrom+` WHERE k.id = ?`, id))
	if err != nil {
		return CrewClaim{}, notFoundIfNoRows(err)
	}
	claim.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerCrewClaim, id)
	if err != nil {
		return CrewClaim{}, err
	}
	return claim, nil
}

func (s *Store) SaveCrewClaimPhoto(ctx context.Context, assignment CrewAssignment, contentType string, data io.Reader) (Photo, error) {
	since := formatTime(s.Now().Add(-pendingClientWindow))
	var total, pending int
	err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*), COUNT(*) FILTER (WHERE crew_claim_id IS NULL AND created_at > ?) FROM photos WHERE crew_claim_assignment_id = ?`,
		since, assignment.ID).Scan(&total, &pending)
	if err != nil {
		return Photo{}, fmt.Errorf("count crew claim photos: %w", err)
	}
	if total >= maxCrewClaimUploads || pending >= maxPendingCrewClaimUploads {
		return Photo{}, fmt.Errorf("%w: too many crew claim photos", ErrWrongState)
	}
	photo, err := s.savePhoto(ctx, assignment.CaseID, contentType, data, photoOrigin{link: true})
	if err != nil {
		return Photo{}, err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE photos SET crew_claim_assignment_id = ? WHERE id = ?`, assignment.ID, photo.ID); err != nil {
		return Photo{}, fmt.Errorf("tag crew claim photo: %w", err)
	}
	photo.CrewClaimAssignmentID = &assignment.ID
	return photo, nil
}

func (s *Store) CreateCrewClaim(ctx context.Context, assignment CrewAssignment, input CrewClaimInput, key string) (CrewClaim, error) {
	form := sentForm{kind: formCrewClaim, caseID: assignment.CaseID, targetID: assignment.ID, key: key, content: input}
	input, err := normalizedCrewClaim(input)
	if err != nil {
		return CrewClaim{}, err
	}
	id, err := s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		var id int64
		now := s.timestamp()
		var resubmittedFrom int64
		if input.ResubmittedFrom != nil {
			resubmittedFrom = *input.ResubmittedFrom
			if err := replaceCrewClaim(ctx, tx, assignment.ID, resubmittedFrom, now); err != nil {
				return 0, err
			}
		}
		var pending int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM crew_claims WHERE crew_assignment_id = ? AND status = ?`, assignment.ID, CrewClaimPending).Scan(&pending); err != nil {
			return 0, fmt.Errorf("count pending crew claims: %w", err)
		}
		if pending >= maxPendingCrewClaims {
			return 0, fmt.Errorf("%w: too many pending crew claims", ErrWrongState)
		}
		err := tx.QueryRowContext(ctx,
			`INSERT INTO crew_claims (case_id, crew_assignment_id, amount, description, claimant, status, created_at, resubmitted_from)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			assignment.CaseID, assignment.ID, input.Amount, input.Description, input.Name, CrewClaimPending, now, input.ResubmittedFrom).Scan(&id)
		if err != nil {
			return 0, fmt.Errorf("insert crew claim: %w", err)
		}
		if err := claimCrewClaimPhotos(ctx, tx, assignment.ID, input.PhotoIDs, id, resubmittedFrom); err != nil {
			return 0, err
		}
		return id, touchCase(ctx, tx, assignment.CaseID, now)
	})
	if err != nil {
		return CrewClaim{}, err
	}
	return s.GetCrewClaim(ctx, id)
}

func replaceCrewClaim(ctx context.Context, tx *Tx, assignmentID, id int64, now string) error {
	status, err := lockOwnCrewClaim(ctx, tx, assignmentID, id)
	if errors.Is(err, ErrNotFound) {
		return fmt.Errorf("%w: claim %d does not belong to this link", ErrInvalid, id)
	}
	if err != nil {
		return err
	}
	var resubmitted bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM crew_claims WHERE resubmitted_from = ?)`, id).Scan(&resubmitted); err != nil {
		return fmt.Errorf("find resubmitted crew claim: %w", err)
	}
	switch {
	case resubmitted:
		return fmt.Errorf("%w: crew claim was already resubmitted", ErrWrongState)
	case status == CrewClaimPending:
		return withdrawCrewClaim(ctx, tx, id, now)
	case status == CrewClaimRecorded:
		return fmt.Errorf("%w: the designer already handled this claim", ErrContentChanged)
	default:
		return nil
	}
}

func lockOwnCrewClaim(ctx context.Context, tx *Tx, assignmentID, id int64) (CrewClaimStatus, error) {
	var status CrewClaimStatus
	err := tx.QueryRowContext(ctx, `SELECT status FROM crew_claims WHERE id = ? AND crew_assignment_id = ? FOR UPDATE`, id, assignmentID).Scan(&status)
	return status, notFoundIfNoRows(err)
}

func withdrawCrewClaim(ctx context.Context, tx *Tx, id int64, now string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE crew_claims SET status = ?, resolved_at = ? WHERE id = ?`, CrewClaimWithdrawn, now, id); err != nil {
		return fmt.Errorf("withdraw crew claim: %w", err)
	}
	return nil
}

func (s *Store) WithdrawCrewClaim(ctx context.Context, assignment CrewAssignment, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		status, err := lockOwnCrewClaim(ctx, tx, assignment.ID, id)
		if err != nil || status == CrewClaimWithdrawn {
			return err
		}
		if status != CrewClaimPending {
			return fmt.Errorf("%w: the designer already handled this claim", ErrContentChanged)
		}
		now := s.timestamp()
		if err := withdrawCrewClaim(ctx, tx, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, assignment.CaseID, now)
	})
}

func claimCrewClaimPhotos(ctx context.Context, tx *Tx, assignmentID int64, photoIDs []int64, claimID, resubmittedFrom int64) error {
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx,
			`UPDATE photos SET crew_claim_id = ? WHERE id = ? AND crew_claim_assignment_id = ? AND (crew_claim_id IS NULL OR crew_claim_id = ?)`,
			claimID, photoID, assignmentID, resubmittedFrom)
		if err != nil {
			return fmt.Errorf("attach crew claim photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: photo %d does not belong to this link", ErrInvalid, photoID)
		}
	}
	return nil
}

func (s *Store) RecordCrewClaim(ctx context.Context, id int64, input CrewClaimRecordInput) (CrewClaim, Expense, error) {
	claim, err := s.GetCrewClaim(ctx, id)
	if err != nil {
		return CrewClaim{}, Expense{}, err
	}
	reason := strings.TrimSpace(input.AdjustReason)
	if utf8.RuneCountInString(reason) > maxCrewClaimReasonRunes {
		return CrewClaim{}, Expense{}, fmt.Errorf("%w: adjust reason is too long", ErrInvalid)
	}
	if input.Amount >= claim.Amount {
		reason = ""
	}
	note := strings.TrimSpace(input.Note)
	if note == "" {
		note = claim.Description
	}
	payee := strings.TrimSpace(input.Payee)
	if payee == "" {
		payee = claim.Payee()
	}
	expenseInput, err := s.newExpenseInput(ExpenseInput{SpentOn: input.SpentOn, Payee: payee, Trade: strings.TrimSpace(claim.Trade), Amount: input.Amount, Note: note,
		Paid: input.Paid, PaidOn: input.PaidOn, ExpectedPayOn: input.ExpectedPayOn})
	if err != nil {
		return CrewClaim{}, Expense{}, err
	}
	var expenseID int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockPendingCrewClaim(ctx, tx, id); err != nil {
			return err
		}
		expenseID, err = recordCrewClaimExpense(ctx, tx, claim, expenseInput, reason, s.timestamp())
		return err
	})
	if err != nil {
		return CrewClaim{}, Expense{}, err
	}
	expense, err := s.getExpense(ctx, expenseID)
	if err != nil {
		return CrewClaim{}, Expense{}, err
	}
	claim, err = s.GetCrewClaim(ctx, id)
	return claim, expense, err
}

func recordCrewClaimExpense(ctx context.Context, tx *Tx, claim CrewClaim, expenseInput ExpenseInput, adjustReason, now string) (int64, error) {
	photoIDs, err := photoIDsFor(ctx, tx, photoOwnerCrewClaim, claim.ID)
	if err != nil {
		return 0, err
	}
	expenseInput.PhotoIDs = photoIDs
	expenseID, err := insertExpense(ctx, tx, claim.CaseID, expenseInput, now)
	if err != nil {
		return 0, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE crew_claims SET status = ?, expense_id = ?, adjust_reason = ?, resolved_at = ? WHERE id = ?`,
		CrewClaimRecorded, expenseID, adjustReason, now, claim.ID); err != nil {
		return 0, fmt.Errorf("record crew claim: %w", err)
	}
	return expenseID, touchCase(ctx, tx, claim.CaseID, now)
}

func (s *Store) ReturnCrewClaim(ctx context.Context, id int64, input CrewClaimReturnInput) (CrewClaim, error) {
	reason := strings.TrimSpace(input.Reason)
	if reason == "" {
		return CrewClaim{}, fmt.Errorf("%w: return reason is required", ErrInvalid)
	}
	if utf8.RuneCountInString(reason) > maxCrewClaimReasonRunes {
		return CrewClaim{}, fmt.Errorf("%w: return reason is too long", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockPendingCrewClaim(ctx, tx, id); err != nil {
			return err
		}
		var caseID int64
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx, `UPDATE crew_claims SET status = ?, return_reason = ?, resolved_at = ? WHERE id = ? RETURNING case_id`,
			CrewClaimReturned, reason, now, id).Scan(&caseID); err != nil {
			return fmt.Errorf("return crew claim: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return CrewClaim{}, err
	}
	return s.GetCrewClaim(ctx, id)
}

func lockPendingCrewClaim(ctx context.Context, tx *Tx, id int64) error {
	var status CrewClaimStatus
	if err := tx.QueryRowContext(ctx, `SELECT status FROM crew_claims WHERE id = ? FOR UPDATE`, id).Scan(&status); err != nil {
		return notFoundIfNoRows(err)
	}
	if status == CrewClaimWithdrawn {
		return fmt.Errorf("%w: the crew withdrew this claim", ErrWrongState)
	}
	if status != CrewClaimPending {
		return fmt.Errorf("%w: this claim is already handled", ErrWrongState)
	}
	return nil
}

func reopenExpenseCrewClaims(ctx context.Context, tx *Tx, expenseID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE crew_claims SET status = ?, expense_id = NULL, adjust_reason = '', resolved_at = NULL WHERE expense_id = ?`,
		CrewClaimPending, expenseID); err != nil {
		return fmt.Errorf("reopen expense crew claims: %w", err)
	}
	return nil
}

const crewClaimPayee = `COALESCE(NULLIF(btrim(a.crew_name), ''), cl.claimant)`

const crewClaimMatch = `(` + crewClaimPayee + ` = k.name OR ` + crewClaimPayee + ` = ANY(` + crewAliasesOf + `))`

type CrewContactClaim struct {
	ID               int64           `json:"id"`
	CaseID           int64           `json:"caseId"`
	CaseName         string          `json:"caseName"`
	CrewAssignmentID int64           `json:"crewAssignmentId"`
	CrewName         string          `json:"crewName"`
	Claimant         string          `json:"claimant"`
	Resubmitted      bool            `json:"resubmitted"`
	Trade            string          `json:"trade"`
	Amount           int64           `json:"amount"`
	Description      string          `json:"description"`
	Status           CrewClaimStatus `json:"status"`
	ReturnReason     string          `json:"returnReason"`
	CreatedAt        time.Time       `json:"createdAt"`
	Pay              CrewClaimPay    `json:"pay"`
}

func (s *Store) crewContactClaims(ctx context.Context, contactID int64) ([]CrewContactClaim, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT cl.id, cl.case_id, c.name, cl.crew_assignment_id, a.crew_name, cl.claimant,
		 EXISTS (SELECT 1 FROM crew_claims r WHERE r.resubmitted_from = cl.id), a.trade, cl.amount, cl.description, cl.status, cl.return_reason, COALESCE(e.paid, 0) = 1, cl.created_at, `+crewClaimPayColumns("cl.id")+`
		 FROM crew_claims cl JOIN crew_assignments a ON a.id = cl.crew_assignment_id JOIN `+realCases+` c ON c.id = cl.case_id
		 JOIN crew_contacts k ON `+crewClaimMatch+`
		 LEFT JOIN case_expenses e ON e.id = cl.expense_id
		 WHERE k.id = ?
		 ORDER BY CASE WHEN cl.status = ? THEN 0 ELSE 1 END, cl.created_at DESC, cl.id DESC
		 LIMIT ?`, contactID, CrewClaimPending, maxCrewContactHistory)
	if err != nil {
		return nil, fmt.Errorf("list crew contact claims: %w", err)
	}
	defer func() { _ = rows.Close() }()
	claims := []CrewContactClaim{}
	for rows.Next() {
		var claim CrewContactClaim
		var paid bool
		var createdAt string
		var pay crewClaimPayScan
		if err := rows.Scan(append([]any{&claim.ID, &claim.CaseID, &claim.CaseName, &claim.CrewAssignmentID, &claim.CrewName, &claim.Claimant,
			&claim.Resubmitted, &claim.Trade, &claim.Amount, &claim.Description, &claim.Status,
			&claim.ReturnReason, &paid, &createdAt}, pay.targets()...)...); err != nil {
			return nil, fmt.Errorf("scan crew contact claim: %w", err)
		}
		if claim.Pay, err = pay.of(tradedVisit{ID: claim.CrewAssignmentID, Trade: claim.Trade}); err != nil {
			return nil, err
		}
		claim.Status = CrewClaim{Status: claim.Status, ExpensePaid: paid}.CrewStatus()
		claim.CreatedAt = mustParseTime(createdAt)
		claims = append(claims, claim)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew contact claims: %w", err)
	}
	return claims, nil
}

func nullableID(id sql.NullInt64) *int64 {
	if !id.Valid {
		return nil
	}
	return &id.Int64
}
