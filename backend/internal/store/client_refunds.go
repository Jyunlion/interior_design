package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const ClientRefundItem = "退還溢收"

const (
	maxClientRefundNoteRunes   = 200
	maxClientRefundReasonRunes = 100
)

type ClientRefundInput struct {
	RefundedOn   string        `json:"refundedOn"`
	Amount       int64         `json:"amount"`
	Method       PaymentMethod `json:"method"`
	Note         string        `json:"note"`
	AccountLast5 string        `json:"accountLast5"`
}

type ClientRefundDeleteInput struct {
	Reason string `json:"reason"`
}

type ClientRefund struct {
	ID           int64         `json:"id"`
	CaseID       int64         `json:"caseId"`
	RefundedOn   string        `json:"refundedOn"`
	Amount       int64         `json:"amount"`
	Method       PaymentMethod `json:"method"`
	Note         string        `json:"note"`
	AccountLast5 string        `json:"accountLast5"`
	CreatedAt    time.Time     `json:"createdAt"`

	CreditNoteNo      string `json:"creditNoteNo"`
	OriginalInvoiceNo string `json:"originalInvoiceNo"`
}

type ClientRefundInvoiceInput struct {
	CreditNoteNo      string `json:"creditNoteNo"`
	OriginalInvoiceNo string `json:"originalInvoiceNo"`
}

func (r ClientRefund) ForClient() ClientRefund {
	r.Note = ""
	r.CreditNoteNo = ""
	r.OriginalInvoiceNo = ""
	return r
}

type DeletedClientRefund struct {
	ID           int64         `json:"id"`
	RefundID     int64         `json:"refundId"`
	RefundedOn   string        `json:"refundedOn"`
	Amount       int64         `json:"amount"`
	Method       PaymentMethod `json:"method"`
	Note         string        `json:"note"`
	AccountLast5 string        `json:"accountLast5"`
	Reason       string        `json:"reason"`
	DeletedAt    time.Time     `json:"deletedAt"`

	CreditNoteNo      string `json:"creditNoteNo"`
	OriginalInvoiceNo string `json:"originalInvoiceNo"`
}

type OpenOverpayment struct {
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Amount   int64  `json:"amount"`
	Archived bool   `json:"archived,omitempty"`
}

type OpenOverpayments struct {
	Total int64             `json:"total"`
	Items []OpenOverpayment `json:"items"`
}

type refundMove struct {
	id         int64
	caseID     int64
	caseName   string
	clientName string
	refundedOn string
	amount     int64
	method     PaymentMethod
	note       string
	invoiced   bool

	creditNoteNo      string
	originalInvoiceNo string
}

func refundMethodValid(method PaymentMethod) bool {
	switch method {
	case PaymentMethodTransfer, PaymentMethodCash, PaymentMethodOther:
		return true
	}
	return false
}

func (input ClientRefundInput) normalized(today string) (ClientRefundInput, error) {
	input.RefundedOn = strings.TrimSpace(input.RefundedOn)
	input.Note = strings.TrimSpace(input.Note)
	input.AccountLast5 = strings.TrimSpace(input.AccountLast5)
	if input.Amount <= 0 {
		return input, fmt.Errorf("%w: refund amount must be positive", ErrInvalid)
	}
	if _, err := time.Parse(time.DateOnly, input.RefundedOn); err != nil {
		return input, fmt.Errorf("%w: refund date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.RefundedOn > today {
		return input, fmt.Errorf("%w: refund date must not be in the future", ErrInvalid)
	}
	if !refundMethodValid(input.Method) {
		return input, fmt.Errorf("%w: refund method must be transfer, cash or other", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxClientRefundNoteRunes {
		return input, fmt.Errorf("%w: refund note is too long", ErrInvalid)
	}
	if input.AccountLast5 != "" && input.Method != PaymentMethodTransfer {
		return input, fmt.Errorf("%w: account last five digits only apply to transfers", ErrInvalid)
	}
	if input.AccountLast5 != "" && !accountLast5Pattern.MatchString(input.AccountLast5) {
		return input, fmt.Errorf("%w: account last five digits must be exactly 5 digits", ErrInvalid)
	}
	return input, nil
}

var accountLast5Pattern = regexp.MustCompile(`^[0-9]{5}$`)

const clientRefundColumns = `id, case_id, refunded_on, amount, method, note, account_last5, created_at, credit_note_no, original_invoice_no`

func scanClientRefund(row rowScanner) (ClientRefund, error) {
	var refund ClientRefund
	var createdAt string
	if err := row.Scan(&refund.ID, &refund.CaseID, &refund.RefundedOn, &refund.Amount, &refund.Method, &refund.Note, &refund.AccountLast5, &createdAt, &refund.CreditNoteNo, &refund.OriginalInvoiceNo); err != nil {
		return ClientRefund{}, err
	}
	refund.CreatedAt = mustParseTime(createdAt)
	return refund, nil
}

func (s *Store) CreateClientRefund(ctx context.Context, caseID int64, input ClientRefundInput) (ClientRefund, error) {
	input, err := input.normalized(s.today())
	if err != nil {
		return ClientRefund{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		refundable, err := caseRefundable(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if refundable == 0 {
			return fmt.Errorf("%w: case has no overpayment to refund", ErrWrongState)
		}
		if input.Amount > refundable {
			return fmt.Errorf("%w: refund exceeds the overpaid amount %d", ErrWrongState, refundable)
		}
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO client_refunds (case_id, refunded_on, amount, method, note, account_last5, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.RefundedOn, input.Amount, input.Method, input.Note, input.AccountLast5, now).Scan(&id); err != nil {
			return fmt.Errorf("insert client refund: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ClientRefund{}, err
	}
	refund, err := scanClientRefund(s.db.QueryRowContext(ctx, `SELECT `+clientRefundColumns+` FROM client_refunds WHERE id = ?`, id))
	if err != nil {
		return ClientRefund{}, notFoundIfNoRows(err)
	}
	return refund, nil
}

func (s *Store) UpdateClientRefundInvoice(ctx context.Context, id int64, input ClientRefundInvoiceInput) (ClientRefund, error) {
	input.CreditNoteNo = strings.TrimSpace(input.CreditNoteNo)
	if utf8.RuneCountInString(input.CreditNoteNo) > maxReceiptNoRunes {
		return ClientRefund{}, fmt.Errorf("%w: credit note number is too long", ErrInvalid)
	}
	originalInvoiceNo, err := normalizeReceiptNo(input.OriginalInvoiceNo)
	if err != nil {
		return ClientRefund{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		if err := tx.QueryRowContext(ctx, `SELECT case_id FROM client_refunds WHERE id = ? FOR UPDATE`, id).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE client_refunds SET credit_note_no = ?, original_invoice_no = ? WHERE id = ?`, input.CreditNoteNo, originalInvoiceNo, id); err != nil {
			return fmt.Errorf("update client refund invoice numbers: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return ClientRefund{}, err
	}
	refund, err := scanClientRefund(s.db.QueryRowContext(ctx, `SELECT `+clientRefundColumns+` FROM client_refunds WHERE id = ?`, id))
	if err != nil {
		return ClientRefund{}, notFoundIfNoRows(err)
	}
	return refund, nil
}

func caseRefundable(ctx context.Context, q queryer, caseID int64) (int64, error) {
	current, ready, err := computeSettlement(ctx, q, caseID)
	if err != nil {
		return 0, err
	}
	if !ready {
		return 0, fmt.Errorf("%w: refunds need a confirmed quote", ErrWrongState)
	}
	totals, err := refundTotals(ctx, q, []int64{caseID})
	if err != nil {
		return 0, err
	}
	return domain.RefundableAmount(current.Balance, totals[caseID]), nil
}

func (s *Store) DeleteClientRefund(ctx context.Context, id int64, input ClientRefundDeleteInput) error {
	reason := strings.TrimSpace(input.Reason)
	if utf8.RuneCountInString(reason) > maxClientRefundReasonRunes {
		return fmt.Errorf("%w: delete reason is too long", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		refund, err := scanClientRefund(tx.QueryRowContext(ctx, `SELECT `+clientRefundColumns+` FROM client_refunds WHERE id = ? FOR UPDATE`, id))
		if err != nil {
			return notFoundIfNoRows(err)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO deleted_client_refunds (case_id, refund_id, refunded_on, amount, method, note, account_last5, recorded_at, reason, deleted_at, credit_note_no, original_invoice_no)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			refund.CaseID, refund.ID, refund.RefundedOn, refund.Amount, refund.Method, refund.Note, refund.AccountLast5, formatTime(refund.CreatedAt), reason, now, refund.CreditNoteNo, refund.OriginalInvoiceNo); err != nil {
			return fmt.Errorf("keep deleted client refund: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM client_refunds WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete client refund: %w", err)
		}
		return touchCase(ctx, tx, refund.CaseID, now)
	})
}

func listClientRefunds(ctx context.Context, q queryer, scope caseScope) (byCase[ClientRefund], error) {
	where, args := scope.filter("case_id")
	refunds := byCase[ClientRefund]{}
	err := eachRow(ctx, q, "client refunds",
		`SELECT `+clientRefundColumns+` FROM client_refunds WHERE `+where+` ORDER BY refunded_on, id`, args,
		func(row rowScanner) error {
			refund, err := scanClientRefund(row)
			if err == nil {
				refunds.add(refund.CaseID, refund)
			}
			return err
		})
	return refunds, err
}

func (s *Store) listClientRefunds(ctx context.Context, scope caseScope) (byCase[ClientRefund], error) {
	return listClientRefunds(ctx, s.db, scope)
}

func (s *Store) settlementQuoteWithRefunds(ctx context.Context, caseID int64, in *settlementInputs) ([]ClientRefund, error) {
	var quote domain.SettlementQuote
	var refundsJSON string
	err := s.db.QueryRowContext(ctx,
		`SELECT version, total, discount, tax,
		   COALESCE((SELECT CAST(json_agg(json_build_object('refundedOn', r.refunded_on, 'amount', r.amount, 'method', r.method, 'accountLast5', r.account_last5)
		     ORDER BY r.refunded_on, r.id) AS TEXT) FROM client_refunds r WHERE r.case_id = quotes.case_id), '[]')
		 FROM quotes WHERE case_id = ? AND status = ? ORDER BY version DESC LIMIT 1`, caseID, QuoteConfirmed).
		Scan(&quote.Version, &quote.Total, &quote.Discount, &quote.Tax, &refundsJSON)
	if errors.Is(err, sql.ErrNoRows) {
		return []ClientRefund{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("settlement quote with refunds: %w", err)
	}
	quote.Subtotal = quote.Total + quote.Discount - quote.Tax
	in.quote = &quote
	refunds := []ClientRefund{}
	if err := json.Unmarshal([]byte(refundsJSON), &refunds); err != nil {
		return nil, fmt.Errorf("decode client refunds: %w", err)
	}
	return refunds, nil
}

func (s *Store) deletedClientRefunds(ctx context.Context, caseID int64) ([]DeletedClientRefund, error) {
	deleted := []DeletedClientRefund{}
	err := eachRow(ctx, s.db, "deleted client refunds",
		`SELECT id, refund_id, refunded_on, amount, method, note, account_last5, reason, deleted_at, credit_note_no, original_invoice_no FROM deleted_client_refunds WHERE case_id = ? ORDER BY deleted_at, id`,
		[]any{caseID},
		func(row rowScanner) error {
			var refund DeletedClientRefund
			var deletedAt string
			if err := row.Scan(&refund.ID, &refund.RefundID, &refund.RefundedOn, &refund.Amount, &refund.Method, &refund.Note, &refund.AccountLast5, &refund.Reason, &deletedAt, &refund.CreditNoteNo, &refund.OriginalInvoiceNo); err != nil {
				return err
			}
			refund.DeletedAt = mustParseTime(deletedAt)
			deleted = append(deleted, refund)
			return nil
		})
	return deleted, err
}

func refundTotals(ctx context.Context, q queryer, caseIDs []int64) (map[int64]int64, error) {
	totals := map[int64]int64{}
	err := eachRow(ctx, q, "client refund totals",
		`SELECT case_id, SUM(amount) FROM client_refunds WHERE case_id = ANY(?) GROUP BY case_id`, []any{caseIDs},
		func(row rowScanner) error {
			var caseID, total int64
			if err := row.Scan(&caseID, &total); err != nil {
				return err
			}
			totals[caseID] = total
			return nil
		})
	return totals, err
}

func sumRefunds(refunds []ClientRefund) int64 {
	var total int64
	for _, refund := range refunds {
		total += refund.Amount
	}
	return total
}

const refundedTotalColumn = `
	COALESCE((SELECT SUM(amount) FROM client_refunds r WHERE r.case_id = cases.id), 0)`

func (s *Store) refundableAmounts(ctx context.Context, refunded map[int64]int64) (map[int64]int64, error) {
	ids := make([]int64, 0, len(refunded))
	for id := range refunded {
		ids = append(ids, id)
	}
	computed, err := s.currentSettlements(ctx, ids)
	if err != nil {
		return nil, err
	}
	refundable := make(map[int64]int64, len(ids))
	for _, id := range ids {
		if one := computed[id]; one.ready {
			refundable[id] = domain.RefundableAmount(one.settlement.Balance, refunded[id])
		}
	}
	return refundable, nil
}

func (s *Store) OpenOverpayments(ctx context.Context) (OpenOverpayments, error) {
	items, err := s.openOverpayments(ctx, false)
	if err != nil {
		return OpenOverpayments{}, err
	}
	open := OpenOverpayments{Items: items}
	for _, item := range items {
		open.Total += item.Amount
	}
	return open, nil
}

func (s *Store) openOverpayments(ctx context.Context, activeOnly bool) ([]OpenOverpayment, error) {
	var ids []int64
	names := map[int64]string{}
	archived := map[int64]bool{}
	refunded := map[int64]int64{}
	err := eachRow(ctx, s.db, "overpayment cases",
		`SELECT id, name, archived_at IS NOT NULL,`+refundedTotalColumn+` FROM cases WHERE (NOT ? OR archived_at IS NULL) ORDER BY id`, []any{activeOnly},
		func(row rowScanner) error {
			var id, total int64
			var name string
			var isArchived bool
			if err := row.Scan(&id, &name, &isArchived, &total); err != nil {
				return err
			}
			ids = append(ids, id)
			names[id] = name
			archived[id] = isArchived
			refunded[id] = total
			return nil
		})
	if err != nil {
		return nil, err
	}
	refundable, err := s.refundableAmounts(ctx, refunded)
	if err != nil {
		return nil, err
	}
	open := []OpenOverpayment{}
	for _, id := range ids {
		if amount := refundable[id]; amount > 0 {
			open = append(open, OpenOverpayment{CaseID: id, CaseName: names[id], Amount: amount, Archived: archived[id]})
		}
	}
	return open, nil
}

func (s *Store) withRefunds(ctx context.Context, cases []CaseWithSummary) error {
	refunded := make(map[int64]int64, len(cases))
	for i := range cases {
		refunded[cases[i].ID] = cases[i].Summary.RefundedTotal
	}
	refundable, err := s.refundableAmounts(ctx, refunded)
	if err != nil {
		return err
	}
	for i := range cases {
		cases[i].Summary.OverpaymentDue = refundable[cases[i].ID]
	}
	return nil
}

func (s *Store) refundMoves(ctx context.Context, from, to string) ([]refundMove, error) {
	moves := []refundMove{}
	err := eachRow(ctx, s.db, "refund moves",
		`SELECT r.id, c.id, c.name, c.client_name, r.refunded_on, r.amount, r.method, r.note, r.credit_note_no, r.original_invoice_no,
		   EXISTS (SELECT 1 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id
		           WHERE m.case_id = r.case_id AND TRIM(p.receipt_no) <> '')
		 FROM client_refunds r JOIN cases c ON c.id = r.case_id
		 WHERE r.refunded_on >= ? AND r.refunded_on < ? ORDER BY r.refunded_on, r.id`, []any{from, to},
		func(row rowScanner) error {
			var m refundMove
			if err := row.Scan(&m.id, &m.caseID, &m.caseName, &m.clientName, &m.refundedOn, &m.amount, &m.method, &m.note, &m.creditNoteNo, &m.originalInvoiceNo, &m.invoiced); err != nil {
				return err
			}
			moves = append(moves, m)
			return nil
		})
	return moves, err
}

func (s *Store) refundedBetween(ctx context.Context, from, to string) (int64, error) {
	var total int64
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(amount), 0) FROM client_refunds WHERE refunded_on >= ? AND refunded_on < ?`, from, to).Scan(&total)
	if err != nil {
		return 0, fmt.Errorf("sum client refunds: %w", err)
	}
	return total, nil
}

func (s *Store) caseInvoiceNumbers(ctx context.Context, caseID int64) ([]string, error) {
	numbers := []string{}
	err := eachRow(ctx, s.db, "case invoice numbers",
		`SELECT DISTINCT TRIM(p.receipt_no) FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id
		 WHERE m.case_id = ? AND TRIM(p.receipt_no) <> '' ORDER BY 1`, []any{caseID},
		func(row rowScanner) error {
			var number string
			if err := row.Scan(&number); err != nil {
				return err
			}
			numbers = append(numbers, number)
			return nil
		})
	return numbers, err
}
