package store

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewExtraState string

const (
	CrewExtraPending  CrewExtraState = "pending"
	CrewExtraApproved CrewExtraState = "approved"
)

type CrewExtraAsk struct {
	IssueID     int64          `json:"issueId"`
	Description string         `json:"description"`
	Amount      int64          `json:"amount"`
	State       CrewExtraState `json:"state"`
	Included    bool           `json:"included"`
}

type CrewExtraInPay struct {
	IssueID  int64 `json:"issueId"`
	Included bool  `json:"included"`
}

const visitExtraAsks = `COALESCE((SELECT CAST(json_agg(json_build_object('issueId', i.id, 'description', i.description, 'amount', i.extra_amount, 'orderStatus', COALESCE(o.status, ''),
		'cost', ` + crewIssueOrderCost + `, 'inPay', i.extra_in_pay, 'decidedAt', o.decided_at) ORDER BY i.id) AS TEXT)
	FROM crew_issues i LEFT JOIN change_orders o ON o.id = i.change_order_id
	WHERE i.crew_assignment_id = a.id AND i.status NOT IN ('` + string(CrewIssueWithdrawn) + `', '` + string(CrewIssueDismissed) + `')), '')`

type crewExtraScan struct {
	IssueID     int64             `json:"issueId"`
	Description string            `json:"description"`
	Amount      int64             `json:"amount"`
	OrderStatus ChangeOrderStatus `json:"orderStatus"`
	Cost        int64             `json:"cost"`
	InPay       *int64            `json:"inPay"`
	DecidedAt   *time.Time        `json:"decidedAt"`
}

func (scan crewExtraScan) ask(paySetAt *time.Time) (CrewExtraAsk, bool) {
	if scan.OrderStatus == ChangeOrderRejected {
		return CrewExtraAsk{}, false
	}
	spoken, asks := domain.ExtraPayAskOf(scan.Description, scan.Amount)
	ask := CrewExtraAsk{IssueID: scan.IssueID, Description: scan.Description, Amount: spoken.Total, State: CrewExtraPending, Included: scan.InPay != nil}
	if scan.OrderStatus == ChangeOrderApproved {
		ask.State = CrewExtraApproved
		if scan.Cost > 0 {
			ask.Amount = scan.Cost
		}
		paidSince := paySetAt != nil && scan.DecidedAt != nil && paySetAt.After(*scan.DecidedAt)
		if paidSince && !ask.Included {
			return ask, false
		}
	}
	if ask.Included && *scan.InPay > 0 {
		ask.Amount = *scan.InPay
	}
	return ask, ask.Included || asks
}

func (a *CrewAssignment) setExtraAsks(raw string) error {
	if raw == "" || a.DayRate != nil || len(a.WorkOrders) > 0 {
		return nil
	}
	var scans []crewExtraScan
	if err := json.Unmarshal([]byte(raw), &scans); err != nil {
		return fmt.Errorf("decode extra pay asks: %w", err)
	}
	for _, scan := range scans {
		if ask, shown := scan.ask(a.agreedPaySetAt); shown {
			a.ExtraAsks = append(a.ExtraAsks, ask)
		}
	}
	return nil
}

func saveExtrasInPay(ctx context.Context, tx *Tx, assignmentID int64, agreedPay *int64, extras []CrewExtraInPay) error {
	if agreedPay == nil {
		return forgetExtrasInPay(ctx, tx, assignmentID)
	}
	return recordExtrasInPay(ctx, tx, assignmentID, extras)
}

func recordExtrasInPay(ctx context.Context, tx *Tx, assignmentID int64, extras []CrewExtraInPay) error {
	for _, extra := range extras {
		issue, err := scanCrewIssue(tx.QueryRowContext(ctx, `SELECT `+crewIssueColumns+crewIssueFrom+` WHERE i.id = ? AND i.crew_assignment_id = ? FOR UPDATE OF i`, extra.IssueID, assignmentID))
		if err != nil {
			return notFoundIfNoRows(err)
		}
		var amount *int64
		if extra.Included && issue.ChangeOrderStatus != ChangeOrderRejected {
			amount = &issue.ExtraTotal
			if issue.ChangeOrderStatus == ChangeOrderApproved && issue.pay.cost > 0 {
				amount = &issue.pay.cost
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET extra_in_pay = ? WHERE id = ?`, amount, extra.IssueID); err != nil {
			return fmt.Errorf("record extra in agreed pay: %w", err)
		}
	}
	return nil
}

func forgetExtrasInPay(ctx context.Context, tx *Tx, assignmentID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET extra_in_pay = NULL WHERE crew_assignment_id = ? AND extra_in_pay IS NOT NULL`, assignmentID); err != nil {
		return fmt.Errorf("forget extras in agreed pay: %w", err)
	}
	return nil
}

func (s *Store) DeclineCrewIssueExtra(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if !issue.AsksExtra || issue.ChangeOrderID != nil {
			return fmt.Errorf("%w: no extra pay left to decide", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET extra_declined_at = COALESCE(extra_declined_at, ?) WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("decline extra pay: %w", err)
		}
		return nil
	})
}
