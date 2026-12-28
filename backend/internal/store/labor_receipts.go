package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxLaborReceiptLines = 50
	maxLaborReceiptName  = 40
	maxLaborReceiptWork  = 120
)

type LaborReceiptMark struct {
	ID       int64 `json:"id"`
	Returned bool  `json:"returned"`
}

type LaborReceiptChoice struct {
	ExpenseID    int64             `json:"expenseId"`
	CaseID       int64             `json:"caseId"`
	CaseName     string            `json:"caseName"`
	Trade        string            `json:"trade"`
	Note         string            `json:"note"`
	Amount       int64             `json:"amount"`
	Advance      bool              `json:"advance"`
	LaborReceipt *LaborReceiptMark `json:"laborReceipt"`

	payee string
}

func (choice LaborReceiptChoice) place() domain.WorkPlace {
	return domain.WorkPlace{CaseID: choice.CaseID, Trade: choice.Trade}
}

type LaborReceiptLine struct {
	ExpenseID int64  `json:"expenseId"`
	Amount    int64  `json:"amount"`
	Work      string `json:"work"`
}

type LaborReceipt struct {
	ID          int64              `json:"id"`
	Name        string             `json:"name"`
	PaidOn      string             `json:"paidOn"`
	Total       int64              `json:"total"`
	Withholding *int64             `json:"withholding"`
	Supplement  *int64             `json:"supplement"`
	ReturnedAt  *time.Time         `json:"returnedAt"`
	Changed     bool               `json:"changed"`
	Lines       []LaborReceiptLine `json:"lines"`
}

type LaborReceiptDesk struct {
	Studio  Studio               `json:"studio"`
	Name    string               `json:"name"`
	PaidOn  string               `json:"paidOn"`
	Choices []LaborReceiptChoice `json:"choices"`
	Receipt *LaborReceipt        `json:"receipt"`

	NameOnly bool `json:"nameOnly,omitempty"`
}

type LaborReceiptInput struct {
	Name        string             `json:"name"`
	Lines       []LaborReceiptLine `json:"lines"`
	Withholding *int64             `json:"withholding"`
	Supplement  *int64             `json:"supplement"`
}

func laborReceiptColumns(expenseID string) string {
	return `COALESCE((SELECT lx.receipt_id FROM labor_receipt_expenses lx WHERE lx.expense_id = ` + expenseID + `), 0),
	 EXISTS (SELECT 1 FROM labor_receipt_expenses lx JOIN labor_receipts lr ON lr.id = lx.receipt_id WHERE lx.expense_id = ` + expenseID + ` AND lr.returned_at IS NOT NULL)`
}

func paidWithoutInvoice(payee, invoiceNo string) bool {
	return strings.TrimSpace(invoiceNo) == "" && !domain.LooksLikeSupplier(payee)
}

func (mark LaborReceiptMark) of(payee, invoiceNo string, paid bool) *LaborReceiptMark {
	needsOne := paid && paidWithoutInvoice(payee, invoiceNo)
	if mark.ID == 0 && !needsOne {
		return nil
	}
	return &mark
}

func (input LaborReceiptInput) normalized() (LaborReceiptInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" || utf8.RuneCountInString(input.Name) > maxLaborReceiptName {
		return input, fmt.Errorf("%w: a labor receipt needs a name", ErrInvalid)
	}
	if len(input.Lines) == 0 || len(input.Lines) > maxLaborReceiptLines {
		return input, fmt.Errorf("%w: a labor receipt needs 1 to 50 payments", ErrInvalid)
	}
	input.Lines = slices.Clone(input.Lines)
	chosen := map[int64]bool{}
	for i := range input.Lines {
		line := &input.Lines[i]
		line.Work = strings.TrimSpace(line.Work)
		if line.Work == "" || utf8.RuneCountInString(line.Work) > maxLaborReceiptWork {
			return input, fmt.Errorf("%w: a labor receipt line needs a description", ErrInvalid)
		}
		if chosen[line.ExpenseID] {
			return input, fmt.Errorf("%w: an expense is chosen twice", ErrInvalid)
		}
		chosen[line.ExpenseID] = true
	}
	var held int64
	for _, amount := range []*int64{input.Withholding, input.Supplement} {
		if amount == nil {
			continue
		}
		if *amount < 0 || *amount > input.total() {
			return input, fmt.Errorf("%w: a labor receipt deduction is out of range", ErrInvalid)
		}
		held += *amount
	}
	if held > input.total() {
		return input, fmt.Errorf("%w: a labor receipt deduction is out of range", ErrInvalid)
	}
	return input, nil
}

func (input LaborReceiptInput) total() int64 {
	var total int64
	for _, line := range input.Lines {
		total += line.Amount
	}
	return total
}

func (s *Store) LaborReceiptDraft(ctx context.Context, expenseID int64) (LaborReceiptDesk, error) {
	payment := laborPayment{places: make([]domain.WorkPlace, 1)}
	place := &payment.places[0]
	var paid bool
	err := s.db.QueryRowContext(ctx,
		`SELECT e.payee, e.case_id, e.trade, COALESCE(e.paid_on, ''), e.paid = 1 FROM case_expenses e WHERE e.id = ? AND `+notOfSample("e.case_id"), expenseID).Scan(&payment.payee, &place.CaseID, &place.Trade, &payment.paidOn, &paid)
	if err != nil {
		return LaborReceiptDesk{}, notFoundIfNoRows(err)
	}
	if !paid || payment.paidOn == "" {
		return LaborReceiptDesk{}, fmt.Errorf("%w: only a paid expense gets a labor receipt", ErrWrongState)
	}
	return s.laborReceiptDesk(ctx, payment, 0)
}

func (s *Store) laborReceiptDesk(ctx context.Context, payment laborPayment, receiptID int64) (LaborReceiptDesk, error) {
	desk := LaborReceiptDesk{PaidOn: payment.paidOn, Choices: []LaborReceiptChoice{}}
	var book domain.PayeeBook
	var paidThatDay []LaborReceiptChoice
	err := s.Together(ctx,
		readInto(&desk.Studio, s.GetStudio),
		readInto(&book, s.crewPayeeBook),
		readInto(&paidThatDay, func(ctx context.Context) ([]LaborReceiptChoice, error) {
			return s.paidWithoutInvoice(ctx, payment.paidOn)
		}))
	if err != nil {
		return LaborReceiptDesk{}, err
	}
	desk.Name, _ = personOf(book, payment.payee)
	persons := payment.persons(book)
	places := []domain.WorkPlace{}
	for _, choice := range paidThatDay {
		onThisReceipt := receiptID != 0 && choice.LaborReceipt != nil && choice.LaborReceipt.ID == receiptID
		if onThisReceipt || persons[book.PersonKeyAt(choice.payee, choice.place())] {
			desk.Choices = append(desk.Choices, choice)
			places = append(places, choice.place())
		}
	}
	desk.NameOnly = book.SameByNameOnly(payment.payee, places)
	return desk, nil
}

func (s *Store) paidWithoutInvoice(ctx context.Context, paidOn string) ([]LaborReceiptChoice, error) {
	choices := []LaborReceiptChoice{}
	err := eachRow(ctx, s.db, "expenses for a labor receipt",
		`SELECT e.id, c.id, c.name, e.payee, e.trade, e.note, e.amount, e.reimbursable, `+laborReceiptColumns("e.id")+`
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE e.paid = 1 AND e.paid_on = ? AND btrim(e.invoice_no) = ''
		 ORDER BY e.spent_on, e.id`, []any{paidOn},
		func(row rowScanner) error {
			var choice LaborReceiptChoice
			var mark LaborReceiptMark
			if err := row.Scan(&choice.ExpenseID, &choice.CaseID, &choice.CaseName, &choice.payee, &choice.Trade, &choice.Note, &choice.Amount, &choice.Advance, &mark.ID, &mark.Returned); err != nil {
				return err
			}
			if mark.ID != 0 {
				choice.LaborReceipt = &mark
			}
			choices = append(choices, choice)
			return nil
		})
	return choices, err
}

func (s *Store) LaborReceiptDesk(ctx context.Context, id int64) (LaborReceiptDesk, error) {
	receipt, payment, err := s.laborReceipt(ctx, id)
	if err != nil {
		return LaborReceiptDesk{}, err
	}
	desk, err := s.laborReceiptDesk(ctx, payment, id)
	desk.Receipt = &receipt
	return desk, err
}

type laborPayment struct {
	payee  string
	paidOn string
	places []domain.WorkPlace
}

func (payment laborPayment) persons(book domain.PayeeBook) map[string]bool {
	persons := map[string]bool{}
	for _, place := range payment.places {
		persons[book.PersonKeyAt(payment.payee, place)] = true
	}
	return persons
}

func (s *Store) laborReceipt(ctx context.Context, id int64) (LaborReceipt, laborPayment, error) {
	var receipt LaborReceipt
	var payment laborPayment
	var listed int64
	err := eachRow(ctx, s.db, "labor receipt",
		`SELECT r.id, r.name, r.paid_on, r.total, r.withholding, r.supplement, r.returned_at, x.expense_id, x.amount, x.work, e.payee, e.case_id, e.trade, e.amount, CASE WHEN e.paid = 1 THEN COALESCE(e.paid_on, '') ELSE '' END
		 FROM labor_receipts r JOIN labor_receipt_expenses x ON x.receipt_id = r.id JOIN case_expenses e ON e.id = x.expense_id
		 WHERE r.id = ? ORDER BY e.spent_on, e.id`, []any{id},
		func(row rowScanner) error {
			var line LaborReceiptLine
			var returnedAt sql.NullString
			var amount int64
			var paidOn string
			var place domain.WorkPlace
			if err := row.Scan(&receipt.ID, &receipt.Name, &receipt.PaidOn, &receipt.Total, &receipt.Withholding, &receipt.Supplement, &returnedAt,
				&line.ExpenseID, &line.Amount, &line.Work, &payment.payee, &place.CaseID, &place.Trade, &amount, &paidOn); err != nil {
				return err
			}
			receipt.ReturnedAt = parseTime(returnedAt)
			receipt.Lines = append(receipt.Lines, line)
			payment.places = append(payment.places, place)
			receipt.Changed = receipt.Changed || amount != line.Amount || paidOn != receipt.PaidOn
			if payment.paidOn == "" {
				payment.paidOn = paidOn
			}
			listed += line.Amount
			return nil
		})
	if err != nil {
		return LaborReceipt{}, laborPayment{}, err
	}
	if len(receipt.Lines) == 0 {
		return LaborReceipt{}, laborPayment{}, ErrNotFound
	}
	if payment.paidOn == "" {
		payment.paidOn = receipt.PaidOn
	}
	receipt.Changed = receipt.Changed || listed != receipt.Total
	return receipt, payment, nil
}

func (s *Store) CreateLaborReceipt(ctx context.Context, input LaborReceiptInput) (LaborReceiptDesk, error) {
	return s.saveLaborReceipt(ctx, 0, input)
}

func (s *Store) UpdateLaborReceipt(ctx context.Context, id int64, input LaborReceiptInput) (LaborReceiptDesk, error) {
	return s.saveLaborReceipt(ctx, id, input)
}

func (s *Store) saveLaborReceipt(ctx context.Context, id int64, input LaborReceiptInput) (LaborReceiptDesk, error) {
	input, err := input.normalized()
	if err != nil {
		return LaborReceiptDesk{}, err
	}
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return LaborReceiptDesk{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		paidOn, err := lockSamePayment(ctx, tx, book, id, input.Lines)
		if err != nil {
			return err
		}
		if err := checkNoOtherReceipt(ctx, tx, id, input.Lines); err != nil {
			return err
		}
		if id, err = s.writeLaborReceipt(ctx, tx, id, paidOn, input); err != nil {
			return err
		}
		return writeLaborReceiptLines(ctx, tx, id, input.Lines)
	})
	if err != nil {
		return LaborReceiptDesk{}, err
	}
	return s.LaborReceiptDesk(ctx, id)
}

type receiptPayment struct {
	id      int64
	payee   string
	place   domain.WorkPlace
	amount  int64
	paidOn  string
	open    bool
	already bool
}

func lockSamePayment(ctx context.Context, tx *Tx, book domain.PayeeBook, receiptID int64, lines []LaborReceiptLine) (string, error) {
	amounts := map[int64]int64{}
	ids := []int64{}
	for _, line := range lines {
		amounts[line.ExpenseID] = line.Amount
		ids = append(ids, line.ExpenseID)
	}
	payments := []receiptPayment{}
	err := eachRow(ctx, tx, "payment of a labor receipt",
		`SELECT e.id, e.payee, e.case_id, e.trade, e.amount, CASE WHEN e.paid = 1 THEN COALESCE(e.paid_on, '') ELSE '' END, btrim(e.invoice_no) = '',
		   EXISTS (SELECT 1 FROM labor_receipt_expenses x WHERE x.expense_id = e.id AND x.receipt_id = ?)
		 FROM case_expenses e WHERE e.id = ANY(?) AND `+notOfSample("e.case_id")+` ORDER BY e.id FOR UPDATE`, []any{receiptID, ids},
		func(row rowScanner) error {
			var payment receiptPayment
			err := row.Scan(&payment.id, &payment.payee, &payment.place.CaseID, &payment.place.Trade, &payment.amount, &payment.paidOn, &payment.open, &payment.already)
			payments = append(payments, payment)
			return err
		})
	if err != nil {
		return "", err
	}
	asWritten := func(payment receiptPayment) bool {
		return payment.open && payment.paidOn != "" && payment.paidOn == payments[0].paidOn && payment.amount == amounts[payment.id]
	}
	if len(payments) != len(lines) || !allMatch(payments, asWritten) || !toOnePerson(book, payments) {
		return "", fmt.Errorf("%w: a payment of this labor receipt was changed", ErrWrongState)
	}
	return payments[0].paidOn, nil
}

func allMatch(payments []receiptPayment, matches func(receiptPayment) bool) bool {
	return !slices.ContainsFunc(payments, func(payment receiptPayment) bool { return !matches(payment) })
}

func toOnePerson(book domain.PayeeBook, payments []receiptPayment) bool {
	known := slices.DeleteFunc(slices.Clone(payments), func(payment receiptPayment) bool { return !payment.already })
	if len(known) == 0 {
		known = payments[:1]
	}
	persons := map[string]bool{}
	for _, payment := range known {
		persons[book.PersonKeyAt(payment.payee, payment.place)] = true
	}
	return allMatch(payments, func(payment receiptPayment) bool {
		return book.PersonKey(payment.payee) == book.PersonKey(payments[0].payee) && persons[book.PersonKeyAt(payment.payee, payment.place)]
	})
}

func checkNoOtherReceipt(ctx context.Context, tx *Tx, id int64, lines []LaborReceiptLine) error {
	ids := []int64{}
	for _, line := range lines {
		ids = append(ids, line.ExpenseID)
	}
	var taken bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM labor_receipt_expenses WHERE expense_id = ANY(?) AND receipt_id <> ?)`, ids, id).Scan(&taken); err != nil {
		return fmt.Errorf("check other labor receipts: %w", err)
	}
	if taken {
		return fmt.Errorf("%w: a payment already has a labor receipt", ErrWrongState)
	}
	return nil
}

func (s *Store) writeLaborReceipt(ctx context.Context, tx *Tx, id int64, paidOn string, input LaborReceiptInput) (int64, error) {
	now := s.timestamp()
	if id == 0 {
		err := tx.QueryRowContext(ctx,
			`INSERT INTO labor_receipts (name, paid_on, total, withholding, supplement, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			input.Name, paidOn, input.total(), input.Withholding, input.Supplement, now, now).Scan(&id)
		if err != nil {
			return 0, fmt.Errorf("insert labor receipt: %w", err)
		}
		return id, nil
	}
	var returned bool
	if err := tx.QueryRowContext(ctx, `SELECT returned_at IS NOT NULL FROM labor_receipts WHERE id = ? FOR UPDATE`, id).Scan(&returned); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	if returned {
		return 0, fmt.Errorf("%w: a returned labor receipt cannot be edited", ErrWrongState)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE labor_receipts SET name = ?, paid_on = ?, total = ?, withholding = ?, supplement = ?, updated_at = ? WHERE id = ?`,
		input.Name, paidOn, input.total(), input.Withholding, input.Supplement, now, id); err != nil {
		return 0, fmt.Errorf("update labor receipt: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM labor_receipt_expenses WHERE receipt_id = ?`, id); err != nil {
		return 0, fmt.Errorf("clear labor receipt lines: %w", err)
	}
	return id, nil
}

func writeLaborReceiptLines(ctx context.Context, tx *Tx, id int64, lines []LaborReceiptLine) error {
	for _, line := range lines {
		if _, err := tx.ExecContext(ctx, `INSERT INTO labor_receipt_expenses (expense_id, receipt_id, amount, work) VALUES (?, ?, ?, ?)`, line.ExpenseID, id, line.Amount, line.Work); err != nil {
			return fmt.Errorf("insert labor receipt line: %w", err)
		}
	}
	return nil
}

func (s *Store) ReturnLaborReceipt(ctx context.Context, id int64) error {
	return s.markLaborReceipt(ctx, `UPDATE labor_receipts SET returned_at = COALESCE(returned_at, ?), updated_at = ? WHERE id = ?`, s.timestamp(), s.timestamp(), id)
}

func (s *Store) AwaitLaborReceipt(ctx context.Context, id int64) error {
	return s.markLaborReceipt(ctx, `UPDATE labor_receipts SET returned_at = NULL, updated_at = ? WHERE id = ?`, s.timestamp(), id)
}

func (s *Store) DeleteLaborReceipt(ctx context.Context, id int64) error {
	return s.markLaborReceipt(ctx, `DELETE FROM labor_receipts WHERE id = ?`, id)
}

func (s *Store) markLaborReceipt(ctx context.Context, statement string, args ...any) error {
	result, err := s.db.ExecContext(ctx, statement, args...)
	if err != nil {
		return fmt.Errorf("mark labor receipt: %w", err)
	}
	if marked, err := result.RowsAffected(); err != nil {
		return fmt.Errorf("mark labor receipt: %w", err)
	} else if marked == 0 {
		return ErrNotFound
	}
	return nil
}

const dropEmptyLaborReceipts = `DELETE FROM labor_receipts r WHERE NOT EXISTS (SELECT 1 FROM labor_receipt_expenses x WHERE x.receipt_id = r.id)`
