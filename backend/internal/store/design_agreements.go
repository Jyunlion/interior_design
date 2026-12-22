package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type DesignAgreementStatus string

const (
	DesignAgreementDraft     DesignAgreementStatus = "draft"
	DesignAgreementSent      DesignAgreementStatus = "sent"
	DesignAgreementConfirmed DesignAgreementStatus = "confirmed"
)

const (
	maxDesignAreaMilli     = 10_000 * 1000
	maxDesignUnitPrice     = 1_000_000
	maxDesignLumpSum       = 1_000_000_000
	maxDesignDeliverables  = 15
	maxDesignInstallments  = 8
	maxDesignLineNameRunes = 40
	maxDesignUnitRunes     = 10
	maxDesignCount         = 999
	maxDesignDays          = 999
	defaultDesignRevisions = 2
	defaultDesignDays      = 30
)

type DesignDeliverable struct {
	Name  string `json:"name"`
	Count int64  `json:"count"`
	Unit  string `json:"unit"`
}

type DesignInstallmentInput struct {
	Name    string `json:"name"`
	Percent int64  `json:"percent"`
}

type DesignInstallment struct {
	DesignInstallmentInput
	Amount int64 `json:"amount"`
}

type designAgreementContent struct {
	FeeMode           domain.DesignFeeMode `json:"feeMode"`
	AreaMilli         int64                `json:"areaMilli"`
	UnitPrice         int64                `json:"unitPrice"`
	LumpSum           int64                `json:"lumpSum"`
	TaxRate           int                  `json:"taxRate"`
	Deliverables      []DesignDeliverable  `json:"deliverables"`
	IncludedRevisions int64                `json:"includedRevisions"`
	ExtraRevisionFee  int64                `json:"extraRevisionFee"`
	ExpectedDays      int64                `json:"expectedDays"`
	Terms             string               `json:"terms"`
	ValidUntil        string               `json:"validUntil"`

	CreditMode    domain.DesignCreditMode `json:"creditMode"`
	CreditPercent int64                   `json:"creditPercent"`
	CreditAmount  int64                   `json:"creditAmount"`
}

type DesignAgreementInput struct {
	designAgreementContent
	Installments []DesignInstallmentInput `json:"installments"`
}

type ManualDesignFee struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
}

type DesignAgreement struct {
	ID      int64                 `json:"id"`
	CaseID  int64                 `json:"caseId"`
	Version int                   `json:"version"`
	Status  DesignAgreementStatus `json:"status"`
	designAgreementContent
	Installments []DesignInstallment `json:"installments"`
	Fee          int64               `json:"fee"`
	Tax          int64               `json:"tax"`
	Total        int64               `json:"total"`
	Credit       int64               `json:"credit"`
	BilledBefore int64               `json:"billedBefore"`
	CreatedAt    time.Time           `json:"createdAt"`
	UpdatedAt    time.Time           `json:"updatedAt"`
	SentAt       *time.Time          `json:"sentAt"`
	ConfirmedAt  *time.Time          `json:"confirmedAt"`
	ConfirmedBy  string              `json:"confirmedBy"`
	Superseded   bool                `json:"superseded"`
	Expired      bool                `json:"expired"`
	ShareToken   string              `json:"shareToken,omitempty"`
	LatestID     int64               `json:"latestId,omitempty"`
	ManualFees   []ManualDesignFee   `json:"manualFees,omitempty"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
}

type DesignAgreementBrief struct {
	ID             int64                 `json:"id"`
	Version        int                   `json:"version"`
	Status         DesignAgreementStatus `json:"status"`
	Total          int64                 `json:"total"`
	SentAt         *time.Time            `json:"sentAt"`
	ConfirmedAt    *time.Time            `json:"confirmedAt"`
	LastRemindedAt *time.Time            `json:"lastRemindedAt"`
	RemindCount    int                   `json:"remindCount"`
	ShareToken     string                `json:"shareToken"`
	ValidUntil     string                `json:"validUntil"`
}

func designAgreementExpired(status DesignAgreementStatus, validUntil, today string) bool {
	return status == DesignAgreementSent && validUntil != "" && validUntil < today
}

func (agreement DesignAgreement) ExpiredOn(today string) bool {
	return designAgreementExpired(agreement.Status, agreement.ValidUntil, today)
}

func (agreement DesignAgreementBrief) ExpiredOn(today string) bool {
	return designAgreementExpired(agreement.Status, agreement.ValidUntil, today)
}

func (agreement DesignAgreement) ForClient() DesignAgreement {
	agreement.ShareToken = ""
	agreement.LatestID = 0
	agreement.ManualFees = nil
	agreement.LastRemindedAt = nil
	agreement.RemindCount = 0
	return agreement
}

func (agreement DesignAgreement) asInput() DesignAgreementInput {
	input := DesignAgreementInput{designAgreementContent: agreement.designAgreementContent, Installments: make([]DesignInstallmentInput, len(agreement.Installments))}
	for i, installment := range agreement.Installments {
		input.Installments[i] = installment.DesignInstallmentInput
	}
	input.ValidUntil = ""
	return input
}

func defaultDesignAgreement() DesignAgreementInput {
	input := DesignAgreementInput{designAgreementContent: designAgreementContent{
		FeeMode:    domain.DesignFeeByArea,
		CreditMode: domain.DesignCreditNone,
		Deliverables: []DesignDeliverable{
			{Name: "平面配置圖", Count: 1, Unit: "張"},
			{Name: "3D 透視圖", Count: 3, Unit: "張"},
			{Name: "施工圖", Count: 1, Unit: "套"},
			{Name: "材料板", Count: 1, Unit: "份"},
			{Name: "工地訪視", Count: 2, Unit: "次"},
		},
		IncludedRevisions: defaultDesignRevisions,
		ExpectedDays:      defaultDesignDays,
		Terms:             domain.DefaultDesignTerms,
	}}
	for _, template := range domain.DefaultDesignInstallments {
		input.Installments = append(input.Installments, DesignInstallmentInput{Name: template.Name, Percent: template.Percent})
	}
	return input
}

func inRange(value, highest int64) bool {
	return value >= 0 && value <= highest
}

func (input DesignAgreementInput) normalized() (DesignAgreementInput, error) {
	if input.FeeMode != domain.DesignFeeByArea && input.FeeMode != domain.DesignFeeLump {
		return input, fmt.Errorf("%w: unknown design fee mode", ErrInvalid)
	}
	if !domain.ValidTaxRate(input.TaxRate) {
		return input, fmt.Errorf("%w: tax rate must be 0 or %d", ErrInvalid, domain.BusinessTaxPercent)
	}
	if !inRange(input.AreaMilli, maxDesignAreaMilli) || !inRange(input.UnitPrice, maxDesignUnitPrice) ||
		!inRange(input.LumpSum, maxDesignLumpSum) || !inRange(input.ExtraRevisionFee, maxDesignUnitPrice) {
		return input, fmt.Errorf("%w: design fee is out of range", ErrInvalid)
	}
	if !inRange(input.IncludedRevisions, maxDesignCount) || !inRange(input.ExpectedDays, maxDesignDays) {
		return input, fmt.Errorf("%w: design agreement count is out of range", ErrInvalid)
	}
	credit, err := normalizedDesignCredit(input.creditTerms())
	if err != nil {
		return input, err
	}
	input.CreditMode, input.CreditPercent, input.CreditAmount = credit.Mode, credit.Percent, credit.Amount
	input.Terms = strings.TrimSpace(input.Terms)
	if tooLong(input.Terms, domain.MaxQuoteTermsLength) {
		return input, fmt.Errorf("%w: terms are too long", ErrInvalid)
	}
	if input.ValidUntil != "" {
		if err := checkValidUntilFormat(input.ValidUntil); err != nil {
			return input, err
		}
	}
	if len(input.Deliverables) > maxDesignDeliverables || len(input.Installments) > maxDesignInstallments {
		return input, fmt.Errorf("%w: too many design agreement lines", ErrInvalid)
	}
	deliverables := make([]DesignDeliverable, len(input.Deliverables))
	for i, line := range input.Deliverables {
		line.Name, line.Unit = strings.TrimSpace(line.Name), strings.TrimSpace(line.Unit)
		if tooLong(line.Name, maxDesignLineNameRunes) || tooLong(line.Unit, maxDesignUnitRunes) {
			return input, fmt.Errorf("%w: design agreement line is too long", ErrInvalid)
		}
		if !inRange(line.Count, maxDesignCount) {
			return input, fmt.Errorf("%w: design agreement count is out of range", ErrInvalid)
		}
		deliverables[i] = line
	}
	installments := make([]DesignInstallmentInput, len(input.Installments))
	for i, line := range input.Installments {
		line.Name = strings.TrimSpace(line.Name)
		if tooLong(line.Name, maxDesignLineNameRunes) {
			return input, fmt.Errorf("%w: design agreement line is too long", ErrInvalid)
		}
		if !inRange(line.Percent, 100) {
			return input, fmt.Errorf("%w: installment percent is out of range", ErrInvalid)
		}
		installments[i] = line
	}
	input.Deliverables, input.Installments = deliverables, installments
	return input, nil
}

func (input DesignAgreementInput) amounts() (domain.DesignFeeAmounts, []DesignInstallment) {
	amounts := domain.DesignFeeOf(domain.DesignFeeBasis{
		Mode: input.FeeMode, AreaMilli: input.AreaMilli, UnitPrice: input.UnitPrice, LumpSum: input.LumpSum, TaxRate: input.TaxRate,
	})
	templates := make([]domain.MilestoneTemplate, len(input.Installments))
	for i, line := range input.Installments {
		templates[i] = domain.MilestoneTemplate{Name: line.Name, Percent: line.Percent}
	}
	installments := make([]DesignInstallment, len(input.Installments))
	for i, part := range domain.SplitByTemplate(amounts.Total, templates) {
		installments[i] = DesignInstallment{DesignInstallmentInput: input.Installments[i], Amount: part.Amount}
	}
	return amounts, installments
}

func (agreement DesignAgreement) readyToSend() error {
	if agreement.Total <= 0 {
		return fmt.Errorf("%w: design fee must be positive", ErrInvalid)
	}
	if err := agreement.checkCredit(); err != nil {
		return err
	}
	if len(agreement.Deliverables) == 0 {
		return fmt.Errorf("%w: list at least one deliverable", ErrInvalid)
	}
	for _, line := range agreement.Deliverables {
		if line.Name == "" || line.Count == 0 {
			return fmt.Errorf("%w: every deliverable needs a name and a count", ErrInvalid)
		}
	}
	if len(agreement.Installments) == 0 {
		return fmt.Errorf("%w: installments must add up to 100 percent", ErrInvalid)
	}
	var percent int64
	for _, line := range agreement.Installments {
		if line.Name == "" || line.Amount <= 0 {
			return fmt.Errorf("%w: every installment needs a name and a positive amount", ErrInvalid)
		}
		percent += line.Percent
	}
	if percent != 100 {
		return fmt.Errorf("%w: installments must add up to 100 percent", ErrInvalid)
	}
	return nil
}

const newerSentAgreement = `EXISTS (SELECT 1 FROM design_agreements newer WHERE newer.case_id = a.case_id AND newer.version > a.version AND newer.sent_at IS NOT NULL)`

const replaceableDesignFee = `(m.requested_at IS NULL AND m.paid_at IS NULL AND m.paid_amount = 0
	AND NOT EXISTS (SELECT 1 FROM deleted_milestone_payments d WHERE d.milestone_id = m.id))`

const billedDesignFeeTotal = `COALESCE((SELECT SUM(GREATEST(m.amount, m.paid_amount)) FROM payment_milestones m WHERE m.case_id = a.case_id AND m.design_agreement_id IS NOT NULL AND NOT ` + replaceableDesignFee + `), 0)`

const designAgreementColumns = `a.id, a.case_id, a.version, a.status, a.fee_mode, a.area_milli, a.unit_price, a.lump_sum, a.tax_rate, a.deliverables, a.included_revisions,
	a.extra_revision_fee, a.expected_days, a.terms, a.valid_until, a.installments, a.fee, a.tax, a.total,
	a.credit_mode, a.credit_percent, a.credit_amount, a.credit,
	CASE WHEN a.confirmed_at IS NULL THEN ` + billedDesignFeeTotal + ` ELSE a.billed_before END,
	a.created_at, a.updated_at, a.sent_at, a.confirmed_at, a.confirmed_by, a.last_reminded_at, a.remind_count, ` + newerSentAgreement + `,
	COALESCE((SELECT token FROM share_links l WHERE l.kind = '` + string(ShareDesignAgreement) + `' AND l.target_id = a.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), ''),
	(SELECT id FROM design_agreements latest WHERE latest.case_id = a.case_id ORDER BY latest.version DESC LIMIT 1),
	CASE WHEN a.confirmed_at IS NOT NULL THEN '[]' ELSE (SELECT COALESCE(jsonb_agg(jsonb_build_object('name', m.name, 'amount', m.amount) ORDER BY m.position, m.id), '[]')::text
	  FROM payment_milestones m WHERE m.case_id = a.case_id AND m.kind = '` + string(MilestoneDesign) + `' AND m.design_agreement_id IS NULL) END`

const clientDesignAgreementBriefs = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'version', a.version, 'status', a.status, 'total', a.total, 'sentAt', a.sent_at,
	'confirmedAt', a.confirmed_at, 'lastRemindedAt', a.last_reminded_at, 'remindCount', a.remind_count, 'shareToken', al.token, 'validUntil', a.valid_until) ORDER BY a.version), '[]')::text
	FROM design_agreements a
	JOIN LATERAL (SELECT token FROM share_links WHERE kind = '` + string(ShareDesignAgreement) + `' AND target_id = a.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) al ON true
	WHERE a.case_id = c.id AND ((a.status = '` + string(DesignAgreementSent) + `' AND NOT ` + newerSentAgreement + `)
	   OR (a.status = '` + string(DesignAgreementConfirmed) + `' AND NOT EXISTS (SELECT 1 FROM design_agreements later
	        WHERE later.case_id = a.case_id AND later.version > a.version AND later.confirmed_at IS NOT NULL))))`

func scanDesignAgreement(row rowScanner) (DesignAgreement, error) {
	var agreement DesignAgreement
	var deliverables, installments, manualFees, createdAt, updatedAt string
	var sentAt, confirmedAt, remindedAt sql.NullString
	err := row.Scan(&agreement.ID, &agreement.CaseID, &agreement.Version, &agreement.Status, &agreement.FeeMode, &agreement.AreaMilli, &agreement.UnitPrice,
		&agreement.LumpSum, &agreement.TaxRate, &deliverables, &agreement.IncludedRevisions, &agreement.ExtraRevisionFee, &agreement.ExpectedDays, &agreement.Terms, &agreement.ValidUntil,
		&installments, &agreement.Fee, &agreement.Tax, &agreement.Total,
		&agreement.CreditMode, &agreement.CreditPercent, &agreement.CreditAmount, &agreement.Credit, &agreement.BilledBefore, &createdAt, &updatedAt, &sentAt, &confirmedAt, &agreement.ConfirmedBy,
		&remindedAt, &agreement.RemindCount, &agreement.Superseded, &agreement.ShareToken, &agreement.LatestID, &manualFees)
	if err != nil {
		return DesignAgreement{}, err
	}
	for _, stored := range []struct {
		raw    string
		target any
	}{{deliverables, &agreement.Deliverables}, {installments, &agreement.Installments}, {manualFees, &agreement.ManualFees}} {
		if err := json.Unmarshal([]byte(stored.raw), stored.target); err != nil {
			return DesignAgreement{}, fmt.Errorf("decode design agreement lines: %w", err)
		}
	}
	agreement.CreatedAt = mustParseTime(createdAt)
	agreement.UpdatedAt = mustParseTime(updatedAt)
	agreement.SentAt = parseTime(sentAt)
	agreement.ConfirmedAt = parseTime(confirmedAt)
	agreement.LastRemindedAt = parseTime(remindedAt)
	return agreement, nil
}

func queryDesignAgreements(ctx context.Context, q queryer, filter string, args ...any) ([]DesignAgreement, error) {
	agreements := []DesignAgreement{}
	err := eachRow(ctx, q, "design agreements", `SELECT `+designAgreementColumns+` FROM design_agreements a WHERE `+filter, args,
		func(row rowScanner) error {
			agreement, err := scanDesignAgreement(row)
			if err == nil {
				agreements = append(agreements, agreement)
			}
			return err
		})
	return agreements, err
}

func getDesignAgreement(ctx context.Context, q queryer, id int64) (DesignAgreement, error) {
	agreements, err := queryDesignAgreements(ctx, q, `a.id = ?`, id)
	if err != nil {
		return DesignAgreement{}, err
	}
	if len(agreements) == 0 {
		return DesignAgreement{}, ErrNotFound
	}
	return agreements[0], nil
}

func (s *Store) GetDesignAgreement(ctx context.Context, id int64) (DesignAgreement, error) {
	agreement, err := getDesignAgreement(ctx, s.db, id)
	agreement.Expired = agreement.ExpiredOn(s.today())
	return agreement, err
}

func (s *Store) ListDesignAgreements(ctx context.Context, caseID int64) ([]DesignAgreement, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	agreements, err := s.listDesignAgreements(ctx, oneCase(caseID))
	return agreements.of(caseID), err
}

func (s *Store) listDesignAgreements(ctx context.Context, scope caseScope) (byCase[DesignAgreement], error) {
	where, args := scope.filter("a.case_id")
	agreements, err := queryDesignAgreements(ctx, s.db, where+` ORDER BY a.case_id, a.version DESC`, args...)
	today := s.today()
	for i := range agreements {
		agreements[i].Expired = agreements[i].ExpiredOn(today)
	}
	return groupByCase(agreements, func(agreement DesignAgreement) int64 { return agreement.CaseID }), err
}

func (s *Store) LatestSentDesignAgreement(ctx context.Context, caseID int64) (DesignAgreementBrief, error) {
	var brief DesignAgreementBrief
	err := s.db.QueryRowContext(ctx,
		`SELECT id, version, status FROM design_agreements WHERE case_id = ? AND sent_at IS NOT NULL ORDER BY version DESC LIMIT 1`, caseID).
		Scan(&brief.ID, &brief.Version, &brief.Status)
	if err != nil {
		return DesignAgreementBrief{}, notFoundIfNoRows(err)
	}
	brief.ShareToken = activeShareToken(ctx, s.db, ShareDesignAgreement, brief.ID)
	return brief, nil
}

func (s *Store) StartDesignAgreement(ctx context.Context, caseID int64) (DesignAgreement, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		var areaPing float64
		if err := tx.QueryRowContext(ctx, `SELECT area_ping FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&areaPing); err != nil {
			return notFoundIfNoRows(err)
		}
		versions, err := queryDesignAgreements(ctx, tx, `a.case_id = ? ORDER BY a.version DESC LIMIT 1`, caseID)
		if err != nil {
			return err
		}
		version := 1
		var input DesignAgreementInput
		if len(versions) > 0 {
			latest := versions[0]
			if latest.Status == DesignAgreementDraft {
				id = latest.ID
				return nil
			}
			version, input = latest.Version+1, latest.asInput()
		} else if input, err = firstDesignAgreement(ctx, tx, areaPing); err != nil {
			return err
		}
		now := s.timestamp()
		err = tx.QueryRowContext(ctx,
			`INSERT INTO design_agreements (case_id, version, status, fee_mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, version, DesignAgreementDraft, input.FeeMode, now, now).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert design agreement: %w", err)
		}
		if err := saveDesignAgreementContent(ctx, tx, id, input, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return DesignAgreement{}, err
	}
	return s.GetDesignAgreement(ctx, id)
}

func firstDesignAgreement(ctx context.Context, tx *Tx, areaPing float64) (DesignAgreementInput, error) {
	input := defaultDesignAgreement()
	previous, err := queryDesignAgreements(ctx, tx, `a.sent_at IS NOT NULL ORDER BY a.sent_at DESC, a.id DESC LIMIT 1`)
	if err != nil {
		return input, err
	}
	if len(previous) > 0 {
		input = previous[0].asInput()
		input.LumpSum = 0
		input.CreditMode, input.CreditPercent, input.CreditAmount = domain.DesignCreditNone, 0, 0
	}
	input.AreaMilli = min(int64(math.Round(areaPing*1000)), maxDesignAreaMilli)
	input.TaxRate, err = studioTaxRate(ctx, tx)
	return input, err
}

func saveDesignAgreementContent(ctx context.Context, tx *Tx, id int64, input DesignAgreementInput, now string) error {
	amounts, installments := input.amounts()
	deliverables, err := json.Marshal(input.Deliverables)
	if err != nil {
		return fmt.Errorf("encode deliverables: %w", err)
	}
	encodedInstallments, err := json.Marshal(installments)
	if err != nil {
		return fmt.Errorf("encode installments: %w", err)
	}
	_, err = tx.ExecContext(ctx,
		`UPDATE design_agreements SET fee_mode = ?, area_milli = ?, unit_price = ?, lump_sum = ?, tax_rate = ?, fee = ?, tax = ?, total = ?, deliverables = ?,
		   included_revisions = ?, extra_revision_fee = ?, expected_days = ?, terms = ?, valid_until = ?, installments = ?,
		   credit_mode = ?, credit_percent = ?, credit_amount = ?, credit = ?, updated_at = ? WHERE id = ?`,
		input.FeeMode, input.AreaMilli, input.UnitPrice, input.LumpSum, input.TaxRate, amounts.Fee, amounts.Tax, amounts.Total, string(deliverables),
		input.IncludedRevisions, input.ExtraRevisionFee, input.ExpectedDays, input.Terms, input.ValidUntil, string(encodedInstallments),
		input.CreditMode, input.CreditPercent, input.CreditAmount, domain.DesignCreditOf(input.creditTerms(), amounts.Fee), now, id)
	if err != nil {
		return fmt.Errorf("save design agreement: %w", err)
	}
	return nil
}

func lockDesignAgreement(ctx context.Context, tx *Tx, id int64) (DesignAgreement, error) {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM design_agreements WHERE id = ?`, id).Scan(&caseID); err != nil {
		return DesignAgreement{}, notFoundIfNoRows(err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT id FROM design_agreements WHERE case_id = ? ORDER BY id FOR UPDATE`, caseID); err != nil {
		return DesignAgreement{}, fmt.Errorf("lock design agreements: %w", err)
	}
	return getDesignAgreement(ctx, tx, id)
}

func (s *Store) changeDesignAgreement(ctx context.Context, id int64, change func(tx *Tx, agreement DesignAgreement, now string) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		agreement, err := lockDesignAgreement(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if err := change(tx, agreement, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, agreement.CaseID, now)
	})
}

func (s *Store) UpdateDesignAgreement(ctx context.Context, id int64, input DesignAgreementInput) (DesignAgreement, error) {
	input, err := input.normalized()
	if err != nil {
		return DesignAgreement{}, err
	}
	err = s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.Status != DesignAgreementDraft {
			return fmt.Errorf("%w: a sent design agreement cannot be edited", ErrWrongState)
		}
		return saveDesignAgreementContent(ctx, tx, id, input, now)
	})
	if err != nil {
		return DesignAgreement{}, err
	}
	return s.GetDesignAgreement(ctx, id)
}

func (s *Store) SendDesignAgreement(ctx context.Context, id int64) (DesignAgreement, error) {
	err := s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.Status == DesignAgreementConfirmed {
			return fmt.Errorf("%w: design agreement is already signed", ErrWrongState)
		}
		if agreement.Status == DesignAgreementDraft {
			if err := agreement.readyToSend(); err != nil {
				return err
			}
			if agreement.ValidUntil != "" {
				if err := s.checkValidUntil(agreement.ValidUntil); err != nil {
					return err
				}
			}
			if _, err := tx.ExecContext(ctx, `UPDATE design_agreements SET status = ?, sent_at = ?, updated_at = ? WHERE id = ?`, DesignAgreementSent, now, now, id); err != nil {
				return fmt.Errorf("send design agreement: %w", err)
			}
		}
		_, err := ensureShareLink(ctx, tx, agreement.CaseID, ShareDesignAgreement, id, now)
		return err
	})
	if err != nil {
		return DesignAgreement{}, err
	}
	return s.GetDesignAgreement(ctx, id)
}

func (s *Store) WithdrawDesignAgreement(ctx context.Context, id int64) (DesignAgreement, error) {
	err := s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.LatestID != id {
			return fmt.Errorf("%w: a newer design agreement version exists", ErrWrongState)
		}
		if agreement.Status != DesignAgreementSent {
			return fmt.Errorf("%w: only an unsigned design agreement can be withdrawn", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE design_agreements SET status = ?, sent_at = NULL, valid_until = '', last_reminded_at = NULL, remind_count = 0, updated_at = ? WHERE id = ?`,
			DesignAgreementDraft, now, id); err != nil {
			return fmt.Errorf("withdraw design agreement: %w", err)
		}
		return revokeUnsignedAgreementLinks(ctx, tx, agreement.CaseID, now)
	})
	if err != nil {
		return DesignAgreement{}, err
	}
	return s.GetDesignAgreement(ctx, id)
}

func revokeUnsignedAgreementLinks(ctx context.Context, tx *Tx, caseID int64, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE share_links SET revoked_at = ? WHERE kind = ? AND revoked_at IS NULL
		   AND target_id IN (SELECT id FROM design_agreements WHERE case_id = ? AND confirmed_at IS NULL)`, now, ShareDesignAgreement, caseID)
	if err != nil {
		return fmt.Errorf("revoke unsigned design agreement links: %w", err)
	}
	return nil
}

func (s *Store) StopDesignAgreement(ctx context.Context, id int64) (DesignAgreement, error) {
	err := s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.Status != DesignAgreementSent || agreement.Superseded {
			return fmt.Errorf("%w: only an unsigned design agreement can be stopped", ErrWrongState)
		}
		return revokeShareLinks(ctx, tx, ShareDesignAgreement, id, now)
	})
	if err != nil {
		return DesignAgreement{}, err
	}
	return s.GetDesignAgreement(ctx, id)
}

func (s *Store) SetDesignAgreementValidUntil(ctx context.Context, id int64, input ValidUntilInput) (DesignAgreement, error) {
	if err := s.checkValidUntil(input.ValidUntil); err != nil {
		return DesignAgreement{}, err
	}
	err := s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.Status != DesignAgreementSent || agreement.Superseded {
			return fmt.Errorf("%w: only an unsigned agreement has a valid-until date", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE design_agreements SET valid_until = ?, updated_at = ? WHERE id = ?`, input.ValidUntil, now, id); err != nil {
			return fmt.Errorf("update design agreement valid until: %w", err)
		}
		return nil
	})
	if err != nil {
		return DesignAgreement{}, err
	}
	return s.GetDesignAgreement(ctx, id)
}

func (s *Store) DeleteDesignAgreement(ctx context.Context, id int64) error {
	return s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.Status == DesignAgreementConfirmed {
			return fmt.Errorf("%w: a signed design agreement cannot be deleted", ErrWrongState)
		}
		if agreement.LatestID != id {
			return fmt.Errorf("%w: a newer design agreement version exists", ErrWrongState)
		}
		if agreement.Status == DesignAgreementSent {
			if err := revokeUnsignedAgreementLinks(ctx, tx, agreement.CaseID, now); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM design_agreements WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete design agreement: %w", err)
		}
		return nil
	})
}

func (s *Store) RecordDesignAgreementReminder(ctx context.Context, id int64) (DesignAgreement, error) {
	err := s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.Status != DesignAgreementSent || agreement.Superseded {
			return fmt.Errorf("%w: only an unsigned design agreement can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE design_agreements SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("record design agreement reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return DesignAgreement{}, err
	}
	return s.GetDesignAgreement(ctx, id)
}

func (s *Store) SignDesignAgreement(ctx context.Context, id int64, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if by.Signature == "" {
		return fmt.Errorf("%w: signature is required", ErrInvalid)
	}
	if err := validateSignature(by.Signature); err != nil {
		return err
	}
	return s.changeDesignAgreement(ctx, id, func(tx *Tx, agreement DesignAgreement, now string) error {
		if agreement.Superseded {
			return fmt.Errorf("%w: a newer design agreement version has been sent", ErrWrongState)
		}
		if agreement.Status != DesignAgreementSent {
			return fmt.Errorf("%w: design agreement is already signed", ErrWrongState)
		}
		if agreement.ShareToken == "" {
			return fmt.Errorf("%w: design agreement is no longer open for signing", ErrWrongState)
		}
		if agreement.ExpiredOn(s.today()) {
			return fmt.Errorf("%w: design agreement has expired", ErrWrongState)
		}
		billedBefore, err := billDesignAgreement(ctx, tx, agreement, now)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE design_agreements SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ?, billed_before = ? WHERE id = ?`,
			DesignAgreementConfirmed, now, name, by.IP, by.UserAgent, billedBefore, id); err != nil {
			return fmt.Errorf("sign design agreement: %w", err)
		}
		return saveSignature(ctx, tx, SignDesignAgreement, id, agreement.CaseID, by.Signature, now)
	})
}

func billDesignAgreement(ctx context.Context, tx *Tx, agreement DesignAgreement, now string) (int64, error) {
	if _, err := tx.ExecContext(ctx, `SELECT id FROM payment_milestones WHERE case_id = ? AND kind = ? ORDER BY id FOR UPDATE`, agreement.CaseID, MilestoneDesign); err != nil {
		return 0, fmt.Errorf("lock design fees: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM payment_milestones m WHERE m.case_id = ? AND m.design_agreement_id IS NOT NULL AND `+replaceableDesignFee, agreement.CaseID); err != nil {
		return 0, fmt.Errorf("replace unbilled design fees: %w", err)
	}
	var billedBefore int64
	if err := tx.QueryRowContext(ctx, `SELECT `+billedDesignFeeTotal+` FROM design_agreements a WHERE a.id = ?`, agreement.ID).Scan(&billedBefore); err != nil {
		return 0, fmt.Errorf("billed design fees: %w", err)
	}
	if err := creditOverpaidDesignFees(ctx, tx, agreement.CaseID); err != nil {
		return 0, err
	}
	if billedBefore > agreement.Total {
		return billedBefore, trimDesignFees(ctx, tx, agreement.CaseID, agreement.Total, now, 0)
	}
	installments := make([]domain.MilestoneAmount, len(agreement.Installments))
	for i, installment := range agreement.Installments {
		installments[i] = domain.MilestoneAmount{Name: installment.Name, Amount: installment.Amount}
	}
	for _, installment := range domain.InstallmentsAfterBilled(installments, billedBefore) {
		matched, err := adoptManualDesignFee(ctx, tx, agreement, installment)
		if err != nil {
			return 0, err
		}
		if matched {
			continue
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO payment_milestones (case_id, position, name, amount, kind, design_agreement_id)
			 VALUES (?, (SELECT COALESCE(MAX(position), -1) + 1 FROM payment_milestones WHERE case_id = ? AND kind = ?), ?, ?, ?, ?)`,
			agreement.CaseID, agreement.CaseID, MilestoneDesign, installment.Name, installment.Amount, MilestoneDesign, agreement.ID); err != nil {
			return 0, fmt.Errorf("insert design installment: %w", err)
		}
	}
	return billedBefore, nil
}

func adoptManualDesignFee(ctx context.Context, tx *Tx, agreement DesignAgreement, installment domain.MilestoneAmount) (bool, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`UPDATE payment_milestones SET design_agreement_id = ?, design_agreement_matched = TRUE
		 WHERE id = (SELECT id FROM payment_milestones WHERE case_id = ? AND kind = ? AND design_agreement_id IS NULL AND extra_revision_no = 0 AND name = ? AND amount = ? ORDER BY position, id LIMIT 1)
		 RETURNING id`,
		agreement.ID, agreement.CaseID, MilestoneDesign, installment.Name, installment.Amount).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("match manual design fee: %w", err)
	}
	return true, nil
}
