package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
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
}

var settlementColumns = `id, case_id, version, snapshot, issued_at, confirmed_at, confirmed_by, ` + signedExpr(SignSettlement, "settlements") +
	`, EXISTS (SELECT 1 FROM settlements newer WHERE newer.case_id = settlements.case_id AND newer.version > settlements.version), last_reminded_at, remind_count`

func computeSettlement(ctx context.Context, q queryer, caseID int64) (domain.Settlement, bool, error) {
	computed, err := computeSettlements(ctx, q, []int64{caseID})
	if err != nil {
		return domain.Settlement{}, false, err
	}
	one := computed[caseID]
	return one.settlement, one.ready, nil
}

type computedSettlement struct {
	settlement domain.Settlement
	ready      bool
}

type settlementInputs struct {
	quote      *domain.SettlementQuote
	changes    []domain.SettlementChange
	milestones []domain.SettlementPayment
	designFees []domain.SettlementPayment
	requests   []domain.SettlementPayment
	advances   []domain.SettlementAdvance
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
		computed[id] = computedSettlement{settlement: in.settlement(), ready: true}
	}
	return computed
}

var settlementLoaders = []func(context.Context, queryer, []int64, map[int64]*settlementInputs) error{settlementQuotes, settlementChanges, settlementPayments, settlementAdvances}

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
	inputs := map[int64]*settlementInputs{caseID: {}}
	in := inputs[caseID]
	refunds, err := s.settlementQuoteWithRefunds(ctx, caseID, in)
	if err != nil {
		return domain.Settlement{}, false, nil, err
	}
	for _, load := range []func(context.Context, queryer, []int64, map[int64]*settlementInputs) error{settlementChanges, settlementPayments, settlementAdvances} {
		if err := load(ctx, s.db, []int64{caseID}, inputs); err != nil {
			return domain.Settlement{}, false, nil, err
		}
	}
	return in.settlement(), in.quote != nil, refunds, nil
}

func settlementQuotes(ctx context.Context, q queryer, caseIDs []int64, inputs map[int64]*settlementInputs) error {
	return eachRow(ctx, q, "settlement quotes",
		`SELECT DISTINCT ON (case_id) case_id, version, total, discount, tax FROM quotes WHERE case_id = ANY(?) AND status = ? ORDER BY case_id, version DESC`,
		[]any{caseIDs, QuoteConfirmed},
		func(row rowScanner) error {
			var caseID int64
			var quote domain.SettlementQuote
			if err := row.Scan(&caseID, &quote.Version, &quote.Total, &quote.Discount, &quote.Tax); err != nil {
				return err
			}
			quote.Subtotal = quote.Total + quote.Discount - quote.Tax
			inputs[caseID].quote = &quote
			return nil
		})
}

func settlementChanges(ctx context.Context, q queryer, caseIDs []int64, inputs map[int64]*settlementInputs) error {
	return eachRow(ctx, q, "settlement changes",
		`SELECT case_id, number, title, total, decided_at FROM change_orders WHERE case_id = ANY(?) AND status = ? ORDER BY case_id, number`,
		[]any{caseIDs, ChangeOrderApproved},
		func(row rowScanner) error {
			var caseID int64
			var change domain.SettlementChange
			var decidedAt sql.NullString
			if err := row.Scan(&caseID, &change.Number, &change.Title, &change.Total, &decidedAt); err != nil {
				return err
			}
			change.DecidedOn = taipeiDate(parseTime(decidedAt))
			inputs[caseID].changes = append(inputs[caseID].changes, change)
			return nil
		})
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

func (s *Store) Settlement(ctx context.Context, caseID int64) (SettlementOverview, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return SettlementOverview{}, err
	}
	current, ready, err := computeSettlement(ctx, s.db, caseID)
	if err != nil {
		return SettlementOverview{}, err
	}
	overview := SettlementOverview{Ready: ready, Current: current}
	refunds, err := s.listClientRefunds(ctx, oneCase(caseID))
	if err != nil {
		return SettlementOverview{}, err
	}
	overview.Refunds = refunds.of(caseID)
	overview.RefundedTotal = sumRefunds(overview.Refunds)
	if ready {
		overview.Refundable = domain.RefundableAmount(current.Balance, overview.RefundedTotal)
	}
	if overview.DeletedRefunds, err = s.deletedClientRefunds(ctx, caseID); err != nil {
		return SettlementOverview{}, err
	}
	if overview.InvoiceNumbers, err = s.caseInvoiceNumbers(ctx, caseID); err != nil {
		return SettlementOverview{}, err
	}
	var latestID int64
	err = s.db.QueryRowContext(ctx, `SELECT id FROM settlements WHERE case_id = ? ORDER BY version DESC LIMIT 1`, caseID).Scan(&latestID)
	if errors.Is(err, sql.ErrNoRows) {
		return overview, nil
	}
	if err != nil {
		return SettlementOverview{}, fmt.Errorf("find latest settlement: %w", err)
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
	current, _, err := computeSettlement(ctx, s.db, record.CaseID)
	if err != nil {
		return SettlementRecord{}, err
	}
	same, err := sameSettlement(snapshot, current)
	if err != nil {
		return SettlementRecord{}, err
	}
	record.Changed = !same
	record.ShareToken = activeShareToken(ctx, s.db, ShareSettlement, id)
	refunds, err := s.listClientRefunds(ctx, oneCase(record.CaseID))
	if err != nil {
		return SettlementRecord{}, err
	}
	record.Refunds = refunds.of(record.CaseID)
	record.RefundedTotal = sumRefunds(record.Refunds)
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

func (s *Store) IssueSettlement(ctx context.Context, caseID int64) (SettlementRecord, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		current, ready, err := computeSettlement(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if !ready {
			return fmt.Errorf("%w: settlement needs a confirmed quote", ErrWrongState)
		}
		snapshot, err := settlementJSON(current)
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

func issueSettlementVersion(ctx context.Context, tx *Tx, caseID int64, snapshot string, current domain.Settlement, now string) (int64, error) {
	latest, err := findLatestSettlement(ctx, tx, caseID)
	if err != nil {
		return 0, err
	}
	version := int64(1)
	if latest != nil {
		same, err := sameSettlement(latest.snapshot, current)
		if err != nil {
			return 0, err
		}
		if same {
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
	name := strings.TrimSpace(by.Name)
	if name == "" {
		return fmt.Errorf("%w: name is required", ErrInvalid)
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
		current, _, err := computeSettlement(ctx, tx, caseID)
		if err != nil {
			return err
		}
		same, err := sameSettlement(snapshot, current)
		if err != nil {
			return err
		}
		if !same {
			return fmt.Errorf("%w: settlement has changed since it was sent", ErrWrongState)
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
