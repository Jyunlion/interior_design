package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type EstimateStatus string

const (
	EstimateDraft EstimateStatus = "draft"
	EstimateSent  EstimateStatus = "sent"
)

type EstimateLineBasis string

const (
	EstimateUnpriced   EstimateLineBasis = ""
	EstimateFromCases  EstimateLineBasis = "cases"
	EstimateRemembered EstimateLineBasis = "remembered"
	EstimateManual     EstimateLineBasis = "manual"
)

const (
	maxEstimateLines      = 40
	maxEstimateNameRunes  = 40
	maxEstimateTextRunes  = 500
	maxEstimateAreaMilli  = 10_000 * 1000
	maxEstimateLineOrigin = 100_000
)

type EstimateLine struct {
	Name     string            `json:"name"`
	Included bool              `json:"included"`
	Low      int64             `json:"low"`
	High     int64             `json:"high"`
	Basis    EstimateLineBasis `json:"basis"`
	Cases    int               `json:"cases"`
}

type EstimateInput struct {
	AreaMilli int64                `json:"areaMilli"`
	HouseType IntakeHouseType      `json:"houseType"`
	Level     domain.EstimateLevel `json:"level"`
	TaxRate   int                  `json:"taxRate"`
	Lines     []EstimateLine       `json:"lines"`
	Raises    string               `json:"raises"`
	Lowers    string               `json:"lowers"`
}

type Estimate struct {
	ID      int64          `json:"id"`
	CaseID  int64          `json:"caseId"`
	Version int            `json:"version"`
	Status  EstimateStatus `json:"status"`
	EstimateInput
	Subtotal   domain.EstimateRange `json:"subtotal"`
	Tax        domain.EstimateRange `json:"tax"`
	Total      domain.EstimateRange `json:"total"`
	CreatedAt  time.Time            `json:"createdAt"`
	UpdatedAt  time.Time            `json:"updatedAt"`
	SentAt     *time.Time           `json:"sentAt"`
	GivenAt    *time.Time           `json:"givenAt"`
	Superseded bool                 `json:"superseded"`
	LatestID   int64                `json:"latestId"`
	ShareToken string               `json:"shareToken,omitempty"`
}

type CaseEstimates struct {
	Budget     int64      `json:"budget"`
	BudgetText string     `json:"budgetText"`
	Estimates  []Estimate `json:"estimates"`
}

type LatestEstimate struct {
	ID         int64
	Version    int
	ShareToken string
}

func validHouseType(houseType IntakeHouseType) bool {
	switch houseType {
	case "", IntakeHouseNew, IntakeHouseResale, IntakeHouseOld:
		return true
	}
	return false
}

func validEstimateBasis(basis EstimateLineBasis) bool {
	switch basis {
	case EstimateUnpriced, EstimateFromCases, EstimateRemembered, EstimateManual:
		return true
	}
	return false
}

func (input EstimateInput) normalized() (EstimateInput, error) {
	if !input.Level.Valid() || !validHouseType(input.HouseType) {
		return input, fmt.Errorf("%w: unknown estimate level or house type", ErrInvalid)
	}
	if !domain.ValidTaxRate(input.TaxRate) {
		return input, fmt.Errorf("%w: tax rate must be 0 or %d", ErrInvalid, domain.BusinessTaxPercent)
	}
	if !inRange(input.AreaMilli, maxEstimateAreaMilli) {
		return input, fmt.Errorf("%w: estimate area is out of range", ErrInvalid)
	}
	input.Raises, input.Lowers = strings.TrimSpace(input.Raises), strings.TrimSpace(input.Lowers)
	if tooLong(input.Raises, maxEstimateTextRunes) || tooLong(input.Lowers, maxEstimateTextRunes) {
		return input, fmt.Errorf("%w: estimate note is too long", ErrInvalid)
	}
	if len(input.Lines) > maxEstimateLines {
		return input, fmt.Errorf("%w: too many estimate lines", ErrInvalid)
	}
	lines := make([]EstimateLine, len(input.Lines))
	for i, line := range input.Lines {
		line.Name = strings.TrimSpace(line.Name)
		if tooLong(line.Name, maxEstimateNameRunes) {
			return input, fmt.Errorf("%w: estimate line name is too long", ErrInvalid)
		}
		if !inRange(line.Low, domain.MaxEstimateAmount) || !inRange(line.High, domain.MaxEstimateAmount) {
			return input, fmt.Errorf("%w: estimate amount is out of range", ErrInvalid)
		}
		if !validEstimateBasis(line.Basis) || line.Cases < 0 || line.Cases > maxEstimateLineOrigin {
			return input, fmt.Errorf("%w: unknown estimate line basis", ErrInvalid)
		}
		lines[i] = line
	}
	input.Lines = lines
	return input, nil
}

func (input EstimateInput) amounts() domain.EstimateAmounts {
	ranges := []domain.EstimateRange{}
	for _, line := range input.Lines {
		if line.Included {
			ranges = append(ranges, domain.EstimateRange{Low: line.Low, High: line.High})
		}
	}
	return domain.EstimateAmountsOf(ranges, input.TaxRate)
}

func (input EstimateInput) readyToSend() error {
	if input.AreaMilli <= 0 || input.HouseType == "" {
		return fmt.Errorf("%w: estimate needs an area and a house type", ErrInvalid)
	}
	seen := map[string]bool{}
	included := 0
	for _, line := range input.Lines {
		key := domain.TradeKey(line.Name)
		if key == "" {
			return fmt.Errorf("%w: every estimate line needs a name", ErrInvalid)
		}
		if seen[key] {
			return fmt.Errorf("%w: estimate lists the same group twice", ErrInvalid)
		}
		seen[key] = true
		if !line.Included {
			continue
		}
		included++
		if !(domain.EstimateRange{Low: line.Low, High: line.High}).Priced() {
			return fmt.Errorf("%w: included estimate lines need low and high amounts", ErrInvalid)
		}
	}
	if included == 0 {
		return fmt.Errorf("%w: include at least one estimate line", ErrInvalid)
	}
	return nil
}

const estimateColumns = `e.id, e.case_id, e.version, e.status, e.area_milli, e.house_type, e.level, e.tax_rate, e.lines, e.raises, e.lowers,
	e.created_at, e.updated_at, e.sent_at, e.given_at,
	EXISTS (SELECT 1 FROM case_estimates newer WHERE newer.case_id = e.case_id AND newer.version > e.version AND newer.given_at IS NOT NULL),
	(SELECT latest.id FROM case_estimates latest WHERE latest.case_id = e.case_id ORDER BY latest.version DESC LIMIT 1),
	COALESCE((SELECT token FROM share_links l WHERE l.kind = '` + string(ShareEstimate) + `' AND l.target_id = e.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), '')`

func scanEstimate(row rowScanner) (Estimate, error) {
	var estimate Estimate
	var lines, createdAt, updatedAt string
	var sentAt, givenAt sql.NullString
	if err := row.Scan(&estimate.ID, &estimate.CaseID, &estimate.Version, &estimate.Status, &estimate.AreaMilli, &estimate.HouseType, &estimate.Level, &estimate.TaxRate,
		&lines, &estimate.Raises, &estimate.Lowers, &createdAt, &updatedAt, &sentAt, &givenAt, &estimate.Superseded, &estimate.LatestID, &estimate.ShareToken); err != nil {
		return Estimate{}, err
	}
	if err := json.Unmarshal([]byte(lines), &estimate.Lines); err != nil {
		return Estimate{}, fmt.Errorf("decode estimate lines: %w", err)
	}
	amounts := estimate.amounts()
	estimate.Subtotal, estimate.Tax, estimate.Total = amounts.Subtotal, amounts.Tax, amounts.Total
	estimate.CreatedAt, estimate.UpdatedAt, estimate.SentAt, estimate.GivenAt = mustParseTime(createdAt), mustParseTime(updatedAt), parseTime(sentAt), parseTime(givenAt)
	return estimate, nil
}

func queryEstimates(ctx context.Context, q queryer, filter string, args ...any) ([]Estimate, error) {
	estimates := []Estimate{}
	err := eachRow(ctx, q, "estimates", `SELECT `+estimateColumns+` FROM case_estimates e WHERE `+filter, args, func(row rowScanner) error {
		estimate, err := scanEstimate(row)
		estimates = append(estimates, estimate)
		return err
	})
	return estimates, err
}

func getEstimate(ctx context.Context, q queryer, id int64) (Estimate, error) {
	estimates, err := queryEstimates(ctx, q, `e.id = ?`, id)
	if err != nil {
		return Estimate{}, err
	}
	if len(estimates) == 0 {
		return Estimate{}, ErrNotFound
	}
	return estimates[0], nil
}

func (s *Store) GetEstimate(ctx context.Context, id int64) (Estimate, error) {
	return getEstimate(ctx, s.db, id)
}

func (s *Store) listEstimates(ctx context.Context, scope caseScope) (byCase[Estimate], error) {
	where, args := scope.filter("e.case_id")
	estimates, err := queryEstimates(ctx, s.db, where+` ORDER BY e.case_id, e.version DESC`, args...)
	return groupByCase(estimates, func(estimate Estimate) int64 { return estimate.CaseID }), err
}

func (s *Store) CaseEstimates(ctx context.Context, caseID int64) (CaseEstimates, error) {
	var result CaseEstimates
	err := s.db.QueryRowContext(ctx,
		`SELECT c.budget, COALESCE((SELECT i.budget_text FROM client_intakes i WHERE i.case_id = c.id AND i.budget = c.budget LIMIT 1), '') FROM cases c WHERE c.id = ?`, caseID).
		Scan(&result.Budget, &result.BudgetText)
	if err != nil {
		return CaseEstimates{}, notFoundIfNoRows(err)
	}
	estimates, err := s.listEstimates(ctx, oneCase(caseID))
	result.Estimates = estimates.of(caseID)
	return result, err
}

func (s *Store) LatestGivenEstimate(ctx context.Context, caseID int64) (LatestEstimate, error) {
	var latest LatestEstimate
	err := s.db.QueryRowContext(ctx,
		`SELECT id, version FROM case_estimates WHERE case_id = ? AND given_at IS NOT NULL ORDER BY version DESC LIMIT 1`, caseID).Scan(&latest.ID, &latest.Version)
	if err != nil {
		return LatestEstimate{}, notFoundIfNoRows(err)
	}
	latest.ShareToken = activeShareToken(ctx, s.db, ShareEstimate, latest.ID)
	return latest, nil
}

func (s *Store) EstimateBeforeQuote(ctx context.Context, quote Quote) (*Estimate, error) {
	if quote.SentAt == nil {
		return nil, nil
	}
	estimates, err := queryEstimates(ctx, s.db, `e.case_id = ? AND e.given_at IS NOT NULL AND e.given_at <= ?
		AND EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = e.id AND l.revoked_at IS NULL)
		AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.case_id = e.case_id AND q.version < ? AND q.status = ?)
		ORDER BY e.version DESC LIMIT 1`, quote.CaseID, formatTime(*quote.SentAt), ShareEstimate, quote.Version, QuoteConfirmed)
	if err != nil || len(estimates) == 0 {
		return nil, err
	}
	return &estimates[0], nil
}

func (s *Store) StartEstimate(ctx context.Context, caseID int64) (Estimate, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		var areaPing float64
		var houseType IntakeHouseType
		if err := tx.QueryRowContext(ctx, `SELECT area_ping FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&areaPing); err != nil {
			return notFoundIfNoRows(err)
		}
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE((SELECT house_type FROM client_intakes WHERE case_id = ? LIMIT 1), '')`, caseID).Scan(&houseType); err != nil {
			return fmt.Errorf("load intake house type: %w", err)
		}
		if !validHouseType(houseType) {
			houseType = ""
		}
		versions, err := queryEstimates(ctx, tx, `e.case_id = ? ORDER BY e.version DESC LIMIT 1`, caseID)
		if err != nil {
			return err
		}
		version := 1
		var input EstimateInput
		if len(versions) > 0 {
			if versions[0].Status == EstimateDraft {
				id = versions[0].ID
				return nil
			}
			version, input = versions[0].Version+1, versions[0].EstimateInput
		} else if input, err = firstEstimate(ctx, tx, caseID, min(int64(math.Round(areaPing*1000)), maxEstimateAreaMilli), houseType); err != nil {
			return err
		}
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO case_estimates (case_id, version, status, level, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, version, EstimateDraft, input.Level, now, now).Scan(&id); err != nil {
			return fmt.Errorf("insert estimate: %w", err)
		}
		if err := saveEstimate(ctx, tx, id, input, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Estimate{}, err
	}
	return s.GetEstimate(ctx, id)
}

func firstEstimate(ctx context.Context, tx *Tx, caseID, areaMilli int64, houseType IntakeHouseType) (EstimateInput, error) {
	input := EstimateInput{AreaMilli: areaMilli, HouseType: houseType, Level: domain.EstimateStandard}
	var err error
	if input.TaxRate, err = studioTaxRate(ctx, tx); err != nil {
		return input, err
	}
	suggestion, err := suggestEstimate(ctx, tx, caseID, input.basis())
	input.Lines, input.Raises, input.Lowers = suggestion.Lines, suggestion.Raises, suggestion.Lowers
	return input, err
}

func (input EstimateInput) basis() domain.EstimateBasis {
	return domain.EstimateBasis{AreaMilli: input.AreaMilli, HouseType: string(input.HouseType), Level: input.Level}
}

func saveEstimate(ctx context.Context, tx *Tx, id int64, input EstimateInput, now string) error {
	lines, err := json.Marshal(input.Lines)
	if err != nil {
		return fmt.Errorf("encode estimate lines: %w", err)
	}
	total := input.amounts().Total
	_, err = tx.ExecContext(ctx,
		`UPDATE case_estimates SET area_milli = ?, house_type = ?, level = ?, tax_rate = ?, lines = ?, raises = ?, lowers = ?, low_total = ?, high_total = ?, updated_at = ? WHERE id = ?`,
		input.AreaMilli, input.HouseType, input.Level, input.TaxRate, string(lines), input.Raises, input.Lowers, total.Low, total.High, now, id)
	if err != nil {
		return fmt.Errorf("save estimate: %w", err)
	}
	return nil
}

func (s *Store) changeEstimate(ctx context.Context, id int64, change func(tx *Tx, estimate Estimate, now string) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		if err := tx.QueryRowContext(ctx, `SELECT case_id FROM case_estimates WHERE id = ?`, id).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		if _, err := tx.ExecContext(ctx, `SELECT id FROM case_estimates WHERE case_id = ? ORDER BY id FOR UPDATE`, caseID); err != nil {
			return fmt.Errorf("lock estimates: %w", err)
		}
		estimate, err := getEstimate(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if err := change(tx, estimate, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, estimate.CaseID, now)
	})
}

func (s *Store) UpdateEstimate(ctx context.Context, id int64, input EstimateInput) (Estimate, error) {
	input, err := input.normalized()
	if err != nil {
		return Estimate{}, err
	}
	err = s.changeEstimate(ctx, id, func(tx *Tx, estimate Estimate, now string) error {
		if estimate.Status != EstimateDraft {
			return fmt.Errorf("%w: a sent estimate cannot be edited", ErrWrongState)
		}
		return saveEstimate(ctx, tx, id, input, now)
	})
	if err != nil {
		return Estimate{}, err
	}
	return s.GetEstimate(ctx, id)
}

func (s *Store) SendEstimate(ctx context.Context, id int64) (Estimate, error) {
	err := s.changeEstimate(ctx, id, func(tx *Tx, estimate Estimate, now string) error {
		if estimate.LatestID != id {
			return fmt.Errorf("%w: a newer estimate version exists", ErrWrongState)
		}
		if estimate.Status == EstimateDraft {
			if err := estimate.readyToSend(); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `UPDATE case_estimates SET status = ?, sent_at = ?, updated_at = ? WHERE id = ?`, EstimateSent, now, now, id); err != nil {
				return fmt.Errorf("send estimate: %w", err)
			}
			if err := rememberEstimate(ctx, tx, estimate.CaseID, estimate.EstimateInput, now); err != nil {
				return err
			}
		}
		_, err := ensureShareLink(ctx, tx, estimate.CaseID, ShareEstimate, id, now)
		return err
	})
	if err != nil {
		return Estimate{}, err
	}
	return s.GetEstimate(ctx, id)
}

func (s *Store) WithdrawEstimate(ctx context.Context, id int64) (Estimate, error) {
	err := s.changeEstimate(ctx, id, func(tx *Tx, estimate Estimate, now string) error {
		if estimate.LatestID != id {
			return fmt.Errorf("%w: a newer estimate version exists", ErrWrongState)
		}
		if estimate.Status != EstimateSent {
			return fmt.Errorf("%w: only a sent estimate can be withdrawn", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_estimates SET status = ?, sent_at = NULL, given_at = NULL, updated_at = ? WHERE id = ?`, EstimateDraft, now, id); err != nil {
			return fmt.Errorf("withdraw estimate: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE share_links SET revoked_at = ? WHERE case_id = ? AND kind = ? AND revoked_at IS NULL`, now, estimate.CaseID, ShareEstimate); err != nil {
			return fmt.Errorf("revoke estimate links: %w", err)
		}
		return nil
	})
	if err != nil {
		return Estimate{}, err
	}
	return s.GetEstimate(ctx, id)
}

type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

func recordEstimateGiven(ctx context.Context, db execer, kind ShareKind, id int64, now string) error {
	if kind != ShareEstimate {
		return nil
	}
	if _, err := db.ExecContext(ctx, `UPDATE case_estimates SET given_at = COALESCE(given_at, ?) WHERE id = ?`, now, id); err != nil {
		return fmt.Errorf("record estimate given to the client: %w", err)
	}
	return nil
}

func (s *Store) DeleteEstimate(ctx context.Context, id int64) error {
	return s.changeEstimate(ctx, id, func(tx *Tx, estimate Estimate, _ string) error {
		if estimate.Status != EstimateDraft {
			return fmt.Errorf("%w: a sent estimate cannot be deleted", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_estimates WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete estimate: %w", err)
		}
		return nil
	})
}

func (s *Store) QuoteReachedClient(ctx context.Context, caseID int64) (bool, error) {
	var reached bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM quotes WHERE case_id = ? AND status IN (?, ?, ?))`, caseID, QuoteSent, QuoteConfirmed, QuoteSuperseded).Scan(&reached)
	if err != nil {
		return false, fmt.Errorf("find a quote the client has seen: %w", err)
	}
	return reached, nil
}
