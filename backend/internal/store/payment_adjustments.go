package store

import (
	"context"
	"fmt"
)

type PaymentAdjustment struct {
	ChangeOrderID     int64  `json:"changeOrderId"`
	ChangeOrderNumber int64  `json:"changeOrderNumber"`
	ChangeOrderTitle  string `json:"changeOrderTitle"`
	Amount            int64  `json:"amount"`
}

type openMilestone struct {
	id           int64
	amount       int64
	percentMilli int64
}

func applyChangeOrderToPayments(ctx context.Context, tx *Tx, caseID, changeOrderID int64, now string) error {
	var number, total int64
	var title string
	if err := tx.QueryRowContext(ctx, `SELECT number, title, total FROM change_orders WHERE id = ?`, changeOrderID).
		Scan(&number, &title, &total); err != nil {
		return fmt.Errorf("load change order for billing: %w", err)
	}
	if total == 0 {
		return nil
	}
	var milestoneCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM payment_milestones WHERE case_id = ? AND kind = ?`, caseID, MilestoneConstruction).Scan(&milestoneCount); err != nil {
		return fmt.Errorf("count milestones: %w", err)
	}
	if milestoneCount == 0 {
		return nil
	}
	open, err := openMilestones(ctx, tx, caseID)
	if err != nil {
		return err
	}
	if total > 0 {
		return addToNextMilestone(ctx, tx, caseID, changeOrderID, number, title, total, open, now)
	}
	return deductFromLastMilestones(ctx, tx, changeOrderID, -total, open, now)
}

func openMilestones(ctx context.Context, tx *Tx, caseID int64) ([]openMilestone, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, amount, percent_milli FROM payment_milestones WHERE case_id = ? AND kind = ? AND requested_at IS NULL AND paid_at IS NULL ORDER BY position`, caseID, MilestoneConstruction)
	if err != nil {
		return nil, fmt.Errorf("list open milestones: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var open []openMilestone
	for rows.Next() {
		var milestone openMilestone
		if err := rows.Scan(&milestone.id, &milestone.amount, &milestone.percentMilli); err != nil {
			return nil, fmt.Errorf("scan open milestone: %w", err)
		}
		open = append(open, milestone)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate open milestones: %w", err)
	}
	return open, nil
}

func addToNextMilestone(ctx context.Context, tx *Tx, caseID, changeOrderID, number int64, title string, amount int64, open []openMilestone, now string) error {
	if len(open) > 0 {
		return adjustMilestone(ctx, tx, open[0].id, changeOrderID, amount, now)
	}
	var milestoneID int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO payment_milestones (case_id, position, name, amount)
		 VALUES (?, (SELECT COALESCE(MAX(position), -1) + 1 FROM payment_milestones WHERE case_id = ? AND kind = 'construction'), ?, ?) RETURNING id`,
		caseID, caseID, fmt.Sprintf("追加 #%d %s", number, title), 0).Scan(&milestoneID)
	if err != nil {
		return fmt.Errorf("insert change order milestone: %w", err)
	}
	return adjustMilestone(ctx, tx, milestoneID, changeOrderID, amount, now)
}

func deductFromLastMilestones(ctx context.Context, tx *Tx, changeOrderID, remaining int64, open []openMilestone, now string) error {
	for i := len(open) - 1; i >= 0 && remaining > 0; i-- {
		take := min(open[i].amount, remaining)
		if take == 0 {
			continue
		}
		if err := adjustMilestone(ctx, tx, open[i].id, changeOrderID, -take, now); err != nil {
			return err
		}
		remaining -= take
	}
	return nil
}

func adjustMilestone(ctx context.Context, tx *Tx, milestoneID, changeOrderID, amount int64, now string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET amount = amount + ? WHERE id = ?`, amount, milestoneID); err != nil {
		return fmt.Errorf("adjust milestone: %w", err)
	}
	_, err := tx.ExecContext(ctx,
		`INSERT INTO payment_adjustments (milestone_id, change_order_id, amount, created_at) VALUES (?, ?, ?, ?)`,
		milestoneID, changeOrderID, amount, now)
	if err != nil {
		return fmt.Errorf("record payment adjustment: %w", err)
	}
	return nil
}

func listAdjustments(ctx context.Context, db queryer, scope caseScope) (map[int64][]PaymentAdjustment, error) {
	where, args := scope.filter("m.case_id")
	rows, err := db.QueryContext(ctx,
		`SELECT a.milestone_id, c.id, c.number, c.title, a.amount
		 FROM payment_adjustments a
		 JOIN payment_milestones m ON m.id = a.milestone_id
		 JOIN change_orders c ON c.id = a.change_order_id
		 WHERE `+where+` ORDER BY a.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list payment adjustments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	byMilestone := map[int64][]PaymentAdjustment{}
	for rows.Next() {
		var milestoneID int64
		var adjustment PaymentAdjustment
		if err := rows.Scan(&milestoneID, &adjustment.ChangeOrderID, &adjustment.ChangeOrderNumber, &adjustment.ChangeOrderTitle, &adjustment.Amount); err != nil {
			return nil, fmt.Errorf("scan payment adjustment: %w", err)
		}
		byMilestone[milestoneID] = append(byMilestone[milestoneID], adjustment)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate payment adjustments: %w", err)
	}
	return byMilestone, nil
}
