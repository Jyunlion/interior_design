package store

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type MilestoneInput struct {
	Name         string `json:"name"`
	Amount       int64  `json:"amount"`
	PercentMilli int64  `json:"percentMilli,omitempty"`
}

type PaymentMilestone struct {
	ID             int64                `json:"id"`
	CaseID         int64                `json:"caseId"`
	Position       int64                `json:"position"`
	Name           string               `json:"name"`
	Label          string               `json:"label"`
	Amount         int64                `json:"amount"`
	PercentMilli   int64                `json:"percentMilli,omitempty"`
	RequestedAt    *time.Time           `json:"requestedAt"`
	DueOn          string               `json:"dueOn,omitempty"`
	DueChangedFrom string               `json:"dueChangedFrom,omitempty"`
	PaidAt         *time.Time           `json:"paidAt"`
	PaidRecordedAt *time.Time           `json:"paidRecordedAt"`
	WithdrawnAt    *time.Time           `json:"withdrawnAt,omitempty"`
	PaidAmount     int64                `json:"paidAmount"`
	WaivedAmount   int64                `json:"waivedAmount"`
	Payments       []MilestonePayment   `json:"payments"`
	ReceiptNo      string               `json:"receiptNo"`
	Status         domain.PaymentStatus `json:"status"`
	ShareToken     string               `json:"shareToken"`
	Adjustments    []PaymentAdjustment  `json:"adjustments"`

	RetentionMonths int    `json:"retentionMonths"`
	RetentionDueOn  string `json:"retentionDueOn"`
	RetentionDue    bool   `json:"retentionDue"`

	Kind         MilestoneKind              `json:"kind"`
	AgreementID  int64                      `json:"designAgreementId,omitempty"`
	AdvanceItems []domain.SettlementAdvance `json:"advanceItems,omitempty"`

	Trigger *MilestoneTrigger `json:"trigger,omitempty"`
	planned domain.PlannedInstallment

	TransferReports []TransferReport `json:"transferReports"`

	DismissedReport *DismissedTransferReport `json:"dismissedReport,omitempty"`

	DeletedPayments []DeletedPayment `json:"deletedPayments,omitempty"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
}

type MilestonePayment struct {
	ID        int64  `json:"id"`
	PaidOn    string `json:"paidOn"`
	Amount    int64  `json:"amount"`
	ReceiptNo string `json:"receiptNo"`

	Method       PaymentMethod `json:"method"`
	AccountLast5 string        `json:"accountLast5,omitempty"`

	InvoiceNotNeeded bool `json:"invoiceNotNeeded,omitempty"`
}

type PaymentMethod string

const (
	PaymentMethodUnrecorded PaymentMethod = ""
	PaymentMethodTransfer   PaymentMethod = "transfer"
	PaymentMethodCash       PaymentMethod = "cash"
	PaymentMethodCheck      PaymentMethod = "check"
	PaymentMethodOther      PaymentMethod = "other"
)

func (m PaymentMethod) valid() bool {
	switch m {
	case PaymentMethodUnrecorded, PaymentMethodTransfer, PaymentMethodCash, PaymentMethodCheck, PaymentMethodOther:
		return true
	}
	return false
}

type PaymentInput struct {
	PaidAmount   int64         `json:"paidAmount"`
	PaidOn       string        `json:"paidOn"`
	ReceiptNo    string        `json:"receiptNo"`
	Method       PaymentMethod `json:"method"`
	AccountLast5 string        `json:"accountLast5"`
}

type RetentionInput struct {
	RetentionMonths int `json:"retentionMonths"`
}

const milestoneColumns = `m.id, m.case_id, m.position, m.name, m.amount, m.requested_at, m.paid_at, m.paid_amount, m.receipt_no, m.paid_recorded_at, m.retention_months, c.accepted_at, m.kind, m.request_withdrawn_at, m.waived_amount, m.last_reminded_at, m.remind_count, COALESCE(m.design_agreement_id, 0), m.due_on, m.first_due_on, m.percent_milli, ` + installmentLabel

const milestoneFrom = ` FROM payment_milestones m JOIN cases c ON c.id = m.case_id`

type MilestoneKind string

const (
	MilestoneConstruction MilestoneKind = "construction"
	MilestoneDesign       MilestoneKind = "design"
	MilestoneAdvance      MilestoneKind = "advance"
)

func (s *Store) ListPayments(ctx context.Context, caseID int64) ([]PaymentMilestone, error) {
	return s.listMilestones(ctx, caseID, MilestoneConstruction)
}

func (s *Store) ListDesignFees(ctx context.Context, caseID int64) ([]PaymentMilestone, error) {
	return s.listMilestones(ctx, caseID, MilestoneDesign)
}

func (s *Store) listMilestones(ctx context.Context, caseID int64, kind MilestoneKind) ([]PaymentMilestone, error) {
	sets, err := s.listMilestonesIn(ctx, oneCase(caseID), kind)
	return sets[kind].of(caseID), err
}

type milestoneSets map[MilestoneKind]byCase[PaymentMilestone]

type milestoneFacts struct {
	adjustments map[int64][]PaymentAdjustment
	payments    map[int64][]MilestonePayment
	reports     map[int64][]TransferReport
	dismissed   map[int64]*DismissedTransferReport
	tokens      map[int64]string
}

func (s *Store) readMilestoneFacts(ctx context.Context, scope caseScope, milestones []PaymentMilestone, where string, args []any) (milestoneFacts, error) {
	var facts milestoneFacts
	err := s.concurrentlyUpTo(ctx, maxFollowUpReadsAtOnce,
		readInto(&facts.adjustments, func(ctx context.Context) (map[int64][]PaymentAdjustment, error) {
			return listAdjustments(ctx, s.db, scope)
		}),
		readInto(&facts.payments, func(ctx context.Context) (map[int64][]MilestonePayment, error) {
			return listMilestonePayments(ctx, s.db, where, args...)
		}),
		readInto(&facts.reports, func(ctx context.Context) (map[int64][]TransferReport, error) {
			return pendingTransferReports(ctx, s.db, where, args...)
		}),
		readInto(&facts.dismissed, func(ctx context.Context) (map[int64]*DismissedTransferReport, error) {
			return s.recentDismissedReports(ctx, where, args...)
		}),
		readInto(&facts.tokens, func(ctx context.Context) (map[int64]string, error) {
			return paymentShareTokens(ctx, s.db, milestones, scope)
		}))
	return facts, err
}

func (s *Store) listMilestonesIn(ctx context.Context, scope caseScope, kinds ...MilestoneKind) (milestoneSets, error) {
	where, args := scope.filter("m.case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+milestoneColumns+milestoneFrom+` WHERE `+where+` AND m.kind = ANY(?) ORDER BY m.position`, append(args, kindNames(kinds))...)
	if err != nil {
		return nil, fmt.Errorf("list payments: %w", err)
	}
	milestones := []PaymentMilestone{}
	now := s.Now()
	for rows.Next() {
		milestone, err := scanMilestone(rows, now)
		if err != nil {
			_ = rows.Close()
			return nil, err
		}
		milestones = append(milestones, milestone)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, fmt.Errorf("iterate payments: %w", err)
	}
	_ = rows.Close()
	facts, err := s.readMilestoneFacts(ctx, scope, milestones, where, args)
	if err != nil {
		return nil, err
	}
	attachTransferReports(milestones, facts.reports)
	attachDismissedReports(milestones, facts.dismissed)
	for i := range milestones {
		milestones[i].Adjustments = nonNilAdjustments(facts.adjustments[milestones[i].ID])
		if recorded := facts.payments[milestones[i].ID]; recorded != nil {
			milestones[i].Payments = recorded
		}
		if milestones[i].RequestedAt != nil {
			milestones[i].ShareToken = facts.tokens[milestones[i].ID]
		}
	}
	sets := milestoneSets{}
	for _, kind := range kinds {
		sets[kind] = byCase[PaymentMilestone]{}
	}
	for _, milestone := range milestones {
		sets[milestone.Kind].add(milestone.CaseID, milestone)
	}
	return sets, nil
}

func kindNames(kinds []MilestoneKind) []string {
	names := make([]string, len(kinds))
	for i, kind := range kinds {
		names[i] = string(kind)
	}
	return names
}

type CaseMilestones struct {
	Payments   []PaymentMilestone
	DesignFees []PaymentMilestone
	Advances   []PaymentMilestone
}

func (s *Store) ListCaseMilestones(ctx context.Context, caseID int64) (CaseMilestones, error) {
	sets, err := s.listMilestonesIn(ctx, oneCase(caseID), MilestoneConstruction, MilestoneDesign, MilestoneAdvance)
	if err != nil {
		return CaseMilestones{}, err
	}
	advances, err := s.withAdvanceItems(ctx, caseID, sets[MilestoneAdvance].of(caseID))
	if err != nil {
		return CaseMilestones{}, err
	}
	return CaseMilestones{Payments: sets[MilestoneConstruction].of(caseID), DesignFees: sets[MilestoneDesign].of(caseID), Advances: advances}, nil
}

func scanMilestone(row interface{ Scan(...any) error }, now time.Time) (PaymentMilestone, error) {
	var milestone PaymentMilestone
	var requestedAt, paidAt, paidRecordedAt, acceptedAt, withdrawnAt, remindedAt sql.NullString
	var agreedDueOn, firstDueOn string
	err := row.Scan(&milestone.ID, &milestone.CaseID, &milestone.Position, &milestone.Name, &milestone.Amount,
		&requestedAt, &paidAt, &milestone.PaidAmount, &milestone.ReceiptNo, &paidRecordedAt, &milestone.RetentionMonths, &acceptedAt, &milestone.Kind, &withdrawnAt, &milestone.WaivedAmount,
		&remindedAt, &milestone.RemindCount, &milestone.AgreementID, &agreedDueOn, &firstDueOn, &milestone.PercentMilli, &milestone.Label)
	if err != nil {
		return PaymentMilestone{}, notFoundIfNoRows(err)
	}
	milestone.RequestedAt = parseTime(requestedAt)
	milestone.PaidAt = parseTime(paidAt)
	milestone.PaidRecordedAt = parseTime(paidRecordedAt)
	milestone.WithdrawnAt = parseTime(withdrawnAt)
	milestone.LastRemindedAt = parseTime(remindedAt)
	milestone.Status = domain.StatusOfMilestone(milestone.RequestedAt, milestone.PaidAt, milestone.PaidAmount, agreedDueOn, now)
	milestone.Payments = []MilestonePayment{}
	milestone.TransferReports = []TransferReport{}
	if milestone.RequestedAt != nil && milestone.PaidAt == nil {
		milestone.DueOn = domain.PaymentDeadline(*milestone.RequestedAt, agreedDueOn).Format(time.DateOnly)
		milestone.DueChangedFrom = firstDueOn
	}
	if accepted := parseTime(acceptedAt); accepted != nil && milestone.RetentionMonths > 0 {
		milestone.RetentionDueOn = domain.RetentionDueOn(*accepted, milestone.RetentionMonths).Format(time.DateOnly)
		milestone.RetentionDue = !requestedAt.Valid && !paidAt.Valid && domain.RetentionIsDue(*accepted, milestone.RetentionMonths, now)
	}
	return milestone, nil
}

func (s *Store) GetPayment(ctx context.Context, id int64) (PaymentMilestone, error) {
	row := s.db.QueryRowContext(ctx, `SELECT `+milestoneColumns+milestoneFrom+` WHERE m.id = ?`, id)
	milestone, err := scanMilestone(row, s.Now())
	if err != nil {
		return PaymentMilestone{}, err
	}
	adjustments, err := listAdjustments(ctx, s.db, oneCase(milestone.CaseID))
	if err != nil {
		return PaymentMilestone{}, err
	}
	payments, err := listMilestonePayments(ctx, s.db, `m.id = ?`, id)
	if err != nil {
		return PaymentMilestone{}, err
	}
	if recorded := payments[id]; recorded != nil {
		milestone.Payments = recorded
	}
	reports, err := pendingTransferReports(ctx, s.db, `m.id = ?`, id)
	if err != nil {
		return PaymentMilestone{}, err
	}
	if pending := reports[id]; pending != nil {
		milestone.TransferReports = pending
	}
	dismissed, err := s.recentDismissedReports(ctx, `m.id = ?`, id)
	if err != nil {
		return PaymentMilestone{}, err
	}
	milestone.DismissedReport = dismissed[id]
	milestone.Adjustments = nonNilAdjustments(adjustments[id])
	if milestone.RequestedAt != nil {
		milestone.ShareToken = activeShareToken(ctx, s.db, SharePayment, id)
	}
	if milestone.Kind == MilestoneAdvance {
		items, err := advanceItemsByMilestone(ctx, s.db, milestone.CaseID)
		if err != nil {
			return PaymentMilestone{}, err
		}
		milestone.AdvanceItems = nonNil(items[id])
	}
	return milestone, nil
}

func SuggestedPayments(total int64) []MilestoneInput {
	parts := domain.SplitByTemplate(total, domain.DefaultMilestones)
	inputs := make([]MilestoneInput, len(parts))
	for i, part := range parts {
		inputs[i] = MilestoneInput{Name: part.Name, Amount: part.Amount, PercentMilli: domain.DefaultMilestones[i].Percent * domain.MilliPercent}
	}
	return inputs
}

func (s *Store) ReplacePayments(ctx context.Context, caseID int64, inputs []MilestoneInput) ([]PaymentMilestone, error) {
	for i := range inputs {
		inputs[i].Name = strings.TrimSpace(inputs[i].Name)
		if inputs[i].Name == "" || inputs[i].Amount < 0 {
			return nil, fmt.Errorf("%w: milestone %d needs a name and a non-negative amount", ErrInvalid, i+1)
		}
		if inputs[i].PercentMilli < 0 || inputs[i].PercentMilli > domain.WholeMilliPercent {
			return nil, fmt.Errorf("%w: milestone percent is out of range", ErrInvalid)
		}
	}
	shares, replaced := chosenShares(inputs), make([]PaymentMilestone, len(inputs))
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		if err := lockUnbilledInstallments(ctx, tx, caseID); err != nil {
			return err
		}
		carried, err := carriedSettingsByName(ctx, tx, caseID)
		if err != nil {
			return err
		}
		rows := make([][]any, len(inputs))
		for position, input := range inputs {
			settings := carried[input.Name]
			rows[position] = []any{caseID, position, input.Name, input.Amount, shares[position], settings.retentionMonths, settings.triggerKind, settings.triggerTrade}
		}
		ids, err := addRows(ctx, tx, "milestones", `payment_milestones (case_id, position, name, amount, percent_milli, retention_months, trigger_kind, trigger_trade)`, `(?, ?, ?, ?, ?, ?, ?, ?)`, rows)
		if err != nil {
			return err
		}
		for position, id := range ids {
			replaced[position] = PaymentMilestone{ID: id, CaseID: caseID, Name: inputs[position].Name, Amount: inputs[position].Amount}
		}
		if err := keepDeletedPayments(ctx, tx, caseID, ids); err != nil {
			return err
		}
		tx.later(`DELETE FROM payment_milestones WHERE case_id = ? AND kind = ? AND id <> ALL(?)`, caseID, MilestoneConstruction, nonNilIDs(ids))
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return nil, err
	}
	return answer(s, replaced, func() ([]PaymentMilestone, error) { return s.ListPayments(ctx, caseID) })
}

func lockUnbilledInstallments(ctx context.Context, tx *Tx, caseID int64) error {
	billed := false
	err := eachRow(ctx, tx, "installments to replace",
		`SELECT requested_at IS NOT NULL FROM payment_milestones WHERE case_id = ? AND kind = ? ORDER BY id FOR UPDATE`, []any{caseID, MilestoneConstruction},
		func(row rowScanner) error {
			var requested bool
			err := row.Scan(&requested)
			billed = billed || requested
			return err
		})
	if err != nil {
		return err
	}
	if billed {
		return fmt.Errorf("%w: milestones cannot be replaced after billing has started", ErrWrongState)
	}
	return nil
}

func chosenShares(inputs []MilestoneInput) []int64 {
	amounts := make([]int64, len(inputs))
	shares := make([]int64, len(inputs))
	for i, input := range inputs {
		amounts[i], shares[i] = input.Amount, input.PercentMilli
	}
	if domain.IsPercentSplit(amounts, shares) {
		return shares
	}
	return make([]int64, len(inputs))
}

type carriedSettings struct {
	retentionMonths int
	triggerKind     domain.BillingTriggerKind
	triggerTrade    string
}

func carriedSettingsByName(ctx context.Context, tx *Tx, caseID int64) (map[string]carriedSettings, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT name, retention_months, trigger_kind, trigger_trade FROM payment_milestones
		 WHERE case_id = ? AND kind = ? AND (retention_months > 0 OR trigger_kind <> '')`, caseID, MilestoneConstruction)
	if err != nil {
		return nil, fmt.Errorf("list carried milestone settings: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := map[string]carriedSettings{}
	for rows.Next() {
		var name string
		var settings carriedSettings
		if err := rows.Scan(&name, &settings.retentionMonths, &settings.triggerKind, &settings.triggerTrade); err != nil {
			return nil, fmt.Errorf("scan carried milestone settings: %w", err)
		}
		result[name] = settings
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate carried milestone settings: %w", err)
	}
	return result, nil
}

func (s *Store) SetRetention(ctx context.Context, id int64, months int) (PaymentMilestone, error) {
	if months < 0 || months > domain.MaxRetentionMonths {
		return PaymentMilestone{}, fmt.Errorf("%w: retention months must be between 1 and 24", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var kind MilestoneKind
		var requestedAt sql.NullString
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, kind, requested_at FROM payment_milestones WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &kind, &requestedAt)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if kind != MilestoneConstruction {
			return fmt.Errorf("%w: only construction milestones can be held as retention", ErrInvalid)
		}
		if requestedAt.Valid {
			return fmt.Errorf("%w: retention can only change before the milestone is requested", ErrWrongState)
		}
		_, err = tx.ExecContext(ctx,
			`UPDATE payment_milestones SET retention_months = ?,
			   trigger_kind = CASE WHEN ? > 0 THEN '' ELSE trigger_kind END,
			   trigger_trade = CASE WHEN ? > 0 THEN '' ELSE trigger_trade END
			 WHERE id = ?`, months, months, months, id)
		if err != nil {
			return fmt.Errorf("set retention: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func (s *Store) RequestPayment(ctx context.Context, id int64, input PaymentDueInput) (PaymentMilestone, error) {
	var token string
	if input.DueOn != "" {
		if err := s.checkPaymentDueOn(input.DueOn); err != nil {
			return PaymentMilestone{}, err
		}
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, requested, paid, err := paymentState(ctx, tx, id)
		if err != nil {
			return err
		}
		if paid {
			return fmt.Errorf("%w: milestone is already paid", ErrWrongState)
		}
		if !requested {
			if err := requireConfirmedQuoteForConstruction(ctx, tx, id); err != nil {
				return err
			}
		}
		now := s.timestamp()
		if !requested {
			tx.later(`UPDATE payment_milestones SET requested_at = ?, due_on = ?, first_due_on = '' WHERE id = ?`, now, input.DueOn, id)
		}
		if token, err = ensureShareLink(ctx, tx, caseID, SharePayment, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return answer(s, PaymentMilestone{ID: id, ShareToken: token}, func() (PaymentMilestone, error) { return s.GetPayment(ctx, id) })
}

func (s *Store) WithdrawPaymentRequest(ctx context.Context, id int64) (PaymentMilestone, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockDesignFeesBeside(ctx, tx, id); err != nil {
			return err
		}
		var caseID int64
		var requested, paid bool
		var paidAmount int64
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, requested_at IS NOT NULL, paid_at IS NOT NULL, paid_amount FROM payment_milestones WHERE id = ? FOR UPDATE`, id).
			Scan(&caseID, &requested, &paid, &paidAmount)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if paid {
			return fmt.Errorf("%w: milestone is already paid", ErrWrongState)
		}
		if paidAmount > 0 {
			return fmt.Errorf("%w: milestone already has a recorded payment", ErrWrongState)
		}
		if !requested {
			return fmt.Errorf("%w: milestone is not requested", ErrWrongState)
		}
		reported, err := hasPendingTransferReport(ctx, tx, id)
		if err != nil {
			return err
		}
		if reported {
			return fmt.Errorf("%w: client has reported a transfer", ErrWrongState)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_milestones SET requested_at = NULL, request_withdrawn_at = ?, last_reminded_at = NULL, remind_count = 0, due_on = '', first_due_on = '' WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("withdraw payment request: %w", err)
		}
		if err := withdrawShareLinks(ctx, tx, SharePayment, id, now); err != nil {
			return err
		}
		if err := trimToSignedAgreement(ctx, tx, id, caseID, now, 0); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.paymentAfterTrim(ctx, id)
}

func (s *Store) ReceiptLink(ctx context.Context, id int64) (PaymentMilestone, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		progress, err := lockPaymentProgress(ctx, tx, id)
		if err != nil {
			return err
		}
		if progress.paidAmount == 0 {
			return fmt.Errorf("%w: receipt link needs a recorded payment", ErrWrongState)
		}
		caseID := progress.caseID
		_, err = ensureShareLink(ctx, tx, caseID, SharePayment, id, s.timestamp())
		return err
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

const maxReceiptNoRunes = 30

var uniformInvoicePattern = regexp.MustCompile(`^([A-Za-z]{2})(?:-|－|\s|　)?([0-9]{8})$`)

func canonicalUniformInvoice(receiptNo string) string {
	match := uniformInvoicePattern.FindStringSubmatch(receiptNo)
	if match == nil {
		return receiptNo
	}
	return strings.ToUpper(match[1]) + "-" + match[2]
}

func normalizeReceiptNo(receiptNo string) (string, error) {
	receiptNo = canonicalUniformInvoice(strings.TrimSpace(receiptNo))
	if utf8.RuneCountInString(receiptNo) > maxReceiptNoRunes {
		return "", fmt.Errorf("%w: receipt number is too long", ErrInvalid)
	}
	return receiptNo, nil
}

func (s *Store) SetReceiptNo(ctx context.Context, id int64, receiptNo string) (PaymentMilestone, error) {
	receiptNo, err := normalizeReceiptNo(receiptNo)
	if err != nil {
		return PaymentMilestone{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		progress, err := lockPaymentProgress(ctx, tx, id)
		if err != nil {
			return err
		}
		if progress.paidAmount == 0 {
			return fmt.Errorf("%w: milestone is not paid yet", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET receipt_no = ? WHERE id = ?`, receiptNo, id); err != nil {
			return fmt.Errorf("set receipt number: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE milestone_payments SET receipt_no = ? WHERE id = (SELECT id FROM milestone_payments WHERE milestone_id = ? ORDER BY paid_at DESC, id DESC LIMIT 1)`,
			receiptNo, id); err != nil {
			return fmt.Errorf("set payment receipt number: %w", err)
		}
		return touchCase(ctx, tx, progress.caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func (s *Store) MarkPaid(ctx context.Context, id int64, input PaymentInput, key string) (PaymentMilestone, error) {
	payment, err := newPaymentRecord(input)
	if err != nil {
		return PaymentMilestone{}, err
	}
	form := sentForm{kind: formPayment, targetID: id, key: key, content: input, caseFound: true}
	if key != "" {
		if form.caseID, err = s.caseOfMilestone(ctx, id); err != nil {
			return PaymentMilestone{}, err
		}
	}
	_, err = s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		paymentID, err := s.recordPayment(ctx, tx, id, payment)
		if err != nil {
			return 0, err
		}
		return paymentID, resolvePendingTransferReports(ctx, tx, id, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return answer(s, PaymentMilestone{ID: id}, func() (PaymentMilestone, error) { return s.GetPayment(ctx, id) })
}

func (s *Store) caseOfMilestone(ctx context.Context, id int64) (int64, error) {
	var caseID int64
	err := s.db.QueryRowContext(ctx, `SELECT case_id FROM payment_milestones WHERE id = ?`, id).Scan(&caseID)
	return caseID, notFoundIfNoRows(err)
}

type paymentRecord struct {
	amount       int64
	paidAt       string
	receiptNo    string
	method       PaymentMethod
	accountLast5 string
}

func newPaymentRecord(input PaymentInput) (paymentRecord, error) {
	receiptNo, err := normalizeReceiptNo(input.ReceiptNo)
	if err != nil {
		return paymentRecord{}, err
	}
	paidDate, err := time.Parse(logDateLayout, input.PaidOn)
	if err != nil {
		return paymentRecord{}, fmt.Errorf("%w: paid date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.PaidAmount <= 0 {
		return paymentRecord{}, fmt.Errorf("%w: paid amount must be positive", ErrInvalid)
	}
	last5, err := normalizePaymentMethod(input.Method, input.AccountLast5)
	if err != nil {
		return paymentRecord{}, err
	}
	return paymentRecord{amount: input.PaidAmount, paidAt: formatTime(paidDate), receiptNo: receiptNo, method: input.Method, accountLast5: last5}, nil
}

func normalizePaymentMethod(method PaymentMethod, accountLast5 string) (string, error) {
	if !method.valid() {
		return "", fmt.Errorf("%w: unknown payment method", ErrInvalid)
	}
	last5 := strings.TrimSpace(accountLast5)
	if last5 != "" && method != PaymentMethodTransfer {
		return "", fmt.Errorf("%w: account last 5 digits only apply to transfers", ErrInvalid)
	}
	if last5 != "" && !isFiveDigits(last5) {
		return "", fmt.Errorf("%w: account last 5 digits must be 5 digits", ErrInvalid)
	}
	return last5, nil
}

type PaymentRecordUpdateInput struct {
	Method       PaymentMethod `json:"method"`
	AccountLast5 string        `json:"accountLast5"`
	ReceiptNo    string        `json:"receiptNo"`

	InvoiceNotNeeded bool `json:"invoiceNotNeeded"`
}

func (s *Store) UpdatePaymentRecord(ctx context.Context, paymentID int64, input PaymentRecordUpdateInput) (PaymentMilestone, error) {
	receiptNo, err := normalizeReceiptNo(input.ReceiptNo)
	if err != nil {
		return PaymentMilestone{}, err
	}
	last5, err := normalizePaymentMethod(input.Method, input.AccountLast5)
	if err != nil {
		return PaymentMilestone{}, err
	}
	var milestoneID int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT milestone_id FROM milestone_payments WHERE id = ?`, paymentID).Scan(&milestoneID); err != nil {
			return notFoundIfNoRows(err)
		}
		progress, err := lockPaymentProgress(ctx, tx, milestoneID)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE milestone_payments SET method = ?, account_last5 = ?, receipt_no = ?, invoice_not_needed = ? WHERE id = ?`,
			input.Method, last5, receiptNo, input.InvoiceNotNeeded, paymentID); err != nil {
			return fmt.Errorf("update payment record: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_milestones SET receipt_no = ? WHERE id = ?
			   AND ? = (SELECT id FROM milestone_payments WHERE milestone_id = ? ORDER BY paid_at DESC, id DESC LIMIT 1)`,
			receiptNo, milestoneID, paymentID, milestoneID); err != nil {
			return fmt.Errorf("sync milestone receipt number: %w", err)
		}
		return touchCase(ctx, tx, progress.caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, milestoneID)
}

func (s *Store) recordPayment(ctx context.Context, tx *Tx, id int64, payment paymentRecord) (int64, error) {
	progress, err := lockPaymentProgress(ctx, tx, id)
	if err != nil {
		return 0, err
	}
	if progress.closed {
		return 0, fmt.Errorf("%w: milestone is already paid", ErrWrongState)
	}
	now := s.timestamp()
	var paymentID int64
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO milestone_payments (milestone_id, paid_at, amount, receipt_no, recorded_at, method, account_last5) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		id, payment.paidAt, payment.amount, payment.receiptNo, now, payment.method, payment.accountLast5).Scan(&paymentID); err != nil {
		return 0, fmt.Errorf("record payment: %w", err)
	}
	closedAt := sql.NullString{}
	if progress.paidAmount+payment.amount >= progress.amount {
		closedAt = sql.NullString{String: payment.paidAt, Valid: true}
		if err := resolvePendingTransferReports(ctx, tx, id, now); err != nil {
			return 0, err
		}
	}
	tx.later(`UPDATE payment_milestones SET paid_at = ?, paid_amount = paid_amount + ?, receipt_no = CASE WHEN ? = '' THEN receipt_no ELSE ? END,
		   requested_at = COALESCE(requested_at, ?), paid_recorded_at = ? WHERE id = ?`,
		closedAt, payment.amount, payment.receiptNo, payment.receiptNo, payment.paidAt, now, id)
	if _, err := ensureShareLink(ctx, tx, progress.caseID, SharePayment, id, now); err != nil {
		return 0, err
	}
	return paymentID, touchCase(ctx, tx, progress.caseID, now)
}

func (s *Store) WaiveShortfall(ctx context.Context, id int64) (PaymentMilestone, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		progress, err := lockPaymentProgress(ctx, tx, id)
		if err != nil {
			return err
		}
		if progress.closed || progress.paidAmount == 0 || progress.paidAmount >= progress.amount {
			return fmt.Errorf("%w: only a partly paid milestone can waive its shortfall", ErrWrongState)
		}
		now := s.timestamp()
		today, err := time.Parse(logDateLayout, s.Now().In(domain.Taipei).Format(time.DateOnly))
		if err != nil {
			return fmt.Errorf("waive date: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_milestones SET paid_at = ?, waived_amount = amount - paid_amount WHERE id = ?`, formatTime(today), id); err != nil {
			return fmt.Errorf("waive shortfall: %w", err)
		}
		return touchCase(ctx, tx, progress.caseID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

type paymentProgress struct {
	caseID     int64
	amount     int64
	paidAmount int64
	closed     bool
}

func lockPaymentProgress(ctx context.Context, tx *Tx, id int64) (paymentProgress, error) {
	var progress paymentProgress
	err := tx.QueryRowContext(ctx,
		`SELECT case_id, amount, paid_amount, paid_at IS NOT NULL FROM payment_milestones WHERE id = ? FOR UPDATE`, id).
		Scan(&progress.caseID, &progress.amount, &progress.paidAmount, &progress.closed)
	if err != nil {
		return paymentProgress{}, notFoundIfNoRows(err)
	}
	return progress, nil
}

func listMilestonePayments(ctx context.Context, db queryer, filter string, args ...any) (map[int64][]MilestonePayment, error) {
	rows, err := db.QueryContext(ctx,
		`SELECT p.milestone_id, p.id, p.paid_at, p.amount, p.receipt_no, p.method, p.account_last5, p.invoice_not_needed
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id
		 WHERE `+filter+` ORDER BY p.paid_at, p.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list milestone payments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := map[int64][]MilestonePayment{}
	for rows.Next() {
		var milestoneID int64
		var payment MilestonePayment
		var paidAt sql.NullString
		if err := rows.Scan(&milestoneID, &payment.ID, &paidAt, &payment.Amount, &payment.ReceiptNo, &payment.Method, &payment.AccountLast5, &payment.InvoiceNotNeeded); err != nil {
			return nil, fmt.Errorf("scan milestone payment: %w", err)
		}
		payment.PaidOn = taipeiDate(parseTime(paidAt))
		result[milestoneID] = append(result[milestoneID], payment)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate milestone payments: %w", err)
	}
	return result, nil
}

func requireConfirmedQuoteForConstruction(ctx context.Context, tx *Tx, id int64) error {
	var waiting bool
	err := tx.QueryRowContext(ctx,
		`SELECT m.kind = ? AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.case_id = m.case_id AND q.status = ?)
		 FROM payment_milestones m WHERE m.id = ?`, MilestoneConstruction, QuoteConfirmed, id).Scan(&waiting)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if waiting {
		return fmt.Errorf("%w: quote is not confirmed yet", ErrWrongState)
	}
	return nil
}

func paymentState(ctx context.Context, tx *Tx, id int64) (int64, bool, bool, error) {
	var caseID int64
	var requestedAt, paidAt sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT case_id, requested_at, paid_at FROM payment_milestones WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &requestedAt, &paidAt)
	if err != nil {
		return 0, false, false, notFoundIfNoRows(err)
	}
	return caseID, requestedAt.Valid, paidAt.Valid, nil
}

func nonNilAdjustments(adjustments []PaymentAdjustment) []PaymentAdjustment {
	if adjustments == nil {
		return []PaymentAdjustment{}
	}
	return adjustments
}

func paymentShareTokens(ctx context.Context, q queryer, milestones []PaymentMilestone, scope caseScope) (map[int64]string, error) {
	if !slices.ContainsFunc(milestones, func(m PaymentMilestone) bool { return m.RequestedAt != nil }) {
		return nil, nil
	}
	return activeShareTokensForCase(ctx, q, SharePayment, scope)
}
