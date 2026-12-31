package store

import (
	"context"
	"encoding/json"
	"fmt"
	"unicode/utf8"
)

type formKind string

const (
	formPayment            formKind = "payment"
	formReportedPayment    formKind = "reported_payment"
	formExpense            formKind = "expense"
	formDeposit            formKind = "deposit"
	formDesignFee          formKind = "design_fee"
	formClientRefund       formKind = "client_refund"
	formCrewClaim          formKind = "crew_claim"
	formCrewIssue          formKind = "crew_issue"
	formCrewRequest        formKind = "crew_request"
	formClientRequest      formKind = "client_request"
	formRepair             formKind = "repair"
	formTransferReport     formKind = "transfer_report"
	formSettlementTransfer formKind = "settlement_transfer"
)

type sentForm struct {
	kind     formKind
	caseID   int64
	targetID int64
	key      string
	content  any

	locksCase bool
	caseFound bool
}

func (form sentForm) checkCase(ctx context.Context, tx *Tx) error {
	if form.locksCase {
		return lockCaseRow(ctx, tx, form.caseID)
	}
	if form.caseFound {
		return nil
	}
	return ensureCaseExists(ctx, tx, form.caseID)
}

func (form sentForm) fingerprint() (string, error) {
	if length := utf8.RuneCountInString(form.key); length < minQuickKeyRunes || length > maxQuickKeyRunes {
		return "", fmt.Errorf("%w: a form key has a wrong length", ErrInvalid)
	}
	content, err := json.Marshal(form.content)
	if err != nil {
		return "", fmt.Errorf("encode sent form: %w", err)
	}
	return contentHash(string(content)), nil
}

func (s *Store) createOnce(ctx context.Context, form sentForm, create func(tx *Tx) (int64, error)) (int64, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := form.checkCase(ctx, tx); err != nil {
			return err
		}
		if form.key == "" {
			var err error
			id, err = create(tx)
			return err
		}
		fingerprint, err := form.fingerprint()
		if err != nil {
			return err
		}
		claimed, err := tx.ExecContext(ctx,
			`INSERT INTO sent_forms (case_id, form, target_id, key, fingerprint, record_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?) ON CONFLICT DO NOTHING`,
			form.caseID, form.kind, form.targetID, form.key, fingerprint, s.timestamp())
		if err != nil {
			return fmt.Errorf("claim sent form: %w", err)
		}
		if fresh, _ := claimed.RowsAffected(); fresh == 0 {
			id, err = sentBefore(ctx, tx, form, fingerprint)
			return err
		}
		if id, err = create(tx); err != nil {
			return err
		}
		tx.later(`UPDATE sent_forms SET record_id = ? WHERE case_id = ? AND form = ? AND target_id = ? AND key = ?`, id, form.caseID, form.kind, form.targetID, form.key)
		return nil
	})
	return id, err
}

func sentBefore(ctx context.Context, tx *Tx, form sentForm, fingerprint string) (int64, error) {
	var id int64
	var same bool
	if err := tx.QueryRowContext(ctx, `SELECT record_id, fingerprint = ? FROM sent_forms WHERE case_id = ? AND form = ? AND target_id = ? AND key = ?`,
		fingerprint, form.caseID, form.kind, form.targetID, form.key).Scan(&id, &same); err != nil {
		return 0, fmt.Errorf("read sent form: %w", err)
	}
	if !same {
		return 0, fmt.Errorf("%w: the form was already sent with other content", ErrAlreadySent)
	}
	return id, nil
}
