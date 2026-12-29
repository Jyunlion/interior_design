package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type MilestoneTrigger struct {
	Kind  domain.BillingTriggerKind `json:"kind"`
	Trade string                    `json:"trade,omitempty"`
	MetOn string                    `json:"metOn,omitempty"`
	Ready bool                      `json:"ready"`

	ExpectedOn string `json:"expectedOn,omitempty"`
	Reported   bool   `json:"reported,omitempty"`

	Implied bool `json:"implied,omitempty"`
	Settled bool `json:"settled,omitempty"`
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
	lastWorkOn string
}

func (m triggeredMilestone) planned() domain.PlannedInstallment {
	return domain.PlannedInstallment{Trigger: m.Trigger.Kind, ScheduledOn: m.Trigger.ExpectedOn, LastWorkOn: m.lastWorkOn}
}

const noForecastLimit = "9999-12-31"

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

	settled bool
}

func (m BillingReadyMilestone) Settled() bool {
	return m.settled
}

const firstAgreementInstallment = `(SELECT f.id FROM payment_milestones f JOIN design_agreements fa ON fa.id = f.design_agreement_id
   WHERE f.case_id = m.case_id AND f.design_agreement_id = m.design_agreement_id
     AND f.name IN (CAST(fa.installments AS json)->0->>'name', (CAST(fa.installments AS json)->0->>'name') || '` + domain.InstallmentRemainderSuffix + `')
   ORDER BY f.position, f.id LIMIT 1)`

const impliedByAcceptance = `(m.name ~ '` + domain.ClosingInstallmentName + `' AND (m.name ~ '` + domain.AcceptanceInstallmentName + `' OR (c.accepted_at IS NOT NULL AND m.name ~ '` + domain.CompletionInstallmentName + `')))`

const isFirstToBill = `(m.position = (SELECT MIN(f.position) FROM payment_milestones f WHERE f.case_id = m.case_id AND f.kind = m.kind)
   AND NOT EXISTS (SELECT 1 FROM payment_milestones b WHERE b.case_id = m.case_id AND b.kind = m.kind AND (b.requested_at IS NOT NULL OR b.paid_at IS NOT NULL)))`

const mayNameATrade = `(m.trigger_kind = '' AND m.name ~ '` + domain.TradeFinishedWords + `|` + domain.TradeEntersWords + `')`

const (
	latestSignedSettlement = `(SELECT MAX(s.confirmed_at) FROM settlements s WHERE s.case_id = m.case_id)`
	stillToRequest         = `(m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0)`
)

var milestoneTriggerQuery = `SELECT m.id, m.case_id, c.name, c.client_name, ` + installmentLabel + `, m.amount,
	CASE WHEN m.kind = '` + string(MilestoneDesign) + `' THEN '` + string(domain.BillingTriggerAgreementSigned) + `' WHEN m.trigger_kind <> '' THEN m.trigger_kind
	  WHEN ` + impliedByAcceptance + ` THEN '` + string(domain.BillingTriggerAccepted) + `'
	  WHEN ` + isFirstToBill + ` THEN '` + string(domain.BillingTriggerQuoteConfirmed) + `' ELSE '' END,
	m.trigger_kind = '', m.trigger_trade,
	m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0, c.accepted_at, q.confirmed_at, da.confirmed_at, CASE WHEN m.kind = '` + string(MilestoneConstruction) + `' AND ` + stillToRequest + ` THEN ` + latestSignedSettlement + ` END,
	COALESCE(t.crews, ''),
	(SELECT COUNT(*) FROM payment_milestones o WHERE o.case_id = m.case_id AND o.kind = m.kind AND (o.position < m.position OR (o.position = m.position AND o.id <= m.id)))
 FROM payment_milestones m JOIN cases c ON c.id = m.case_id
 LEFT JOIN LATERAL (SELECT CAST(json_agg(json_build_object('trade', a.trade, 'doneAt', a.done_at, 'confirmed', a.done_confirmed_at IS NOT NULL OR c.accepted_at IS NOT NULL, 'days', ` + crewEntryDayOf("a") + `)) AS TEXT) AS crews
   FROM ` + siteVisits + ` a WHERE a.case_id = m.case_id) t ON m.trigger_kind <> '' OR ` + impliedByAcceptance + ` OR ` + mayNameATrade + `
 LEFT JOIN LATERAL (SELECT MIN(cq.confirmed_at) AS confirmed_at FROM quotes cq WHERE cq.case_id = m.case_id AND cq.status = ?) q ON m.trigger_kind = ''
 LEFT JOIN design_agreements da ON da.id = m.design_agreement_id
 WHERE ((m.kind = '` + string(MilestoneDesign) + `' AND m.requested_at IS NULL AND m.paid_at IS NULL AND da.confirmed_at IS NOT NULL AND m.id = ` + firstAgreementInstallment + `)
  OR (m.kind = ? AND (m.trigger_kind <> '' OR (m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0
   AND (` + impliedByAcceptance + ` OR ` + mayNameATrade + ` OR ` + isFirstToBill + ` OR ` + latestSignedSettlement + ` IS NOT NULL)))))`

func triggeredMilestones(ctx context.Context, q queryer, today string, filter string, args ...any) ([]triggeredMilestone, error) {
	result := []triggeredMilestone{}
	queryArgs := append([]any{QuoteConfirmed, MilestoneConstruction}, args...)
	err := eachRow(ctx, q, "milestone triggers", milestoneTriggerQuery+filter, queryArgs, func(row rowScanner) error {
		var entry triggeredMilestone
		var acceptedAt, confirmedAt, agreedAt, settledAt sql.NullString
		var crews string
		if err := row.Scan(&entry.ID, &entry.CaseID, &entry.CaseName, &entry.ClientName, &entry.Name, &entry.Amount, &entry.Trigger.Kind, &entry.Trigger.Implied, &entry.Trigger.Trade,
			&entry.Open, &acceptedAt, &confirmedAt, &agreedAt, &settledAt, &crews, &entry.Ordinal); err != nil {
			return err
		}
		entry.followName()
		visits, err := triggerCrews(crews)
		if err != nil {
			return err
		}
		progress := tradeProgress(visits, func(trade string) bool { return domain.SameTrade(trade, entry.Trigger.Trade) })
		moments := domain.CaseMoments{AcceptedAt: parseTime(acceptedAt), QuoteConfirmedAt: parseTime(confirmedAt), AgreementSignedAt: parseTime(agreedAt)}
		metOn, met := domain.BillingTriggerMetOn(entry.Trigger.Kind, moments, progress, today)
		entry.Trigger.MetOn = metOn
		entry.Trigger.Ready = met && entry.Open
		met = entry.followSettlement(parseTime(settledAt)) || met
		if !met && entry.Open {
			entry.Trigger.ExpectedOn = expectedBillingDay(entry, visits, progress)
		}
		entry.lastWorkOn = tradeProgress(visits, func(string) bool { return true }).LastEnd
		entry.Trigger.Reported = entry.Trigger.Kind == domain.BillingTriggerTradeDone && !met && progress.Reported()
		entry.Progress = progress
		result = append(result, entry)
		return nil
	})
	return result, err
}

func (m *triggeredMilestone) followName() {
	if !m.Trigger.Implied || (m.Trigger.Kind != domain.BillingTriggerNone && m.Trigger.Kind != domain.BillingTriggerQuoteConfirmed) {
		return
	}
	if kind, trade := domain.BilledOnTrade(m.Name); kind != domain.BillingTriggerNone {
		m.Trigger.Kind, m.Trigger.Trade = kind, trade
	}
}

func (m *triggeredMilestone) followSettlement(signedAt *time.Time) bool {
	onlyFinal := m.Trigger.Implied && m.Trigger.Kind == domain.BillingTriggerQuoteConfirmed && m.Name == finalPaymentLabel
	if signedAt == nil || (m.Trigger.MetOn != "" && !onlyFinal) {
		return false
	}
	if m.Trigger.Kind == domain.BillingTriggerNone || onlyFinal {
		m.Trigger.Kind = domain.BillingTriggerSettled
	}
	m.Trigger.MetOn, m.Trigger.Ready, m.Trigger.Settled = taipeiDate(signedAt), m.Open, true
	return true
}

type triggerCrew struct {
	Trade  string `json:"trade"`
	DoneAt string `json:"doneAt"`

	Confirmed bool `json:"confirmed"`

	Days crewVisitDays `json:"days"`
}

func triggerCrews(raw string) ([]triggerCrew, error) {
	if raw == "" {
		return nil, nil
	}
	var crews []triggerCrew
	if err := json.Unmarshal([]byte(raw), &crews); err != nil {
		return nil, fmt.Errorf("decode trigger crews: %w", err)
	}
	return crews, nil
}

func expectedBillingDay(entry triggeredMilestone, visits []triggerCrew, progress domain.TradeProgress) string {
	kind := entry.Trigger.Kind
	if kind == domain.BillingTriggerNone {
		kind = domain.InstallmentNamesTradeMoment(entry.Name)
		progress = tradeProgress(visits, func(trade string) bool { return domain.InstallmentNamesTrade(entry.Name, trade) })
	}
	on, _ := domain.BillingTriggerForecastOn(kind, progress, noForecastLimit)
	return on
}

func tradeProgress(crews []triggerCrew, counts func(trade string) bool) domain.TradeProgress {
	var progress domain.TradeProgress
	for _, crew := range crews {
		if !counts(crew.Trade) {
			continue
		}
		progress.Assignments++
		finishesOn := crew.Days.leavesOn
		if doneAt := parseTime(sql.NullString{String: crew.DoneAt, Valid: true}); doneAt != nil {
			finishesOn = dateString(taipeiDay(*doneAt))
			progress.Done++
			if crew.Confirmed {
				progress.Confirmed++
			}
			if progress.LastDoneAt == nil || doneAt.After(*progress.LastDoneAt) {
				progress.LastDoneAt = doneAt
			}
		}
		if progress.FirstStart == "" || crew.Days.entersOn < progress.FirstStart {
			progress.FirstStart = crew.Days.entersOn
		}
		progress.LastEnd = max(progress.LastEnd, finishesOn)
	}
	return progress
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

func (s *Store) openTriggeredMilestones(ctx context.Context) ([]triggeredMilestone, error) {
	return triggeredMilestones(ctx, s.db, s.today(),
		` AND NOT c.is_sample AND c.archived_at IS NULL AND m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0`)
}

func (s *Store) listBillingReady(ctx context.Context) ([]BillingReadyMilestone, error) {
	entries, err := s.openTriggeredMilestones(ctx)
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
			MetOn: entry.Trigger.MetOn, TriggerKind: entry.Trigger.Kind, Trade: entry.Trigger.Trade, settled: entry.Trigger.Settled,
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

type MilestoneTriggers map[int64]triggeredMilestone

func (s *Store) CaseMilestoneTriggers(ctx context.Context, caseID int64) (MilestoneTriggers, error) {
	return milestoneTriggers(ctx, s.db, s.today(), []int64{caseID})
}

func (shown *MilestoneTrigger) follows(current MilestoneTrigger) bool {
	return shown == nil || (shown.Kind == current.Kind && shown.Trade == current.Trade)
}

func (t MilestoneTriggers) AttachTo(milestones []PaymentMilestone) []PaymentMilestone {
	for i := range milestones {
		entry, ok := t[milestones[i].ID]
		if !ok || !milestones[i].Trigger.follows(entry.Trigger) {
			continue
		}
		milestones[i].planned = entry.planned()
		if entry.Trigger.Kind != domain.BillingTriggerNone {
			trigger := entry.Trigger
			milestones[i].Trigger = &trigger
		}
	}
	return milestones
}

func (s *Store) WithMilestoneTriggers(ctx context.Context, caseID int64, milestones []PaymentMilestone) ([]PaymentMilestone, error) {
	triggers, err := s.CaseMilestoneTriggers(ctx, caseID)
	if err != nil {
		return nil, err
	}
	return triggers.AttachTo(milestones), nil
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
	return scheduledTrades(ctx, s.db, caseID)
}

func scheduledTrades(ctx context.Context, q queryer, caseID int64) ([]string, error) {
	trades := []string{}
	seen := map[string]bool{}
	err := eachRow(ctx, q, "scheduled trades",
		`SELECT trade FROM crew_assignments WHERE case_id = ? GROUP BY trade ORDER BY MIN(starts_on), trade`, []any{caseID},
		func(row rowScanner) error {
			var trade string
			if err := row.Scan(&trade); err != nil {
				return err
			}
			if key := domain.TradeKey(trade); !seen[key] {
				seen[key] = true
				trades = append(trades, trade)
			}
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
	caseID, err := s.SetMilestoneTriggers(ctx, map[int64]MilestoneTriggerInput{id: input})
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

func (s *Store) SetMilestoneTriggers(ctx context.Context, inputs map[int64]MilestoneTriggerInput) (int64, error) {
	ids := slices.Sorted(maps.Keys(inputs))
	triggers := map[int64]MilestoneTriggerInput{}
	for _, id := range ids {
		trigger, err := inputs[id].normalized()
		if err != nil {
			return 0, err
		}
		triggers[id] = trigger
	}
	var caseID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		var err error
		if caseID, err = lockMilestonesForTriggers(ctx, tx, ids, triggers); err != nil {
			return err
		}
		if err := ensureTriggerTradesScheduled(ctx, tx, caseID, ids, triggers); err != nil {
			return err
		}
		for _, id := range ids {
			tx.later(`UPDATE payment_milestones SET trigger_kind = ?, trigger_trade = ? WHERE id = ?`, triggers[id].Kind, triggers[id].Trade, id)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	return caseID, err
}

func lockMilestonesForTriggers(ctx context.Context, tx *Tx, ids []int64, triggers map[int64]MilestoneTriggerInput) (int64, error) {
	var caseID int64
	found := 0
	err := eachRow(ctx, tx, "milestones to trigger",
		`SELECT id, case_id, kind, requested_at IS NOT NULL, retention_months FROM payment_milestones WHERE id = ANY(CAST(? AS BIGINT[])) ORDER BY id FOR UPDATE`, []any{ids},
		func(row rowScanner) error {
			var id, ownerCaseID int64
			var kind MilestoneKind
			var requested bool
			var retentionMonths int
			if err := row.Scan(&id, &ownerCaseID, &kind, &requested, &retentionMonths); err != nil {
				return err
			}
			if found++; found > 1 && ownerCaseID != caseID {
				return fmt.Errorf("%w: the milestones belong to different cases", ErrInvalid)
			}
			caseID = ownerCaseID
			switch {
			case kind != MilestoneConstruction:
				return fmt.Errorf("%w: only construction milestones can have a billing trigger", ErrInvalid)
			case requested:
				return fmt.Errorf("%w: billing trigger can only change before the milestone is requested", ErrWrongState)
			case retentionMonths > 0 && triggers[id].Kind != domain.BillingTriggerNone:
				return fmt.Errorf("%w: retention milestones follow their own billing rule", ErrInvalid)
			}
			return nil
		})
	if err != nil {
		return 0, err
	}
	if found < len(ids) {
		return 0, ErrNotFound
	}
	return caseID, nil
}

func ensureTriggerTradesScheduled(ctx context.Context, tx *Tx, caseID int64, ids []int64, triggers map[int64]MilestoneTriggerInput) error {
	if !slices.ContainsFunc(ids, func(id int64) bool { return triggers[id].Kind.NeedsTrade() }) {
		return nil
	}
	trades, err := scheduledTrades(ctx, tx, caseID)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if triggers[id].Kind.NeedsTrade() && !slices.ContainsFunc(trades, func(trade string) bool { return domain.SameTrade(trade, triggers[id].Trade) }) {
			return fmt.Errorf("%w: trade is not scheduled for this case", ErrInvalid)
		}
	}
	return nil
}
