package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type QuoteVersion struct {
	ID         int64       `json:"id"`
	Version    int64       `json:"version"`
	Status     QuoteStatus `json:"status"`
	ShareToken string      `json:"-"`
}

func (newer *QuoteVersion) ReachedClient() bool {
	return newer != nil && newer.Status != QuoteDraft
}

type shownInstallment struct {
	ID              int64  `json:"id"`
	Name            string `json:"name"`
	Amount          int64  `json:"amount"`
	RetentionMonths int    `json:"retentionMonths"`
}

func quotesReplacedBefore(version string) string {
	return `SELECT r.id FROM quotes r WHERE r.case_id = q.case_id AND r.version < ` + version + ` AND r.status = '` + string(QuoteSuperseded) + `'
		AND NOT EXISTS (SELECT 1 FROM quotes signed WHERE signed.case_id = r.case_id AND signed.status = '` + string(QuoteConfirmed) + `' AND signed.version > r.version AND signed.version < ` + version + `) ORDER BY r.version`
}

const answeredQuoteToken = `SELECT l.token FROM quotes asked JOIN quotes later ON later.case_id = asked.case_id AND later.version >= asked.version AND later.status <> '` + string(QuoteDraft) + `'
		JOIN share_links l ON l.kind = '` + string(ShareQuote) + `' AND l.target_id = later.id AND l.revoked_at IS NULL
		WHERE asked.id = source_id ORDER BY later.status = '` + string(QuoteSuperseded) + `', later.version, l.created_at DESC LIMIT 1`

func (s *Store) newerQuote(ctx context.Context, caseID, version int64) (*QuoteVersion, error) {
	var newer QuoteVersion
	err := s.db.QueryRowContext(ctx,
		`SELECT id, version, status FROM quotes WHERE case_id = ? AND version > ? ORDER BY status = ?, version DESC LIMIT 1`,
		caseID, version, QuoteDraft).Scan(&newer.ID, &newer.Version, &newer.Status)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find newer quote: %w", err)
	}
	if newer.ReachedClient() {
		newer.ShareToken = activeShareToken(ctx, s.db, ShareQuote, newer.ID)
	}
	return &newer, nil
}

func (s *Store) ReviseQuote(ctx context.Context, id int64) (Quote, error) {
	shown, err := s.installmentsShownOn(ctx, id)
	if err != nil {
		return Quote{}, err
	}
	var nextID int64
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status == QuoteSuperseded {
			nextID, err = unsentRevisionOf(ctx, tx, id)
			return err
		}
		if status != QuoteSent {
			return fmt.Errorf("%w: only a sent quote can become the next version", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE quotes SET status = ?, shown_installments = ? WHERE id = ?`, QuoteSuperseded, shown, id); err != nil {
			return fmt.Errorf("supersede quote: %w", err)
		}
		if nextID, err = s.insertNextQuote(ctx, tx, caseID, QuoteCopy{}); err != nil {
			return err
		}
		if err := keepAreaCheck(ctx, tx, id, nextID); err != nil {
			return err
		}
		return followQuoteTotal(ctx, tx, caseID, id, nextID)
	})
	if err != nil {
		return Quote{}, err
	}
	return s.loadQuote(ctx, nextID)
}

func unsentRevisionOf(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var draftID int64
	err := tx.QueryRowContext(ctx,
		`SELECT n.id FROM quotes q JOIN quotes n ON n.case_id = q.case_id AND n.version = q.version + 1 AND n.status = ? WHERE q.id = ?`, QuoteDraft, id).Scan(&draftID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("%w: a newer quote version exists", ErrWrongState)
	}
	if err != nil {
		return 0, fmt.Errorf("find quote revision: %w", err)
	}
	return draftID, nil
}

func (s *Store) DropQuoteRevision(ctx context.Context, id int64) (Quote, error) {
	var restoredID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		var shown string
		err = tx.QueryRowContext(ctx,
			`SELECT p.id, p.shown_installments FROM quotes n JOIN quotes p ON p.case_id = n.case_id AND p.version = n.version - 1 AND p.status = ?
			 WHERE n.id = ? AND n.sent_at IS NULL FOR UPDATE OF p`, QuoteSuperseded, id).Scan(&restoredID, &shown)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("find replaced quote: %w", err)
		}
		if err != nil || status != QuoteDraft {
			return fmt.Errorf("%w: only an unsent new version can be dropped", ErrWrongState)
		}
		if err := restoreShownInstallments(ctx, tx, caseID, id, restoredID, shown); err != nil {
			return err
		}
		for _, change := range []struct {
			statement string
			args      []any
		}{
			{`DELETE FROM line_items WHERE owner_kind = ? AND owner_id = ?`, []any{ownerQuote, id}},
			{`DELETE FROM quotes WHERE id = ?`, []any{id}},
			{`UPDATE quotes SET status = ?, shown_installments = '' WHERE id = ?`, []any{QuoteSent, restoredID}},
		} {
			if _, err := tx.ExecContext(ctx, change.statement, change.args...); err != nil {
				return fmt.Errorf("drop quote revision: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Quote{}, err
	}
	return s.loadQuote(ctx, restoredID)
}

func quoteTotals(ctx context.Context, tx *Tx, fromID, toID int64) (from, to int64, err error) {
	if err := tx.QueryRowContext(ctx, `SELECT f.total, t.total FROM quotes f, quotes t WHERE f.id = ? AND t.id = ?`, fromID, toID).Scan(&from, &to); err != nil {
		return 0, 0, fmt.Errorf("compare quote totals: %w", err)
	}
	return from, to, nil
}

func followQuoteTotal(ctx context.Context, tx *Tx, caseID, fromID, toID int64) error {
	from, to, err := quoteTotals(ctx, tx, fromID, toID)
	if err != nil {
		return err
	}
	return rescalePlannedMilestones(ctx, tx, caseID, from, to)
}

func restoreShownInstallments(ctx context.Context, tx *Tx, caseID, droppedID, restoredID int64, encoded string) error {
	shown, err := decodeShownInstallments(encoded)
	if err != nil {
		return err
	}
	planned, err := milestonesFollowingQuote(ctx, tx, caseID)
	if err != nil || len(planned) == 0 {
		return err
	}
	if !slices.EqualFunc(planned, shown, func(milestone openMilestone, before shownInstallment) bool { return milestone.id == before.ID }) {
		return followQuoteTotal(ctx, tx, caseID, droppedID, restoredID)
	}
	amounts := make([]int64, len(shown))
	for i, installment := range shown {
		amounts[i] = installment.Amount
	}
	return setPlannedAmounts(ctx, tx, planned, amounts)
}

func (s *Store) installmentsShownOn(ctx context.Context, id int64) (string, error) {
	quote, err := s.loadQuote(ctx, id)
	if err != nil {
		return "", err
	}
	payments, err := s.ListPaymentsForQuote(ctx, quote)
	if err != nil {
		return "", err
	}
	shown := make([]shownInstallment, len(payments))
	for i, payment := range payments {
		shown[i] = shownInstallment{ID: payment.ID, Name: payment.Name, Amount: payment.Amount, RetentionMonths: payment.RetentionMonths}
	}
	encoded, err := json.Marshal(shown)
	if err != nil {
		return "", fmt.Errorf("encode shown installments: %w", err)
	}
	return string(encoded), nil
}

func decodeShownInstallments(encoded string) ([]shownInstallment, error) {
	if encoded == "" {
		return nil, nil
	}
	var shown []shownInstallment
	if err := json.Unmarshal([]byte(encoded), &shown); err != nil {
		return nil, fmt.Errorf("decode shown installments: %w", err)
	}
	return shown, nil
}

func (s *Store) shownInstallments(ctx context.Context, quote Quote) ([]PaymentMilestone, error) {
	var encoded string
	if err := s.db.QueryRowContext(ctx, `SELECT shown_installments FROM quotes WHERE id = ?`, quote.ID).Scan(&encoded); err != nil {
		return nil, fmt.Errorf("read shown installments: %w", notFoundIfNoRows(err))
	}
	shown, err := decodeShownInstallments(encoded)
	if err != nil {
		return nil, err
	}
	payments := make([]PaymentMilestone, len(shown))
	for i, installment := range shown {
		payments[i] = PaymentMilestone{ID: installment.ID, CaseID: quote.CaseID, Kind: MilestoneConstruction, Name: installment.Name, Amount: installment.Amount,
			RetentionMonths: installment.RetentionMonths, Status: domain.PaymentPending}
	}
	return payments, nil
}

func revokeSupersededQuoteLinks(ctx context.Context, tx *Tx, caseID int64, now string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE share_links SET revoked_at = ? WHERE kind = ? AND revoked_at IS NULL AND target_id IN (SELECT id FROM quotes WHERE case_id = ? AND status = ?)`,
		now, ShareQuote, caseID, QuoteSuperseded); err != nil {
		return fmt.Errorf("revoke replaced quote links: %w", err)
	}
	return nil
}
