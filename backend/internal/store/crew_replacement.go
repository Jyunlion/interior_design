package store

import (
	"context"
	"fmt"
	"strings"
)

type crewBeforeUpdate struct {
	name       string
	phone      string
	hasRecords bool
}

const crewReportedWork = `(a.done_at IS NOT NULL
	OR EXISTS (SELECT 1 FROM crew_labor_days d WHERE d.crew_assignment_id = a.id)
	OR EXISTS (SELECT 1 FROM crew_claims k WHERE k.crew_assignment_id = a.id)
	OR EXISTS (SELECT 1 FROM crew_requests r WHERE r.crew_assignment_id = a.id)
	OR EXISTS (SELECT 1 FROM crew_issues i WHERE i.crew_assignment_id = a.id))`

func (s *Store) startOverForReplacedCrew(ctx context.Context, tx *Tx, id int64, input CrewAssignmentInput) (CrewAssignmentInput, error) {
	before, err := lockCrewBeforeUpdate(ctx, tx, id)
	if err != nil {
		return input, err
	}
	if !before.replacedBy(input) {
		return input, nil
	}
	if before.hasRecords {
		return input, fmt.Errorf("%w: the crew already reported work on this schedule", ErrWrongState)
	}
	if phoneDigits(input.CrewPhone) == phoneDigits(before.phone) {
		input.CrewPhone = ""
	}
	if err := tx.execTogether(ctx, []statement{
		{`UPDATE crew_assignments SET known_starts_on = '', known_ends_on = '', known_confirmed = FALSE, dates_changed_at = NULL, dates_seen_at = NULL,
		   confirmed_at = NULL, confirmed_by = '', pay_acked_at = NULL, pay_acked_by = '', pay_acked_amount = NULL, pay_acked_per_day = FALSE,
		   reschedule_requested_at = NULL, reschedule_by = '', reschedule_starts_on = '', reschedule_ends_on = '', reschedule_reason = '', reschedule_after_move = FALSE, designer_memo = '', work_order_skipped = '[]', arrived_at = NULL WHERE id = ?`, []any{id}},
		{`DELETE FROM crew_work_orders WHERE crew_assignment_id = ?`, []any{id}},
		{`DELETE FROM crew_content_views WHERE crew_assignment_id = ?`, []any{id}},
		{`DELETE FROM crew_date_sends WHERE crew_assignment_id = ?`, []any{id}},
		{`DELETE FROM crew_take_overs WHERE crew_assignment_id = ?`, []any{id}},
		{`DELETE FROM site_leave_checks WHERE crew_assignment_id = ?`, []any{id}},
		{`UPDATE crew_issues SET fix_sent_at = NULL WHERE fix_assignment_id = ? AND fix_done_at IS NULL`, []any{id}},
		{`UPDATE crew_drawing_views SET crew_assignment_id = NULL WHERE crew_assignment_id = ?`, []any{id}},
	}); err != nil {
		return input, fmt.Errorf("start over for replaced crew: %w", err)
	}

	return input, revokeShareLinks(ctx, tx, ShareCrew, id, s.timestamp())
}

func lockCrewBeforeUpdate(ctx context.Context, tx *Tx, id int64) (crewBeforeUpdate, error) {
	var before crewBeforeUpdate
	err := tx.QueryRowContext(ctx,
		`SELECT a.crew_name, a.crew_phone, `+crewReportedWork+`
		 FROM crew_assignments a WHERE a.id = ? FOR UPDATE`, id).Scan(&before.name, &before.phone, &before.hasRecords)
	return before, notFoundIfNoRows(err)
}

func (before crewBeforeUpdate) replacedBy(input CrewAssignmentInput) bool {
	return before.name != "" && !input.SameCrew && plainCrewName(before.name) != plainCrewName(input.CrewName)
}

func plainCrewName(name string) string {
	return strings.Join(strings.Fields(name), "")
}
