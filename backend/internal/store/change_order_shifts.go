package store

import (
	"context"
	"fmt"
)

type ChangeOrderShift struct {
	VisitID  int64  `json:"visitId"`
	CaseName string `json:"caseName"`
	CrewDates
}

type orderToShift struct {
	ID        int64   `json:"id"`
	LastStart *string `json:"lastStart"`
}

const changeOrderShiftOpen = `(o.status = '` + string(ChangeOrderApproved) + `' AND o.shift_offered_at IS NOT NULL AND o.shift_settled_at IS NULL)`

const ordersToShiftColumn = `(SELECT json_agg(json_build_object('id', o.id, 'lastStart', (SELECT MAX(later.starts_on) FROM ` + siteVisits + ` later
		WHERE later.case_id = o.case_id AND later.done_at IS NULL AND EXISTS (SELECT 1 FROM ` + siteVisits + ` a WHERE a.case_id = o.case_id AND a.done_at IS NULL AND a.starts_on < later.starts_on))) ORDER BY o.id)
	FROM change_orders o WHERE o.case_id = cases.id AND ` + changeOrderShiftOpen + `)`

func ordersToShift(scans []orderToShift, today string) []int64 {
	var ids []int64
	for _, scan := range scans {
		if scan.LastStart != nil && *scan.LastStart > today {
			ids = append(ids, scan.ID)
		}
	}
	return ids
}

func offerShiftForChangeOrder(tx *Tx, orderID int64, now string) {
	tx.later(`UPDATE change_orders SET shift_offered_at = ? WHERE id = ? AND extra_days > 0`, now, orderID)
}

func (s *Store) ChangeOrderShift(ctx context.Context, orderID int64) (*ChangeOrderShift, error) {
	var caseID, reportedAt int64
	var extraDays int
	var open bool
	var caseName string
	err := s.db.QueryRowContext(ctx, `SELECT o.case_id, c.name, o.extra_days, `+changeOrderShiftOpen+`,
		COALESCE((SELECT i.crew_assignment_id FROM crew_issues i WHERE i.change_order_id = o.id ORDER BY i.id LIMIT 1), 0)
		FROM change_orders o JOIN cases c ON c.id = o.case_id WHERE o.id = ?`, orderID).Scan(&caseID, &caseName, &extraDays, &open, &reportedAt)
	if err != nil {
		return nil, notFoundIfNoRows(err)
	}
	if !open {
		return nil, nil
	}
	calendar, err := s.caseCalendar(ctx, s.db, caseID)
	if err != nil {
		return nil, err
	}
	visits, err := openCaseVisits(ctx, s.db, caseID, calendar)
	if err != nil {
		return nil, err
	}
	visit := visitToExtend(visits, reportedAt, s.taipeiToday())
	if visit == nil {
		return nil, nil
	}
	endsOn, err := calendar.AddWorkingDays(visit.From.EndsOn, extraDays)
	if err != nil {
		return nil, fmt.Errorf("extend visit for change order: %w", err)
	}
	return &ChangeOrderShift{VisitID: visit.ID, CaseName: caseName, CrewDates: CrewDates{StartsOn: visit.From.StartsOn, EndsOn: endsOn}}, nil
}

func visitToExtend(visits []CrewShiftVisit, reportedAt int64, today string) *CrewShiftVisit {
	var chosen *CrewShiftVisit
	for i := range visits {
		visit := &visits[i]
		if !othersStartAfter(visits, visit.From.StartsOn, today) {
			continue
		}
		if visit.ID == reportedAt {
			return visit
		}
		if chosen == nil || visit.From.StartsOn <= today {
			chosen = visit
		}
	}
	return chosen
}

func othersStartAfter(visits []CrewShiftVisit, startsOn, today string) bool {
	for _, later := range visits {
		if later.From.StartsOn > startsOn && later.From.StartsOn > today {
			return true
		}
	}
	return false
}

func (s *Store) SettleChangeOrderShift(ctx context.Context, orderID int64) (ChangeOrder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		err := tx.QueryRowContext(ctx, `SELECT o.case_id FROM change_orders o WHERE o.id = ? AND o.status = ? FOR UPDATE`, orderID, ChangeOrderApproved).Scan(&caseID)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return settleChangeOrderShift(ctx, tx, caseID, orderID, s.timestamp())
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.GetChangeOrder(ctx, orderID)
}

func settleChangeOrderShift(ctx context.Context, tx *Tx, caseID, orderID int64, now string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET shift_settled_at = COALESCE(shift_settled_at, ?) WHERE id = ? AND case_id = ?`, now, orderID, caseID); err != nil {
		return fmt.Errorf("settle change order shift: %w", err)
	}
	return nil
}
