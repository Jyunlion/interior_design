package store

import (
	"context"
	"fmt"
)

const crewPayNeverSet = `cases.accepted_at IS NULL AND a.done_at IS NOT NULL AND a.done_confirmed_at IS NOT NULL AND a.called_off_at IS NULL AND a.pay_skipped_at IS NULL
	AND a.agreed_pay IS NULL AND a.day_rate IS NULL
	AND NOT EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.crew_assignment_id = a.id)
	AND ` + crewChargedPay + ` = 0`

const crewPayUnsetColumn = `(SELECT json_agg(json_build_object('id', a.id, 'trade', a.trade, 'direct', ` + crewDirectExpenses + `) ORDER BY a.done_confirmed_at, a.id)
	FROM crew_assignments a WHERE a.case_id = cases.id AND ` + crewPayNeverSet + `)`

type crewPayUnsetScan struct {
	tradedVisit
	Direct string `json:"direct"`
}

func crewPayUnset(finished []crewPayUnsetScan) ([]int64, error) {
	var waiting []int64
	for _, visit := range finished {
		direct, _, err := directPay(visit.Direct, visit.tradedVisit)
		if err != nil {
			return nil, err
		}
		if direct == 0 {
			waiting = append(waiting, visit.ID)
		}
	}
	return waiting, nil
}

func (s *Store) SkipCrewPay(ctx context.Context, id int64) (CrewAssignment, error) {
	if _, err := s.db.ExecContext(ctx, `UPDATE crew_assignments SET pay_skipped_at = COALESCE(pay_skipped_at, ?) WHERE id = ?`, s.timestamp(), id); err != nil {
		return CrewAssignment{}, fmt.Errorf("skip crew pay: %w", err)
	}
	return s.GetCrewAssignment(ctx, id)
}
