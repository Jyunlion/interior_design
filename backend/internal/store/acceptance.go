package store

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxCancelReasonRunes = 200

type AcceptanceLink struct {
	Token    string           `json:"token"`
	WorkLeft *domain.WorkLeft `json:"workLeft,omitempty"`
	CanClose bool             `json:"canClose"`
}

type AcceptanceHoldKind string

const (
	HoldPaymentRequested AcceptanceHoldKind = "payment_requested"
	HoldPaymentReceived  AcceptanceHoldKind = "payment_received"
	HoldHandoverSigned   AcceptanceHoldKind = "handover_signed"
	HoldSettlementSigned AcceptanceHoldKind = "settlement_signed"
)

type AcceptanceHold struct {
	Kind        AcceptanceHoldKind `json:"kind"`
	Name        string             `json:"name,omitempty"`
	MilestoneID int64              `json:"milestoneId,omitempty"`
}

type CancelledAcceptance struct {
	ID          int64     `json:"id"`
	AcceptedAt  time.Time `json:"acceptedAt"`
	AcceptedBy  string    `json:"acceptedBy"`
	Signature   string    `json:"signature"`
	Reason      string    `json:"reason"`
	CancelledAt time.Time `json:"cancelledAt"`
}

type CancelAcceptanceInput struct {
	Reason string `json:"reason"`
}

func (input CancelAcceptanceInput) normalized() (CancelAcceptanceInput, error) {
	input.Reason = strings.TrimSpace(input.Reason)
	switch {
	case input.Reason == "":
		return input, fmt.Errorf("%w: say why the acceptance is cancelled", ErrInvalid)
	case utf8.RuneCountInString(input.Reason) > maxCancelReasonRunes:
		return input, fmt.Errorf("%w: the cancel reason is too long", ErrInvalid)
	}
	return input, nil
}

func (s *Store) AcceptanceLink(ctx context.Context, caseID int64) (AcceptanceLink, error) {
	var link AcceptanceLink
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		var err error
		if link.Token, err = ensureShareLink(ctx, tx, caseID, ShareAcceptance, caseID, s.timestamp()); err != nil {
			return err
		}
		if link.WorkLeft, err = s.workLeft(ctx, tx, caseID); err != nil {
			return err
		}
		if err := stopReadingSentAsDone(ctx, tx, caseID, link.WorkLeft != nil); err != nil {
			return err
		}
		link.WorkLeft, err = s.workLeft(ctx, tx, caseID)
		link.CanClose = link.WorkLeft.CanBeDeclaredDone()
		return err
	})
	return link, err
}

func stopReadingSentAsDone(ctx context.Context, tx *Tx, caseID int64, evenIfSent bool) error {
	if _, err := tx.ExecContext(ctx, `UPDATE share_links SET sent_means_done = FALSE WHERE kind = ? AND target_id = ? AND sent_means_done AND (sent_at IS NULL OR ?)`,
		ShareAcceptance, caseID, evenIfSent); err != nil {
		return fmt.Errorf("stop reading a sent acceptance link as done: %w", err)
	}
	return nil
}

func (s *Store) workLeft(ctx context.Context, q scopeQueryer, caseID int64) (*domain.WorkLeft, error) {
	scope, err := readConstructionScope(ctx, q, caseID)
	if err != nil {
		return nil, err
	}
	return scope.WorkLeft(s.today()), nil
}

func (s *Store) WorkLeft(ctx context.Context, caseID int64) (*domain.WorkLeft, error) {
	return s.workLeft(ctx, s.db, caseID)
}

func (s *Store) ensureWorkFinished(ctx context.Context, tx *Tx, caseID int64) error {
	left, err := s.workLeft(ctx, tx, caseID)
	if err != nil {
		return err
	}
	if left != nil {
		return fmt.Errorf("%w: the work is not finished yet", ErrWrongState)
	}
	return nil
}

func acceptanceHolds(ctx context.Context, q queryer, caseID int64) ([]AcceptanceHold, error) {
	holds := []AcceptanceHold{}
	err := eachRow(ctx, q, "acceptance holds",
		`SELECT after.kind, after.name, after.id FROM (
		   SELECT 1 AS place, m.id, m.position, CASE WHEN m.paid_amount > 0 THEN ? ELSE ? END AS kind, `+installmentLabel+` AS name, m.requested_at AS at
		   FROM payment_milestones m JOIN cases c ON c.id = m.case_id
		   WHERE m.case_id = ? AND m.kind = ? AND (m.retention_months > 0 OR m.trigger_kind = ? OR (m.trigger_kind = '' AND `+impliedByAcceptance+`))
		   UNION ALL SELECT 2, 0, 0, ?, '', c.handover_signed_at FROM cases c WHERE c.id = ?
		   UNION ALL SELECT 3, 0, 0, ?, '', MAX(s.confirmed_at) FROM settlements s WHERE s.case_id = ?
		 ) after JOIN cases accepted ON accepted.id = ? AND CAST(after.at AS TIMESTAMPTZ) >= date_trunc('day', CAST(accepted.accepted_at AS TIMESTAMPTZ), 'Asia/Taipei')
		 ORDER BY after.place, after.position`,
		[]any{HoldPaymentReceived, HoldPaymentRequested, caseID, MilestoneConstruction, domain.BillingTriggerAccepted, HoldHandoverSigned, caseID, HoldSettlementSigned, caseID, caseID},
		func(row rowScanner) error {
			var hold AcceptanceHold
			if err := row.Scan(&hold.Kind, &hold.Name, &hold.MilestoneID); err != nil {
				return err
			}
			holds = append(holds, hold)
			return nil
		})
	return holds, err
}

func (s *Store) AcceptanceHolds(ctx context.Context, caseID int64) ([]AcceptanceHold, error) {
	return acceptanceHolds(ctx, s.db, caseID)
}

func (s *Store) CancelAcceptance(ctx context.Context, caseID int64, input CancelAcceptanceInput) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var accepted, archived bool
		if err := tx.QueryRowContext(ctx, `SELECT accepted_at IS NOT NULL, archived_at IS NOT NULL FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&accepted, &archived); err != nil {
			return notFoundIfNoRows(err)
		}
		switch {
		case !accepted:
			return fmt.Errorf("%w: the case is not accepted", ErrWrongState)
		case archived:
			return fmt.Errorf("%w: unarchive the case before cancelling its acceptance", ErrWrongState)
		}
		holds, err := acceptanceHolds(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if len(holds) > 0 {
			return fmt.Errorf("%w: work after the acceptance must be undone first", ErrWrongState)
		}
		return s.takeAcceptanceBack(ctx, tx, caseID, input.Reason)
	})
}

func (s *Store) takeAcceptanceBack(ctx context.Context, tx *Tx, caseID int64, reason string) error {
	now := s.timestamp()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO cancelled_acceptances (case_id, accepted_at, accepted_by, accepted_ip, accepted_user_agent, signature, reason, cancelled_at)
		 SELECT c.id, c.accepted_at, c.accepted_by, c.accepted_ip, c.accepted_user_agent,
		   COALESCE((SELECT image FROM signatures WHERE kind = ? AND target_id = c.id), ''), ?, ? FROM cases c WHERE c.id = ?`,
		SignAcceptance, reason, now, caseID); err != nil {
		return fmt.Errorf("keep the cancelled acceptance: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM signatures WHERE kind = ? AND target_id = ?`, SignAcceptance, caseID); err != nil {
		return fmt.Errorf("remove the acceptance signature: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE cases SET accepted_at = NULL, accepted_by = '', accepted_ip = '', accepted_user_agent = '', updated_at = ?,
		   acceptance_reminded_at = NULL, acceptance_remind_count = 0, feedback_reminded_at = NULL, feedback_remind_count = 0,
		   warranty_checkin_sent_at = CASE WHEN warranty_start = '' THEN NULL ELSE warranty_checkin_sent_at END
		 WHERE id = ?`, now, caseID); err != nil {
		return fmt.Errorf("cancel the acceptance: %w", err)
	}
	return withdrawShareLinks(ctx, tx, ShareAcceptance, caseID, now)
}

func (s *Store) CancelledAcceptances(ctx context.Context, caseID int64) ([]CancelledAcceptance, error) {
	return listOfCase(ctx, s, caseID, s.listCancelledAcceptances)
}

func (s *Store) listCancelledAcceptances(ctx context.Context, scope caseScope) (byCase[CancelledAcceptance], error) {
	where, args := scope.filter("case_id")
	cancelled := byCase[CancelledAcceptance]{}
	err := eachRow(ctx, s.db, "cancelled acceptances",
		`SELECT case_id, id, accepted_at, accepted_by, signature, reason, cancelled_at FROM cancelled_acceptances WHERE `+where+` ORDER BY case_id, id DESC`, args,
		func(row rowScanner) error {
			var caseID int64
			var entry CancelledAcceptance
			var acceptedAt, cancelledAt string
			if err := row.Scan(&caseID, &entry.ID, &acceptedAt, &entry.AcceptedBy, &entry.Signature, &entry.Reason, &cancelledAt); err != nil {
				return err
			}
			entry.AcceptedAt, entry.CancelledAt = mustParseTime(acceptedAt), mustParseTime(cancelledAt)
			cancelled.add(caseID, entry)
			return nil
		})
	return cancelled, err
}
