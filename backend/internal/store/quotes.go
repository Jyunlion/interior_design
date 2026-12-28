package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type QuoteStatus string

const (
	QuoteDraft     QuoteStatus = "draft"
	QuoteSent      QuoteStatus = "sent"
	QuoteConfirmed QuoteStatus = "confirmed"

	QuoteSuperseded QuoteStatus = "superseded"
)

type Quote struct {
	ID          int64                    `json:"id"`
	CaseID      int64                    `json:"caseId"`
	Version     int64                    `json:"version"`
	Status      QuoteStatus              `json:"status"`
	Subtotal    int64                    `json:"subtotal"`
	Discount    int64                    `json:"discount"`
	TaxRate     int                      `json:"taxRate"`
	Tax         int64                    `json:"tax"`
	Total       int64                    `json:"total"`
	Items       []LineItemView           `json:"items"`
	SentAt      *time.Time               `json:"sentAt"`
	ConfirmedAt *time.Time               `json:"confirmedAt"`
	ConfirmedBy string                   `json:"confirmedBy"`
	ShareToken  string                   `json:"shareToken"`
	CreatedAt   time.Time                `json:"createdAt"`
	Terms       string                   `json:"terms"`
	Exclusions  []string                 `json:"exclusions"`
	Signed      bool                     `json:"signed"`
	AreaCheck   *QuoteAreaCheck          `json:"areaCheck,omitempty"`
	ValidUntil  string                   `json:"validUntil"`
	Expired     bool                     `json:"expired"`
	VersionDiff *domain.QuoteVersionDiff `json:"versionDiff,omitempty"`
	ResentAt    *time.Time               `json:"resentAt,omitempty"`

	ReplacesVersion int64         `json:"replacesVersion,omitempty"`
	ReplacedIDs     []int64       `json:"replacedIds,omitempty"`
	Newer           *QuoteVersion `json:"newer,omitempty"`
	ReplacedToken   string        `json:"-"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`

	DesignCredit         int64            `json:"designCredit,omitempty"`
	DesignCreditApplied  bool             `json:"designCreditApplied,omitempty"`
	DesignCreditOutdated bool             `json:"designCreditOutdated,omitempty"`
	SignedDesignFee      *SignedDesignFee `json:"signedDesignFee,omitempty"`

	LeftOut []domain.LeftOutItem `json:"leftOut,omitempty"`
}

var quoteColumns = `id, case_id, version, status, total, confirmed_at, confirmed_by, created_at, terms, discount, sent_at, copied_from_area_ping, area_check_items, ` + signedExpr(SignQuote, "quotes") + `, valid_until, last_reminded_at, remind_count, tax_rate, tax, content_changed_at, design_credit_applied, design_credit, exclusions, left_out`

func scanQuote(row interface{ Scan(...any) error }) (Quote, error) {
	var quote Quote
	var confirmedAt, sentAt, remindedAt, changedAt sql.NullString
	var createdAt string
	var areaPing sql.NullFloat64
	var areaItems []byte
	var exclusions, leftOut string
	err := row.Scan(&quote.ID, &quote.CaseID, &quote.Version, &quote.Status, &quote.Total, &confirmedAt, &quote.ConfirmedBy, &createdAt, &quote.Terms, &quote.Discount, &sentAt, &areaPing, &areaItems, &quote.Signed, &quote.ValidUntil, &remindedAt, &quote.RemindCount, &quote.TaxRate, &quote.Tax, &changedAt,
		&quote.DesignCreditApplied, &quote.DesignCredit, &exclusions, &leftOut)
	if err != nil {
		return Quote{}, err
	}
	if quote.Exclusions, err = parseExclusions(exclusions); err != nil {
		return Quote{}, err
	}
	if quote.LeftOut, err = parseLeftOut(leftOut); err != nil {
		return Quote{}, err
	}
	quote.ConfirmedAt = parseTime(confirmedAt)
	quote.SentAt = parseTime(sentAt)
	if quote.Status != QuoteDraft {
		quote.ResentAt = parseTime(changedAt)
	}
	quote.LastRemindedAt = parseTime(remindedAt)
	quote.CreatedAt = mustParseTime(createdAt)
	quote.Subtotal = quote.Total + quote.Discount + quote.DesignCredit - quote.Tax
	quote.AreaCheck = parseAreaCheck(areaPing, areaItems)
	return quote, nil
}

func (s *Store) loadQuote(ctx context.Context, id int64) (Quote, error) {
	var quote Quote
	var history installmentHistory
	err := s.togetherUnlessBesideOthers(ctx,
		readInto(&quote, func(ctx context.Context) (Quote, error) { return s.quoteRow(ctx, id) }),
		readInto(&history, func(ctx context.Context) (installmentHistory, error) { return readInstallmentHistory(ctx, s.db, id) }))
	if err != nil {
		return Quote{}, err
	}
	var parts quoteParts
	var installments quoteInstallmentParts
	reads := append(history.readsWhileOpen(s.db, &installments), s.quotePartReads(quote, &parts)...)
	if err := s.togetherUnlessBesideOthers(ctx, reads...); err != nil {
		return Quote{}, err
	}
	changes, err := history.changes(installments)
	return s.quoteWithParts(quote, parts).WithInstallmentChanges(changes), err
}

func (s *Store) QuoteWithoutInstallmentChanges(ctx context.Context, id int64) (Quote, error) {
	quote, err := s.quoteRow(ctx, id)
	if err != nil {
		return Quote{}, err
	}
	var parts quoteParts
	if err := s.togetherUnlessBesideOthers(ctx, s.quotePartReads(quote, &parts)...); err != nil {
		return Quote{}, err
	}
	return s.quoteWithParts(quote, parts), nil
}

func (q Quote) WithInstallmentChanges(changes *domain.QuoteInstallmentDiff) Quote {
	if q.VersionDiff != nil {
		diff := *q.VersionDiff
		diff.Installments = changes
		q.VersionDiff = &diff
	}
	return q
}

func (s *Store) quoteRow(ctx context.Context, id int64) (Quote, error) {
	quote, err := scanQuote(s.db.QueryRowContext(ctx, `SELECT `+quoteColumns+` FROM quotes WHERE id = ?`, id))
	return quote, notFoundIfNoRows(err)
}

type quoteParts struct {
	previous   *previousQuote
	items      []domain.LineItem
	shareToken string
	newer      *QuoteVersion
	designFee  *SignedDesignFee
}

func (s *Store) quotePartReads(quote Quote, parts *quoteParts) []func(context.Context) error {
	return []func(context.Context) error{
		readInto(&parts.previous, func(ctx context.Context) (*previousQuote, error) {
			return s.previousQuote(ctx, quote.CaseID, quote.Version)
		}),
		readInto(&parts.items, func(ctx context.Context) ([]domain.LineItem, error) {
			return loadItems(ctx, s.db, ownerQuote, quote.ID)
		}),
		func(ctx context.Context) (err error) {
			switch quote.Status {
			case QuoteSent, QuoteConfirmed:
				parts.shareToken = activeShareToken(ctx, s.db, ShareQuote, quote.ID)
			case QuoteSuperseded:
				parts.newer, err = s.newerQuote(ctx, quote.CaseID, quote.Version)
			}
			return err
		},
		readInto(&parts.designFee, func(ctx context.Context) (*SignedDesignFee, error) { return signedDesignFee(ctx, s.db, quote.CaseID) }),
	}
}

func (s *Store) quoteWithParts(quote Quote, parts quoteParts) Quote {
	quote.ShareToken, quote.Newer, quote.SignedDesignFee = parts.shareToken, parts.newer, parts.designFee
	quote.Items = viewItems(parts.items)
	quote.Expired = quote.ExpiredOn(s.today())
	if previous := parts.previous; previous != nil {
		diff := domain.DiffQuotes(previous.side, domain.QuoteSide{Version: quote.Version, Items: parts.items, Discount: quote.Discount, DesignCredit: quote.DesignCredit, TaxRate: quote.TaxRate, Terms: quote.Terms, Exclusions: quote.Exclusions, LeftOut: quote.LeftOut})
		diff.BySpace = previous.bySpace
		quote.VersionDiff = &diff
		if len(previous.replacedIDs) > 0 {
			quote.ReplacesVersion, quote.ReplacedIDs = previous.side.Version, previous.replacedIDs
		}
	}
	quote.DesignCreditOutdated = quote.Status != QuoteConfirmed && quote.SignedDesignFee != nil && quote.designCreditStale(quote.SignedDesignFee.Credit)
	return quote
}

type previousQuote struct {
	side        domain.QuoteSide
	replacedIDs []int64
	bySpace     bool
}

func (s *Store) previousQuote(ctx context.Context, caseID, version int64) (*previousQuote, error) {
	var previous previousQuote
	var previousID int64
	var exclusions, replaced string
	err := s.db.QueryRowContext(ctx,
		`SELECT id, version, discount, design_credit, tax_rate, terms, exclusions,
		   (SELECT COALESCE(json_agg(id), '[]')::text FROM (`+quotesReplacedBefore("q.version + 1")+`) replaced),
		   (SELECT COUNT(*) FILTER (WHERE TRIM(i.space) <> '') * 2 > COUNT(*) FROM line_items i WHERE i.owner_kind = ? AND i.owner_id =
		     (SELECT first.id FROM quotes first WHERE first.case_id = q.case_id AND first.status IN (?, ?, ?) ORDER BY first.version LIMIT 1))
		 FROM quotes q WHERE case_id = ? AND version < ? AND status IN (?, ?, ?) ORDER BY version DESC LIMIT 1`,
		ownerQuote, QuoteSent, QuoteConfirmed, QuoteSuperseded, caseID, version, QuoteSent, QuoteConfirmed, QuoteSuperseded).
		Scan(&previousID, &previous.side.Version, &previous.side.Discount, &previous.side.DesignCredit, &previous.side.TaxRate, &previous.side.Terms, &exclusions, &replaced, &previous.bySpace)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load previous quote: %w", err)
	}
	if err := json.Unmarshal([]byte(replaced), &previous.replacedIDs); err != nil {
		return nil, fmt.Errorf("decode replaced quotes: %w", err)
	}
	if previous.side.Exclusions, err = parseExclusions(exclusions); err != nil {
		return nil, err
	}
	previous.side.Items, err = loadItems(ctx, s.db, ownerQuote, previousID)
	if err != nil {
		return nil, err
	}
	return &previous, nil
}

func (s *Store) GetQuote(ctx context.Context, id int64) (Quote, error) {
	return s.loadQuote(ctx, id)
}

func (s *Store) ListQuotes(ctx context.Context, caseID int64) ([]Quote, error) {
	return listOfCase(ctx, s, caseID, s.listQuotes)
}

func (s *Store) listQuotes(ctx context.Context, scope caseScope) (byCase[Quote], error) {
	var items map[int64][]domain.LineItem
	var tokens map[int64]string
	quotes := []Quote{}
	where, args := scope.filter("case_id")
	err := s.togetherUnlessBesideOthers(ctx,
		readInto(&items, func(ctx context.Context) (map[int64][]domain.LineItem, error) {
			return loadItemsForCase(ctx, s.db, ownerQuote, "quotes", scope)
		}),
		readInto(&tokens, func(ctx context.Context) (map[int64]string, error) {
			return activeShareTokensForCase(ctx, s.db, ShareQuote, scope)
		}),
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "quotes", `SELECT `+quoteColumns+` FROM quotes WHERE `+where+` ORDER BY version DESC`, args, func(row rowScanner) error {
				quote, err := scanQuote(row)
				quotes = append(quotes, quote)
				return err
			})
		})
	if err != nil {
		return nil, err
	}
	today := s.today()
	for i := range quotes {
		quotes[i].Items = viewItems(items[quotes[i].ID])
		quotes[i].Expired = quotes[i].ExpiredOn(today)
		if quotes[i].Status == QuoteSent || quotes[i].Status == QuoteConfirmed {
			quotes[i].ShareToken = tokens[quotes[i].ID]
		}
		if quotes[i].Status == QuoteSuperseded {
			quotes[i].ReplacedToken = tokens[quotes[i].ID]
		}
	}
	return groupByCase(quotes, func(quote Quote) int64 { return quote.CaseID }), nil
}

func (s *Store) CreateQuote(ctx context.Context, caseID int64, source QuoteCopy) (Quote, error) {
	if source.WithApprovedChanges && source.FromQuoteID == 0 {
		return Quote{}, fmt.Errorf("%w: approved changes need a source quote", ErrInvalid)
	}
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		var open int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM quotes WHERE case_id = ? AND status IN (?, ?)`, caseID, QuoteDraft, QuoteSent).Scan(&open); err != nil {
			return fmt.Errorf("count open quotes: %w", err)
		}
		if open > 0 {
			return fmt.Errorf("%w: finish or withdraw the open quote first", ErrWrongState)
		}
		var err error
		id, err = s.insertNextQuote(ctx, tx, caseID, source)
		return err
	})
	if err != nil {
		return Quote{}, err
	}
	return answer(s, Quote{ID: id}, func() (Quote, error) { return s.loadQuote(ctx, id) })
}

func (s *Store) insertNextQuote(ctx context.Context, tx *Tx, caseID int64, source QuoteCopy) (int64, error) {
	var latestID sql.NullInt64
	var latestVersion int64
	err := tx.QueryRowContext(ctx,
		`SELECT id, version FROM quotes WHERE case_id = ? ORDER BY version DESC LIMIT 1`, caseID).Scan(&latestID, &latestVersion)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("latest quote: %w", err)
	}
	now := s.timestamp()
	items, termsFromQuoteID, err := startingItems(ctx, tx, latestID, source)
	if err != nil {
		return 0, err
	}
	terms, err := startingTerms(ctx, tx, latestID, termsFromQuoteID)
	if err != nil {
		return 0, err
	}
	wording, err := startingExclusions(ctx, tx, latestID, termsFromQuoteID)
	if err != nil {
		return 0, err
	}
	discount, err := startingDiscount(ctx, tx, latestID, source.FromQuoteID)
	if err != nil {
		return 0, err
	}
	taxRate, err := startingTaxRate(ctx, tx, latestID, source.FromQuoteID)
	if err != nil {
		return 0, err
	}
	credit, err := startingDesignCredit(ctx, tx, caseID, latestID.Int64)
	if err != nil {
		return 0, err
	}
	var id int64
	amounts := domain.QuoteAmountsOf(items, discount, credit.agreed, taxRate)
	err = tx.QueryRowContext(ctx,
		`INSERT INTO quotes (case_id, version, status, total, created_at, terms, discount, tax_rate, tax, design_credit_applied, design_credit, exclusions, left_out)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, latestVersion+1, QuoteDraft, amounts.Total, now, terms, discount, taxRate, amounts.Tax, credit.applied, amounts.DesignCredit, wording.exclusions, wording.leftOut).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert quote: %w", err)
	}
	known, err := priceDatesToCopy(ctx, tx, cmp.Or(source.FromQuoteID, latestID.Int64))
	if err != nil {
		return 0, err
	}
	addItems(tx, ownerQuote, id, items, known, now)
	areaCheck, err := copiedAreaCheck(ctx, tx, source.FromQuoteID, items)
	if err != nil {
		return 0, err
	}
	if err := saveAreaCheck(ctx, tx, id, areaCheck); err != nil {
		return 0, err
	}
	return id, wantQuoteAgain(ctx, tx, caseID, now)
}

type QuoteUpdate struct {
	Items    []domain.LineItem
	Terms    *string
	Discount *int64
	TaxRate  *int

	ApplyDesignCredit *bool
	Exclusions        []string
	LeftOut           []domain.LeftOutItem

	repriced []RepriceLine
}

func (s *Store) UpdateQuoteItems(ctx context.Context, id int64, update QuoteUpdate) (Quote, error) {
	items, terms := update.Items, update.Terms
	items, err := normalizeItems(items, false)
	if err != nil {
		return Quote{}, err
	}
	if terms != nil {
		trimmed := strings.TrimSpace(*terms)
		if len([]rune(trimmed)) > domain.MaxQuoteTermsLength {
			return Quote{}, fmt.Errorf("%w: terms are too long", ErrInvalid)
		}
		terms = &trimmed
	}
	exclusions, err := checkedExclusions(update.Exclusions)
	if err != nil {
		return Quote{}, err
	}
	leftOut, err := checkedLeftOut(update.LeftOut)
	if err != nil {
		return Quote{}, err
	}
	var total int64
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != QuoteDraft {
			return fmt.Errorf("%w: only a draft quote can be edited", ErrWrongState)
		}
		discount, err := quoteDiscount(ctx, tx, id, update.Discount, domain.Total(items))
		if err != nil {
			return err
		}
		update.Items, update.Terms, update.Exclusions, update.LeftOut = items, terms, exclusions, leftOut
		total, err = s.writeQuoteItems(ctx, tx, id, caseID, discount, update)
		return err
	})
	if err != nil {
		return Quote{}, err
	}
	return answer(s, Quote{ID: id, Total: total}, func() (Quote, error) { return s.loadQuote(ctx, id) })
}

func (s *Store) writeQuoteItems(ctx context.Context, tx *Tx, id, caseID, discount int64, update QuoteUpdate) (int64, error) {
	var oldTotal int64
	var taxRate int
	var creditWanted bool
	var wording quoteWording
	var clientLimit int64
	if err := tx.QueryRowContext(ctx, `SELECT q.total, q.tax_rate, q.design_credit_applied, q.exclusions, q.left_out, COALESCE(NULLIF(c.client_limit, 0), c.budget) FROM quotes q JOIN cases c ON c.id = q.case_id WHERE q.id = ?`, id).Scan(&oldTotal, &taxRate, &creditWanted, &wording.exclusions, &wording.leftOut, &clientLimit); err != nil {
		return 0, fmt.Errorf("load quote total: %w", err)
	}
	if update.TaxRate != nil {
		if !domain.ValidTaxRate(*update.TaxRate) {
			return 0, fmt.Errorf("%w: tax rate must be 0 or %d", ErrInvalid, domain.BusinessTaxPercent)
		}
		taxRate = *update.TaxRate
	}
	if update.ApplyDesignCredit != nil {
		creditWanted = *update.ApplyDesignCredit
	}
	credit, err := quoteDesignCredit(ctx, tx, caseID, creditWanted)
	if err != nil {
		return 0, err
	}
	amounts := domain.QuoteAmountsOf(update.Items, discount, credit.agreed, taxRate)
	saved, err := loadItems(ctx, tx, ownerQuote, id)
	if err != nil {
		return 0, err
	}
	items, err := s.placeSelectionPrices(ctx, tx, caseID, saved, update.Items)
	if err != nil {
		return 0, err
	}
	if clientLimit > 0 && oldTotal > clientLimit && update.repriced == nil {
		if items, err = markCutsToFit(ctx, tx, items, saved); err != nil {
			return 0, err
		}
	}
	known, err := priceDatesOf(ctx, tx, ownerQuote, id)
	if err != nil {
		return 0, err
	}
	known.carryOver(update.repriced)
	replaceItems(tx, ownerQuote, id, items, known, s.timestamp())
	tx.later(`UPDATE quotes SET total = ?, discount = ?, tax_rate = ?, tax = ?, design_credit_applied = ?, design_credit = ? WHERE id = ?`,
		amounts.Total, discount, taxRate, amounts.Tax, credit.applied, amounts.DesignCredit, id)
	if err := rescalePlannedMilestones(ctx, tx, caseID, oldTotal, amounts.Total); err != nil {
		return 0, err
	}
	if update.Terms != nil {
		tx.later(`UPDATE quotes SET terms = ? WHERE id = ?`, *update.Terms, id)
	}
	if err := saveExclusions(tx, id, wording, update); err != nil {
		return 0, err
	}
	return amounts.Total, touchCase(ctx, tx, caseID, s.timestamp())
}

func (s *Store) SendQuote(ctx context.Context, id int64) (Quote, error) {
	var token string
	content, err := s.contentIfWithdrawnBefore(ctx, id)
	if err != nil {
		return Quote{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status == QuoteConfirmed {
			return fmt.Errorf("%w: quote is already confirmed", ErrWrongState)
		}
		if status == QuoteSuperseded {
			return fmt.Errorf("%w: a newer quote version exists", ErrWrongState)
		}
		items, err := loadItems(ctx, tx, ownerQuote, id)
		if err != nil {
			return err
		}
		if len(items) == 0 {
			return fmt.Errorf("%w: quote has no items", ErrInvalid)
		}
		if err := ensureDesignCreditCurrent(ctx, tx, id); err != nil {
			return err
		}
		now := s.timestamp()
		if status == QuoteDraft {
			if err := learnCatalog(ctx, tx, caseID, ownerQuote, id, items, now); err != nil {
				return err
			}
			days, err := quoteValidDays(ctx, tx)
			if err != nil {
				return err
			}
			tx.later(`UPDATE quotes SET sent_at = ?, valid_until = ?,
				   content_changed_at = CASE WHEN withdrawn_content NOT IN ('', ?) THEN ? ELSE content_changed_at END WHERE id = ?`,
				now, s.daysFromToday(days), content, now, id)
			confirmLeftOut(tx, id)
		}
		tx.later(`UPDATE quotes SET status = ? WHERE id = ?`, QuoteSent, id)
		if token, err = ensureShareLink(ctx, tx, caseID, ShareQuote, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Quote{}, err
	}
	return answer(s, Quote{ID: id, ShareToken: token}, func() (Quote, error) { return s.loadQuote(ctx, id) })
}

func (s *Store) WithdrawQuote(ctx context.Context, id int64) (Quote, error) {
	content, err := s.quoteClientContent(ctx, id)
	if err != nil {
		return Quote{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != QuoteSent {
			return fmt.Errorf("%w: only a sent quote can be withdrawn", ErrWrongState)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `UPDATE quotes SET status = ?, valid_until = '', last_reminded_at = NULL, remind_count = 0, withdrawn_content = ? WHERE id = ?`, QuoteDraft, content, id); err != nil {
			return fmt.Errorf("withdraw quote: %w", err)
		}
		if err := revokeShareLinks(ctx, tx, ShareQuote, id, now); err != nil {
			return err
		}
		if err := revokeSupersededQuoteLinks(ctx, tx, caseID, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Quote{}, err
	}
	return s.loadQuote(ctx, id)
}

func (s *Store) ConfirmQuote(ctx context.Context, id int64, by Requester) (Quote, error) {
	name, err := signerName(by.Name)
	if err != nil {
		return Quote{}, err
	}
	if err := validateSignature(by.Signature); err != nil {
		return Quote{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := s.lockQuoteToConfirm(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := ensureDesignCreditCurrent(ctx, tx, id); err != nil {
			return err
		}
		if err := ensureLinkSeen(ctx, tx, ShareQuote, id, by.Seen); err != nil {
			return err
		}
		if err := keepInstallmentChanges(ctx, tx, id); err != nil {
			return err
		}
		if err := applyQuoteRevisionToPayments(ctx, tx, caseID, id); err != nil {
			return err
		}
		now := s.timestamp()
		tx.later(`UPDATE quotes SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ? WHERE id = ?`,
			QuoteConfirmed, now, name, by.IP, by.UserAgent, id)
		if err := saveSignature(ctx, tx, SignQuote, id, caseID, by.Signature, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Quote{}, err
	}
	return answer(s, Quote{ID: id}, func() (Quote, error) { return s.loadQuote(ctx, id) })
}

func quoteState(ctx context.Context, tx *Tx, id int64) (int64, QuoteStatus, error) {
	var caseID int64
	var status QuoteStatus
	err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM quotes WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status)
	if err != nil {
		return 0, "", notFoundIfNoRows(err)
	}
	return caseID, status, nil
}

func ensureCaseExists(ctx context.Context, tx *Tx, caseID int64) error {
	if tx.forSample {
		return nil
	}
	var id int64
	if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ?`, caseID).Scan(&id); err != nil {
		return notFoundIfNoRows(err)
	}
	return nil
}

func collectIDs(rows *sql.Rows) ([]int64, error) {
	defer func() { _ = rows.Close() }()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan id: %w", err)
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func startingItems(ctx context.Context, tx *Tx, latestID sql.NullInt64, source QuoteCopy) ([]domain.LineItem, int64, error) {
	if source.FromQuoteID == 0 {
		if !latestID.Valid {
			return []domain.LineItem{}, 0, nil
		}
		items, err := loadItems(ctx, tx, ownerQuote, latestID.Int64)
		return items, 0, err
	}
	if latestID.Valid {
		return nil, 0, fmt.Errorf("%w: case already has quotes", ErrWrongState)
	}
	var sourceCaseID int64
	err := tx.QueryRowContext(ctx, `SELECT case_id FROM quotes WHERE id = ?`, source.FromQuoteID).Scan(&sourceCaseID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, 0, fmt.Errorf("%w: source quote not found", ErrInvalid)
	}
	if err != nil {
		return nil, 0, fmt.Errorf("find source quote: %w", err)
	}
	if source.WithApprovedChanges {
		scope, err := loadFinalScope(ctx, tx, sourceCaseID, source.FromQuoteID)
		return copiedElsewhere(scope.items), scope.quoteID, err
	}
	items, err := loadItems(ctx, tx, ownerQuote, source.FromQuoteID)
	return copiedElsewhere(items), source.FromQuoteID, err
}

func startingTerms(ctx context.Context, tx *Tx, latestID sql.NullInt64, copyFromQuoteID int64) (string, error) {
	terms, err := copiedTerms(ctx, tx, latestID, copyFromQuoteID)
	if err != nil {
		return "", err
	}
	days, err := quoteValidDays(ctx, tx)
	if err != nil {
		return "", err
	}
	return domain.WithQuoteValidDays(terms, days), nil
}

func copiedTerms(ctx context.Context, tx *Tx, latestID sql.NullInt64, copyFromQuoteID int64) (string, error) {
	var terms string
	var err error
	switch {
	case copyFromQuoteID != 0:
		err = tx.QueryRowContext(ctx, `SELECT terms FROM quotes WHERE id = ?`, copyFromQuoteID).Scan(&terms)
	case latestID.Valid:
		err = tx.QueryRowContext(ctx, `SELECT terms FROM quotes WHERE id = ?`, latestID.Int64).Scan(&terms)
	default:
		next, err := newCaseTerms(ctx, tx)
		return next.Terms, err
	}
	if err != nil {
		return "", fmt.Errorf("load starting terms: %w", err)
	}
	return terms, nil
}

type QuoteSource struct {
	QuoteID   int64       `json:"quoteId"`
	CaseID    int64       `json:"caseId"`
	CaseName  string      `json:"caseName"`
	AreaPing  float64     `json:"areaPing"`
	Version   int64       `json:"version"`
	Status    QuoteStatus `json:"status"`
	Total     int64       `json:"total"`
	ItemCount int         `json:"itemCount"`
	CreatedAt time.Time   `json:"createdAt"`

	ApprovedChangeOrders int   `json:"approvedChangeOrders"`
	FinalTotal           int64 `json:"finalTotal"`
	FinalItemCount       int   `json:"finalItemCount"`

	HouseType IntakeHouseType `json:"houseType"`
	Rank      int             `json:"rank"`
}

const maxQuoteSources = 30

func (s *Store) ListQuoteSources(ctx context.Context, excludeCaseID int64) ([]QuoteSource, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT q.id, q.case_id, c.name, c.area_ping, q.version, q.status, q.total, COUNT(li.id), q.created_at,
		   (SELECT COUNT(*) FROM change_orders co WHERE co.case_id = q.case_id AND co.status = ?)
		 FROM quotes q
		 JOIN cases c ON c.id = q.case_id
		 JOIN line_items li ON li.owner_kind = ? AND li.owner_id = q.id
		 WHERE NOT c.is_sample AND q.case_id <> ? AND q.version = (SELECT MAX(version) FROM quotes latest WHERE latest.case_id = q.case_id)
		 GROUP BY q.id, c.id
		 ORDER BY q.created_at DESC, q.id DESC
		 LIMIT ?`, ChangeOrderApproved, ownerQuote, excludeCaseID, maxQuoteSources)
	if err != nil {
		return nil, fmt.Errorf("list quote sources: %w", err)
	}
	defer func() { _ = rows.Close() }()
	sources := []QuoteSource{}
	for rows.Next() {
		var source QuoteSource
		var createdAt string
		if err := rows.Scan(&source.QuoteID, &source.CaseID, &source.CaseName, &source.AreaPing, &source.Version,
			&source.Status, &source.Total, &source.ItemCount, &createdAt, &source.ApprovedChangeOrders); err != nil {
			return nil, fmt.Errorf("scan quote source: %w", err)
		}
		source.CreatedAt = mustParseTime(createdAt)
		sources = append(sources, source)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate quote sources: %w", err)
	}
	if err := s.rankQuoteSources(ctx, excludeCaseID, sources); err != nil {
		return nil, err
	}
	return sources, s.addFinalScopes(ctx, sources)
}

func startingDiscount(ctx context.Context, tx *Tx, latestID sql.NullInt64, copyFromQuoteID int64) (int64, error) {
	if copyFromQuoteID != 0 || !latestID.Valid {
		return 0, nil
	}
	var discount int64
	if err := tx.QueryRowContext(ctx, `SELECT discount FROM quotes WHERE id = ?`, latestID.Int64).Scan(&discount); err != nil {
		return 0, fmt.Errorf("load starting discount: %w", err)
	}
	return discount, nil
}

func startingTaxRate(ctx context.Context, tx *Tx, latestID sql.NullInt64, copyFromQuoteID int64) (int, error) {
	sourceID := copyFromQuoteID
	if latestID.Valid {
		sourceID = latestID.Int64
	}
	if sourceID == 0 {
		return studioTaxRate(ctx, tx)
	}
	var taxRate int
	err := tx.QueryRowContext(ctx, `SELECT tax_rate FROM quotes WHERE id = ?`, sourceID).Scan(&taxRate)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("load starting tax rate: %w", err)
	}
	return taxRate, nil
}

func studioTaxRate(ctx context.Context, tx *Tx) (int, error) {
	var issuesInvoices bool
	err := tx.QueryRowContext(ctx, `SELECT issues_invoices FROM studio_profile WHERE id = 1`).Scan(&issuesInvoices)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !issuesInvoices) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("load studio invoice setting: %w", err)
	}
	return domain.BusinessTaxPercent, nil
}

func quoteDiscount(ctx context.Context, tx *Tx, id int64, requested *int64, subtotal int64) (int64, error) {
	var discount int64
	if requested != nil {
		discount = *requested
	} else if err := tx.QueryRowContext(ctx, `SELECT discount FROM quotes WHERE id = ?`, id).Scan(&discount); err != nil {
		return 0, fmt.Errorf("load quote discount: %w", err)
	}
	if discount < 0 {
		return 0, fmt.Errorf("%w: discount cannot be negative", ErrInvalid)
	}
	if discount > subtotal {
		return 0, fmt.Errorf("%w: discount cannot exceed the subtotal", ErrInvalid)
	}
	return discount, nil
}
