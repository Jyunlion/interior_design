package store

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type MilestoneTrigger struct {
	Kind  domain.BillingTriggerKind `json:"kind"`
	Trade string                    `json:"trade,omitempty"`
	MetOn string                    `json:"metOn,omitempty"`
	Ready bool                      `json:"ready"`
}

type MilestoneTriggerInput struct {
	Kind  domain.BillingTriggerKind `json:"kind"`
	Trade string                    `json:"trade"`
}

type triggeredMilestone struct {
	ID         int64
	CaseID     int64
	CaseName   string
	ClientName string
	Name       string
	Amount     int64
	Ordinal    int
	Open       bool
	Progress   domain.TradeProgress
	Trigger    MilestoneTrigger
}

type BillingReadyMilestone struct {
	MilestoneID int64                     `json:"milestoneId"`
	CaseID      int64                     `json:"caseId"`
	CaseName    string                    `json:"caseName"`
	ClientName  string                    `json:"clientName"`
	Name        string                    `json:"name"`
	Amount      int64                     `json:"amount"`
	MetOn       string                    `json:"metOn"`
	TriggerKind domain.BillingTriggerKind `json:"triggerKind"`
	Trade       string                    `json:"trade,omitempty"`
}

const milestoneTriggerQuery = `SELECT m.id, m.case_id, c.name, c.client_name, m.name, m.amount,
	CASE WHEN m.trigger_kind = '' THEN ? ELSE m.trigger_kind END, m.trigger_trade,
	m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0, c.accepted_at, q.confirmed_at,
	COALESCE(t.assignments, 0), COALESCE(t.done, 0), t.last_done, COALESCE(t.first_start, ''), COALESCE(t.last_end, ''),
	(SELECT COUNT(*) FROM payment_milestones o WHERE o.case_id = m.case_id AND o.kind = m.kind AND (o.position < m.position OR (o.position = m.position AND o.id <= m.id)))
 FROM payment_milestones m JOIN cases c ON c.id = m.case_id
 LEFT JOIN LATERAL (SELECT COUNT(*) AS assignments, COUNT(a.done_at) AS done, MAX(a.done_at) AS last_done, MIN(a.starts_on) AS first_start, MAX(a.ends_on) AS last_end
   FROM crew_assignments a WHERE a.case_id = m.case_id AND a.trade = m.trigger_trade) t ON m.trigger_kind IN ('trade_done', 'trade_start')
 LEFT JOIN LATERAL (SELECT MIN(cq.confirmed_at) AS confirmed_at FROM quotes cq WHERE cq.case_id = m.case_id AND cq.status = ?) q ON m.trigger_kind = ''
 WHERE m.kind = ? AND (m.trigger_kind <> '' OR (m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0
   AND m.position = (SELECT MIN(f.position) FROM payment_milestones f WHERE f.case_id = m.case_id AND f.kind = m.kind)
   AND NOT EXISTS (SELECT 1 FROM payment_milestones b WHERE b.case_id = m.case_id AND b.kind = m.kind AND (b.requested_at IS NOT NULL OR b.paid_at IS NOT NULL))))`

func triggeredMilestones(ctx context.Context, q queryer, today string, filter string, args ...any) ([]triggeredMilestone, error) {
	result := []triggeredMilestone{}
	queryArgs := append([]any{domain.BillingTriggerQuoteConfirmed, QuoteConfirmed, MilestoneConstruction}, args...)
	err := eachRow(ctx, q, "milestone triggers", milestoneTriggerQuery+filter, queryArgs, func(row rowScanner) error {
		var entry triggeredMilestone
		var acceptedAt, confirmedAt, lastDone sql.NullString
		var progress domain.TradeProgress
		if err := row.Scan(&entry.ID, &entry.CaseID, &entry.CaseName, &entry.ClientName, &entry.Name, &entry.Amount, &entry.Trigger.Kind, &entry.Trigger.Trade,
			&entry.Open, &acceptedAt, &confirmedAt, &progress.Assignments, &progress.Done, &lastDone, &progress.FirstStart, &progress.LastEnd, &entry.Ordinal); err != nil {
			return err
		}
		progress.LastDoneAt = parseTime(lastDone)
		moments := domain.CaseMoments{AcceptedAt: parseTime(acceptedAt), QuoteConfirmedAt: parseTime(confirmedAt)}
		metOn, met := domain.BillingTriggerMetOn(entry.Trigger.Kind, moments, progress, today)
		entry.Trigger.MetOn = metOn
		entry.Trigger.Ready = met && entry.Open
		entry.Progress = progress
		result = append(result, entry)
		return nil
	})
	return result, err
}

func milestoneTriggers(ctx context.Context, q queryer, today string, caseIDs []int64) (map[int64]triggeredMilestone, error) {
	entries, err := triggeredMilestones(ctx, q, today, ` AND m.case_id = ANY(?)`, caseIDs)
	if err != nil {
		return nil, err
	}
	result := make(map[int64]triggeredMilestone, len(entries))
	for _, entry := range entries {
		result[entry.ID] = entry
	}
	return result, nil
}

func (s *Store) listBillingReady(ctx context.Context) ([]BillingReadyMilestone, error) {
	entries, err := triggeredMilestones(ctx, s.db, s.today(),
		` AND c.archived_at IS NULL AND m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0`)
	if err != nil {
		return nil, err
	}
	ready := []BillingReadyMilestone{}
	for _, entry := range entries {
		if !entry.Trigger.Ready {
			continue
		}
		ready = append(ready, BillingReadyMilestone{
			MilestoneID: entry.ID, CaseID: entry.CaseID, CaseName: entry.CaseName, ClientName: entry.ClientName, Name: entry.Name, Amount: entry.Amount,
			MetOn: entry.Trigger.MetOn, TriggerKind: entry.Trigger.Kind, Trade: entry.Trigger.Trade,
		})
	}
	sort.SliceStable(ready, func(i, j int) bool {
		if ready[i].MetOn != ready[j].MetOn {
			return ready[i].MetOn < ready[j].MetOn
		}
		return ready[i].MilestoneID < ready[j].MilestoneID
	})
	return ready, nil
}

func (s *Store) WithMilestoneTriggers(ctx context.Context, caseID int64, milestones []PaymentMilestone) ([]PaymentMilestone, error) {
	triggers, err := milestoneTriggers(ctx, s.db, s.today(), []int64{caseID})
	if err != nil {
		return nil, err
	}
	for i := range milestones {
		if entry, ok := triggers[milestones[i].ID]; ok {
			trigger := entry.Trigger
			milestones[i].Trigger = &trigger
		}
	}
	return milestones, nil
}

func (s *Store) withBillingReady(ctx context.Context, cases []CaseWithSummary) ([]CaseWithSummary, error) {
	ids := make([]int64, len(cases))
	for i := range cases {
		ids[i] = cases[i].ID
	}
	triggers, err := milestoneTriggers(ctx, s.db, s.today(), ids)
	if err != nil {
		return nil, err
	}
	counts := map[int64]int{}
	for _, entry := range triggers {
		if entry.Trigger.Ready {
			counts[entry.CaseID]++
		}
	}
	for i := range cases {
		cases[i].Summary.BillingReady = counts[cases[i].ID]
	}
	return cases, nil
}

func (s *Store) ScheduledTrades(ctx context.Context, caseID int64) ([]string, error) {
	trades := []string{}
	err := eachRow(ctx, s.db, "scheduled trades",
		`SELECT trade FROM crew_assignments WHERE case_id = ? GROUP BY trade ORDER BY MIN(starts_on), trade`, []any{caseID},
		func(row rowScanner) error {
			var trade string
			if err := row.Scan(&trade); err != nil {
				return err
			}
			trades = append(trades, trade)
			return nil
		})
	return trades, err
}

func (input MilestoneTriggerInput) normalized() (MilestoneTriggerInput, error) {
	input.Trade = strings.TrimSpace(input.Trade)
	if !input.Kind.Valid() {
		return input, fmt.Errorf("%w: unknown billing trigger", ErrInvalid)
	}
	if !input.Kind.NeedsTrade() {
		input.Trade = ""
	} else if input.Trade == "" {
		return input, fmt.Errorf("%w: billing trigger needs a scheduled trade", ErrInvalid)
	}
	return input, nil
}

func (s *Store) SetMilestoneTrigger(ctx context.Context, id int64, input MilestoneTriggerInput) (PaymentMilestone, error) {
	input, err := input.normalized()
	if err != nil {
		return PaymentMilestone{}, err
	}
	var caseID int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var kind MilestoneKind
		var requestedAt sql.NullString
		var retentionMonths int
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, kind, requested_at, retention_months FROM payment_milestones WHERE id = ? FOR UPDATE`, id).
			Scan(&caseID, &kind, &requestedAt, &retentionMonths)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if kind != MilestoneConstruction {
			return fmt.Errorf("%w: only construction milestones can have a billing trigger", ErrInvalid)
		}
		if requestedAt.Valid {
			return fmt.Errorf("%w: billing trigger can only change before the milestone is requested", ErrWrongState)
		}
		if retentionMonths > 0 && input.Kind != domain.BillingTriggerNone {
			return fmt.Errorf("%w: retention milestones follow their own billing rule", ErrInvalid)
		}
		if input.Kind.NeedsTrade() {
			var scheduled bool
			if err := tx.QueryRowContext(ctx,
				`SELECT EXISTS (SELECT 1 FROM crew_assignments WHERE case_id = ? AND trade = ?)`, caseID, input.Trade).Scan(&scheduled); err != nil {
				return fmt.Errorf("check scheduled trade: %w", err)
			}
			if !scheduled {
				return fmt.Errorf("%w: trade is not scheduled for this case", ErrInvalid)
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET trigger_kind = ?, trigger_trade = ? WHERE id = ?`, input.Kind, input.Trade, id); err != nil {
			return fmt.Errorf("set billing trigger: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	milestone, err := s.GetPayment(ctx, id)
	if err != nil {
		return PaymentMilestone{}, err
	}
	withTrigger, err := s.WithMilestoneTriggers(ctx, caseID, []PaymentMilestone{milestone})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return withTrigger[0], nil
}
