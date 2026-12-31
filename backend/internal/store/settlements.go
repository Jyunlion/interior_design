package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SettlementRecord struct {
	ID          int64             `json:"id"`
	CaseID      int64             `json:"caseId"`
	Version     int64             `json:"version"`
	Settlement  domain.Settlement `json:"settlement"`
	IssuedAt    time.Time         `json:"issuedAt"`
	ConfirmedAt *time.Time        `json:"confirmedAt"`
	ConfirmedBy string            `json:"confirmedBy"`
	Signed      bool              `json:"signed"`
	Superseded  bool              `json:"superseded"`
	Changed     bool              `json:"changed"`
	ShareToken  string            `json:"shareToken"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`

	Refunds       []ClientRefund `json:"refunds"`
	RefundedTotal int64          `json:"refundedTotal"`

	Paid *domain.SettlementPaid `json:"paid,omitempty"`
}

type SettlementOverview struct {
	Ready   bool              `json:"ready"`
	Current domain.Settlement `json:"current"`
	Latest  *SettlementRecord `json:"latest"`

	Refunds        []ClientRefund        `json:"refunds"`
	DeletedRefunds []DeletedClientRefund `json:"deletedRefunds"`
	RefundedTotal  int64                 `json:"refundedTotal"`
	Refundable     int64                 `json:"refundable"`
	InvoiceNumbers []string              `json:"invoiceNumbers"`
	Uncovered      int64                 `json:"uncovered"`
}

var settlementColumns = `id, case_id, version, snapshot, issued_at, confirmed_at, confirmed_by, ` + signedExpr(SignSettlement, "settlements") +
	`, EXISTS (SELECT 1 FROM settlements newer WHERE newer.case_id = settlements.case_id AND newer.version > settlements.version), last_reminded_at, remind_count`

func computeSettlement(ctx context.Context, q queryer, caseID int64) (computedSettlement, error) {
	computed, err := computeSettlements(ctx, q, []int64{caseID})
	return computed[caseID], err
}

type computedSettlement struct {
	settlement domain.Settlement
	ready      bool
	refunded   int64
}

func (c computedSettlement) afterRefunds() domain.Settlement {
	return c.settlement.AfterRefunds(c.refunded)
}

type settlementInputs struct {
	quote      *domain.SettlementQuote
	changes    []domain.SettlementChange
	milestones []domain.SettlementPayment
	designFees []domain.SettlementPayment
	requests   []domain.SettlementPayment
	advances   []domain.SettlementAdvance
	refunds    []ClientRefund
}

func computeSettlements(ctx context.Context, q queryer, caseIDs []int64) (map[int64]computedSettlement, error) {
	inputs, err := loadSettlementInputs(ctx, q, caseIDs)
	if err != nil {
		return nil, err
	}
	return settleInputs(inputs), nil
}

func (s *Store) currentSettlements(ctx context.Context, caseIDs []int64) (map[int64]computedSettlement, error) {
	inputs := emptySettlementInputs(caseIDs)
	steps := make([]func(context.Context) error, len(settlementLoaders))
	for i, load := range settlementLoaders {
		steps[i] = func(ctx context.Context) error { return load(ctx, s.db, caseIDs, inputs) }
	}
	if err := s.concurrently(ctx, steps...); err != nil {
		return nil, err
	}
	return settleInputs(inputs), nil
}

func settleInputs(inputs map[int64]*settlementInputs) map[int64]computedSettlement {
	computed := make(map[int64]computedSettlement, len(inputs))
	for id, in := range inputs {
		if in.quote == nil {
			computed[id] = computedSettlement{settlement: domain.NewSettlement(domain.SettlementQuote{}, nil, nil, nil)}
			continue
		}
		computed[id] = computedSettlement{settlement: in.settlement(), ready: true, refunded: sumRefunds(in.refunds)}
	}
	return computed
}

var settlementLoaders = []func(context.Context, queryer, []int64, map[int64]*settlementInputs) error{settlementContracts, settlementPayments}

func emptySettlementInputs(caseIDs []int64) map[int64]*settlementInputs {
	inputs := make(map[int64]*settlementInputs, len(caseIDs))
	for _, id := range caseIDs {
		inputs[id] = &settlementInputs{}
	}
	return inputs
}

func loadSettlementInputs(ctx context.Context, q queryer, caseIDs []int64) (map[int64]*settlementInputs, error) {
	inputs := emptySettlementInputs(caseIDs)
	for _, load := range settlementLoaders {
		if err := load(ctx, q, caseIDs, inputs); err != nil {
			return nil, err
		}
	}
	return inputs, nil
}

func (in *settlementInputs) settlement() domain.Settlement {
	quote := domain.SettlementQuote{}
	if in.quote != nil {
		quote = *in.quote
	}
	return domain.NewSettlement(quote, in.changes, in.milestones, in.designFees).WithAdvances(in.advances, in.requests)
}

func (s *Store) PaymentTotals(ctx context.Context, caseID int64) (domain.Settlement, bool, []ClientRefund, error) {
	inputs, err := loadSettlementInputs(ctx, s.db, []int64{caseID})
	if err != nil {
		return domain.Settlement{}, false, nil, err
	}
	in := inputs[caseID]
	if in.quote == nil || in.refunds == nil {
		in.refunds = []ClientRefund{}
	}
	return in.settlement(), in.quote != nil, in.refunds, nil
}

func settlementPayments(ctx context.Context, q queryer, caseIDs []int64, inputs map[int64]*settlementInputs) error {
	return eachRow(ctx, q, "settlement payments",
		`SELECT m.case_id, m.kind, m.name, m.amount, m.paid_amount,
		   COALESCE(m.paid_at, (SELECT MAX(p.paid_at) FROM milestone_payments p WHERE p.milestone_id = m.id)), m.receipt_no, m.retention_months, m.waived_amount
		 FROM payment_milestones m WHERE m.case_id = ANY(?) ORDER BY m.case_id, m.position, m.id`,
		[]any{caseIDs},
		func(row rowScanner) error {
			var caseID int64
			var payment domain.SettlementPayment
			var kind MilestoneKind
			var paidAt sql.NullString
			if err := row.Scan(&caseID, &kind, &payment.Name, &payment.Amount, &payment.PaidAmount, &paidAt, &payment.ReceiptNo, &payment.RetentionMonths, &payment.WaivedAmount); err != nil {
				return err
			}
			payment.PaidOn = taipeiDate(parseTime(paidAt))
			in := inputs[caseID]
			switch kind {
			case MilestoneDesign:
				payment.RetentionMonths = 0
				in.designFees = append(in.designFees, payment)
			case MilestoneAdvance:
				in.requests = append(in.requests, payment)
			default:
				in.milestones = append(in.milestones, payment)
			}
			return nil
		})
}

func taipeiDate(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.In(domain.Taipei).Format(time.DateOnly)
}

func settlementJSON(settlement domain.Settlement) (string, error) {
	encoded, err := json.Marshal(settlement)
	if err != nil {
		return "", fmt.Errorf("encode settlement: %w", err)
	}
	return string(encoded), nil
}

func decodeSettlement(snapshot string) (domain.Settlement, error) {
	var settlement domain.Settlement
	if err := json.Unmarshal([]byte(snapshot), &settlement); err != nil {
		return domain.Settlement{}, fmt.Errorf("decode settlement: %w", err)
	}
	return settlement.Normalized(), nil
}

func sameSettlement(snapshot string, current domain.Settlement) (bool, error) {
	stored, err := decodeSettlement(snapshot)
	if err != nil {
		return false, err
	}
	a, err := settlementJSON(stored)
	if err != nil {
		return false, err
	}
	b, err := settlementJSON(current)
	if err != nil {
		return false, err
	}
	return a == b, nil
}

func stillStands(snapshot string, confirmed bool, current computedSettlement) (bool, error) {
	if !confirmed {
		return sameSettlement(snapshot, current.settlement)
	}
	signed, err := decodeSettlement(snapshot)
	if err != nil {
		return false, err
	}
	return signed.StillHolds(current.settlement, current.refunded), nil
}

func (s *Store) latestSettlementID(ctx context.Context, caseID int64) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE((SELECT id FROM settlements WHERE case_id = ? ORDER BY version DESC LIMIT 1), 0)`, caseID).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("find latest settlement: %w", err)
	}
	return id, nil
}

func (s *Store) SignedSettlementDue(ctx context.Context, caseID int64) (int64, error) {
	current, err := computeSettlement(ctx, s.db, caseID)
	if err != nil {
		return 0, err
	}
	signed, err := signedSettlementStands(ctx, s.db, caseID, current)
	if err != nil || !signed {
		return 0, err
	}
	return max(current.afterRefunds().DueNow, 0), nil
}

func signedSettlementStands(ctx context.Context, q scopeQueryer, caseID int64, current computedSettlement) (bool, error) {
	var snapshot string
	var confirmed bool
	err := q.QueryRowContext(ctx, `SELECT snapshot, confirmed_at IS NOT NULL FROM settlements WHERE case_id = ? ORDER BY version DESC LIMIT 1`, caseID).Scan(&snapshot, &confirmed)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !confirmed) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("find signed settlement: %w", err)
	}
	signed, err := decodeSettlement(snapshot)
	return err == nil && signed.StillHolds(current.settlement, current.refunded), err
}

const restName = "尾款"

func (s *Store) AddSettlementRest(ctx context.Context, caseID int64) (PaymentMilestone, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		inputs, err := loadSettlementInputs(ctx, tx, []int64{caseID})
		if err != nil {
			return err
		}
		current, milestones := settleInputs(inputs)[caseID], inputs[caseID].milestones
		signed, err := signedSettlementStands(ctx, tx, caseID, current)
		if err != nil {
			return err
		}
		rest := current.settlement.Uncovered(milestones, current.refunded)
		if !signed || rest == 0 {
			return fmt.Errorf("%w: the installments already cover the signed settlement", ErrWrongState)
		}
		err = tx.QueryRowContext(ctx,
			`INSERT INTO payment_milestones (case_id, position, name, amount)
			 VALUES (?, (SELECT COALESCE(MAX(position), -1) + 1 FROM payment_milestones WHERE case_id = ? AND kind = ?), ?, ?) RETURNING id`,
			caseID, caseID, MilestoneConstruction, freeRestName(milestones), rest).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert rest of settlement: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func freeRestName(milestones []domain.SettlementPayment) string {
	name := restName
	for number := 2; slices.ContainsFunc(milestones, func(milestone domain.SettlementPayment) bool { return milestone.Name == name }); number++ {
		name = fmt.Sprintf("%s %d", restName, number)
	}
	return name
}

func (s *Store) Settlement(ctx context.Context, caseID int64) (SettlementOverview, error) {
	var overview SettlementOverview
	var refunds byCase[ClientRefund]
	var latestID int64
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			inputs, err := loadSettlementInputs(ctx, s.db, []int64{caseID})
			if err != nil {
				return err
			}
			computed := settleInputs(inputs)[caseID]
			overview.Current, overview.Ready = computed.settlement, computed.ready
			overview.Uncovered = computed.settlement.Uncovered(inputs[caseID].milestones, computed.refunded)
			return nil
		},
		s.caseExists(caseID),
		readInto(&refunds, func(ctx context.Context) (byCase[ClientRefund], error) {
			return s.listClientRefunds(ctx, oneCase(caseID))
		}),
		readOf(&overview.DeletedRefunds, caseID, s.deletedClientRefunds),
		readOf(&overview.InvoiceNumbers, caseID, s.caseInvoiceNumbers),
		readOf(&latestID, caseID, s.latestSettlementID))
	if err != nil {
		return SettlementOverview{}, err
	}
	overview.Refunds = refunds.of(caseID)
	overview.RefundedTotal = sumRefunds(overview.Refunds)
	if overview.Ready {
		overview.Refundable = domain.RefundableAmount(overview.Current.Balance, overview.RefundedTotal)
	}
	if latestID == 0 {
		return overview, nil
	}
	latest, err := s.GetSettlement(ctx, latestID)
	if err != nil {
		return SettlementOverview{}, err
	}
	overview.Latest = &latest
	return overview, nil
}

func (s *Store) GetSettlement(ctx context.Context, id int64) (SettlementRecord, error) {
	var record SettlementRecord
	var snapshot, issuedAt string
	var confirmedAt, remindedAt sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT `+settlementColumns+` FROM settlements WHERE id = ?`, id).
		Scan(&record.ID, &record.CaseID, &record.Version, &snapshot, &issuedAt, &confirmedAt, &record.ConfirmedBy, &record.Signed, &record.Superseded, &remindedAt, &record.RemindCount)
	if err != nil {
		return SettlementRecord{}, notFoundIfNoRows(err)
	}
	record.IssuedAt = mustParseTime(issuedAt)
	record.ConfirmedAt = parseTime(confirmedAt)
	record.LastRemindedAt = parseTime(remindedAt)
	if record.Settlement, err = decodeSettlement(snapshot); err != nil {
		return SettlementRecord{}, err
	}
	var current computedSettlement
	var refunds byCase[ClientRefund]
	err = s.togetherUnlessBesideOthers(ctx,
		func(ctx context.Context) (err error) {
			current, err = computeSettlement(ctx, s.db, record.CaseID)
			return err
		},
		readInto(&refunds, func(ctx context.Context) (byCase[ClientRefund], error) {
			return s.listClientRefunds(ctx, oneCase(record.CaseID))
		}),
		func(ctx context.Context) error {
			record.ShareToken = activeShareToken(ctx, s.db, ShareSettlement, id)
			return nil
		})
	if err != nil {
		return SettlementRecord{}, err
	}
	stands, err := stillStands(snapshot, record.ConfirmedAt != nil, current)
	if err != nil {
		return SettlementRecord{}, err
	}
	record.Changed = !stands
	record.Refunds = refunds.of(record.CaseID)
	record.RefundedTotal = sumRefunds(record.Refunds)
	if !record.Superseded {
		record.Paid = record.Settlement.PaidSince(current.settlement, record.RefundedTotal)
	}
	return record, nil
}

type latestSettlement struct {
	id        int64
	version   int64
	snapshot  string
	confirmed bool
}

func findLatestSettlement(ctx context.Context, tx *Tx, caseID int64) (*latestSettlement, error) {
	var latest latestSettlement
	err := tx.QueryRowContext(ctx,
		`SELECT id, version, snapshot, confirmed_at IS NOT NULL FROM settlements WHERE case_id = ? ORDER BY version DESC LIMIT 1 FOR UPDATE`, caseID).
		Scan(&latest.id, &latest.version, &latest.snapshot, &latest.confirmed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find latest settlement: %w", err)
	}
	return &latest, nil
}

func (s *Store) IssueSettlement(ctx context.Context, caseID int64, leaveOutReported bool) (SettlementRecord, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		current, err := computeSettlement(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if !current.ready {
			return fmt.Errorf("%w: settlement needs a confirmed quote", ErrWrongState)
		}
		if !leaveOutReported {
			if err := reportsConfirmed(ctx, tx, caseID); err != nil {
				return err
			}
		}
		snapshot, err := settlementJSON(current.settlement)
		if err != nil {
			return err
		}
		now := s.timestamp()
		id, err = issueSettlementVersion(ctx, tx, caseID, snapshot, current, now)
		if err != nil {
			return err
		}
		_, err = ensureShareLink(ctx, tx, caseID, ShareSettlement, id, now)
		return err
	})
	if err != nil {
		return SettlementRecord{}, err
	}
	return s.GetSettlement(ctx, id)
}

func reportsConfirmed(ctx context.Context, tx *Tx, caseID int64) error {
	targets, err := settlementTargets(ctx, tx, caseID)
	if err != nil {
		return err
	}
	for _, target := range targets {
		if target.pending > 0 {
			return fmt.Errorf("%w: a reported transfer is not confirmed yet", ErrWrongState)
		}
	}
	return nil
}

func issueSettlementVersion(ctx context.Context, tx *Tx, caseID int64, snapshot string, current computedSettlement, now string) (int64, error) {
	latest, err := findLatestSettlement(ctx, tx, caseID)
	if err != nil {
		return 0, err
	}
	version := int64(1)
	if latest != nil {
		stands, err := stillStands(latest.snapshot, latest.confirmed, current)
		if err != nil {
			return 0, err
		}
		if stands {
			return latest.id, nil
		}
		if !latest.confirmed {
			_, err := tx.ExecContext(ctx, `UPDATE settlements SET snapshot = ?, issued_at = ?, last_reminded_at = NULL, remind_count = 0 WHERE id = ?`, snapshot, now, latest.id)
			if err != nil {
				return 0, fmt.Errorf("refresh settlement: %w", err)
			}
			return latest.id, nil
		}
		version = latest.version + 1
	}
	var id int64
	err = tx.QueryRowContext(ctx,
		`INSERT INTO settlements (case_id, version, snapshot, issued_at) VALUES (?, ?, ?, ?) RETURNING id`, caseID, version, snapshot, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert settlement: %w", err)
	}
	return id, nil
}

func (s *Store) ConfirmSettlement(ctx context.Context, id int64, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if err := validateSignature(by.Signature); err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var snapshot string
		var confirmed bool
		err := tx.QueryRowContext(ctx, `SELECT case_id, snapshot, confirmed_at IS NOT NULL FROM settlements WHERE id = ? FOR UPDATE`, id).
			Scan(&caseID, &snapshot, &confirmed)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if confirmed {
			return fmt.Errorf("%w: settlement is already confirmed", ErrWrongState)
		}
		current, err := computeSettlement(ctx, tx, caseID)
		if err != nil {
			return err
		}
		same, err := sameSettlement(snapshot, current.settlement)
		if err != nil {
			return err
		}
		if !same {
			return fmt.Errorf("%w: settlement has changed since it was sent", ErrWrongState)
		}
		if err := ensureLinkSeen(ctx, tx, ShareSettlement, id, by.Seen); err != nil {
			return err
		}
		now := s.timestamp()
		_, err = tx.ExecContext(ctx,
			`UPDATE settlements SET confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ?, last_reminded_at = NULL, remind_count = 0 WHERE id = ?`,
			now, name, by.IP, by.UserAgent, id)
		if err != nil {
			return fmt.Errorf("confirm settlement: %w", err)
		}
		if err := saveSignature(ctx, tx, SignSettlement, id, caseID, by.Signature, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}
