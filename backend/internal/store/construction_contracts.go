package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxContractReviewDays       = 60
	maxContractPayDays          = 90
	maxContractDelayBasisPoints = 1000
	maxContractClauses          = 20
	maxContractTitleRunes       = 30
	maxContractBodyRunes        = 1000
	maxContractAddressRunes     = 200
)

type ConstructionContractInput struct {
	ReviewDays       int64                   `json:"reviewDays"`
	PayDays          int64                   `json:"payDays"`
	DelayBasisPoints int64                   `json:"delayBasisPoints"`
	DelayCapPercent  int64                   `json:"delayCapPercent"`
	ClientAddress    string                  `json:"clientAddress"`
	Clauses          []domain.ContractClause `json:"clauses"`
}

type ConstructionContract struct {
	ID      int64          `json:"id"`
	CaseID  int64          `json:"caseId"`
	Version int            `json:"version"`
	Status  DocumentStatus `json:"status"`
	ConstructionContractInput
	Facts         ContractFacts `json:"facts"`
	CreatedAt     time.Time     `json:"createdAt"`
	UpdatedAt     time.Time     `json:"updatedAt"`
	SentAt        *time.Time    `json:"sentAt"`
	SignableFrom  string        `json:"signableFrom"`
	ConfirmedAt   *time.Time    `json:"confirmedAt"`
	ConfirmedBy   string        `json:"confirmedBy"`
	Superseded    bool          `json:"superseded"`
	QuoteOutdated bool          `json:"quoteOutdated"`
	ShareToken    string        `json:"shareToken,omitempty"`
	QuoteToken    string        `json:"quoteToken,omitempty"`
	LatestID      int64         `json:"latestId,omitempty"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
}

type ConstructionContractBrief struct {
	ID             int64          `json:"id"`
	Version        int            `json:"version"`
	Status         DocumentStatus `json:"status"`
	Total          int64          `json:"total"`
	SentAt         *time.Time     `json:"sentAt"`
	SignableFrom   string         `json:"signableFrom"`
	ConfirmedAt    *time.Time     `json:"confirmedAt"`
	LastRemindedAt *time.Time     `json:"lastRemindedAt"`
	RemindCount    int            `json:"remindCount"`
	ShareToken     string         `json:"shareToken"`
	QuoteOutdated  bool           `json:"quoteOutdated"`
}

var contractDocument = versionedDocument{
	table: "construction_contracts", name: "construction contract", share: ShareConstructionContract, signature: SignConstructionContract,
	withdrawReset: "facts = '', total = 0, quote_version = 0, signable_from = ''",
}

const contractQuoteOutdated = `(a.status = '` + string(DocumentSent) + `' AND EXISTS (SELECT 1 FROM quotes q WHERE q.case_id = a.case_id AND q.status = '` + string(QuoteConfirmed) + `' AND q.version > a.quote_version))`

var contractColumns = `a.id, a.case_id, a.version, a.status, a.content, a.facts, a.created_at, a.updated_at, a.sent_at, a.signable_from, a.confirmed_at, a.confirmed_by,
	a.last_reminded_at, a.remind_count, ` + contractDocument.newerSent() + `, ` + contractQuoteOutdated + `, ` + contractDocument.shareToken() + `, ` + contractDocument.latestID() + `,
	COALESCE((SELECT l.token FROM share_links l JOIN quotes q ON q.id = l.target_id WHERE l.kind = '` + string(ShareQuote) + `' AND l.revoked_at IS NULL
	  AND q.case_id = a.case_id AND q.version = a.quote_version ORDER BY l.created_at DESC LIMIT 1), '')`

var clientContractBriefs = contractDocument.clientBriefs(`'signableFrom', a.signable_from, 'quoteOutdated', ` + contractQuoteOutdated)

func (contract ConstructionContract) ForClient() ConstructionContract {
	contract.ShareToken = ""
	contract.LatestID = 0
	contract.LastRemindedAt = nil
	contract.RemindCount = 0
	contract.Facts = contract.Facts.forClient()
	return contract
}

func defaultConstructionContract() ConstructionContractInput {
	return ConstructionContractInput{
		ReviewDays: domain.DefaultContractReviewDays, PayDays: domain.DefaultContractPayDays,
		DelayBasisPoints: domain.DefaultContractDelayBasisPoints, DelayCapPercent: domain.DefaultContractDelayCapPercent,
		Clauses: domain.DefaultContractClauses,
	}
}

func (input ConstructionContractInput) normalized() (ConstructionContractInput, error) {
	if !inRange(input.ReviewDays, maxContractReviewDays) || !inRange(input.PayDays, maxContractPayDays) {
		return input, fmt.Errorf("%w: contract days are out of range", ErrInvalid)
	}
	if !inRange(input.DelayBasisPoints, maxContractDelayBasisPoints) || !inRange(input.DelayCapPercent, 100) {
		return input, fmt.Errorf("%w: contract delay penalty is out of range", ErrInvalid)
	}
	input.ClientAddress = strings.TrimSpace(input.ClientAddress)
	if tooLong(input.ClientAddress, maxContractAddressRunes) {
		return input, fmt.Errorf("%w: contract address is too long", ErrInvalid)
	}
	if len(input.Clauses) > maxContractClauses {
		return input, fmt.Errorf("%w: too many contract clauses", ErrInvalid)
	}
	clauses := make([]domain.ContractClause, len(input.Clauses))
	for i, clause := range input.Clauses {
		clause.Title, clause.Body = strings.TrimSpace(clause.Title), strings.TrimSpace(clause.Body)
		if tooLong(clause.Title, maxContractTitleRunes) || tooLong(clause.Body, maxContractBodyRunes) {
			return input, fmt.Errorf("%w: contract clause is too long", ErrInvalid)
		}
		clauses[i] = clause
	}
	input.Clauses = clauses
	return input, nil
}

func (input ConstructionContractInput) readyToSend() error {
	if input.PayDays == 0 {
		return fmt.Errorf("%w: contract needs payment days", ErrInvalid)
	}
	if len(input.Clauses) == 0 {
		return fmt.Errorf("%w: contract needs at least one clause", ErrInvalid)
	}
	for _, clause := range input.Clauses {
		if clause.Title == "" || clause.Body == "" {
			return fmt.Errorf("%w: every contract clause needs a title and a body", ErrInvalid)
		}
	}
	return nil
}

func scanConstructionContract(row rowScanner) (ConstructionContract, error) {
	var contract ConstructionContract
	var content, facts, createdAt, updatedAt string
	var sentAt, confirmedAt, remindedAt sql.NullString
	err := row.Scan(&contract.ID, &contract.CaseID, &contract.Version, &contract.Status, &content, &facts, &createdAt, &updatedAt, &sentAt, &contract.SignableFrom,
		&confirmedAt, &contract.ConfirmedBy, &remindedAt, &contract.RemindCount, &contract.Superseded, &contract.QuoteOutdated, &contract.ShareToken, &contract.LatestID, &contract.QuoteToken)
	if err != nil {
		return ConstructionContract{}, err
	}
	if err := json.Unmarshal([]byte(content), &contract.ConstructionContractInput); err != nil {
		return ConstructionContract{}, fmt.Errorf("decode contract content: %w", err)
	}
	if facts != "" {
		if err := json.Unmarshal([]byte(facts), &contract.Facts); err != nil {
			return ConstructionContract{}, fmt.Errorf("decode contract facts: %w", err)
		}
	}
	contract.CreatedAt = mustParseTime(createdAt)
	contract.UpdatedAt = mustParseTime(updatedAt)
	contract.SentAt = parseTime(sentAt)
	contract.ConfirmedAt = parseTime(confirmedAt)
	contract.LastRemindedAt = parseTime(remindedAt)
	return contract, nil
}

func queryConstructionContracts(ctx context.Context, q queryer, filter string, args ...any) ([]ConstructionContract, error) {
	contracts := []ConstructionContract{}
	err := eachRow(ctx, q, "construction contracts", `SELECT `+contractColumns+` FROM construction_contracts a WHERE `+filter, args,
		func(row rowScanner) error {
			contract, err := scanConstructionContract(row)
			if err == nil {
				contracts = append(contracts, contract)
			}
			return err
		})
	return contracts, err
}

func getConstructionContract(ctx context.Context, q queryer, id int64) (ConstructionContract, error) {
	contracts, err := queryConstructionContracts(ctx, q, `a.id = ?`, id)
	if err != nil {
		return ConstructionContract{}, err
	}
	if len(contracts) == 0 {
		return ConstructionContract{}, ErrNotFound
	}
	return contracts[0], nil
}

func (s *Store) GetConstructionContract(ctx context.Context, id int64) (ConstructionContract, error) {
	contract, err := getConstructionContract(ctx, s.db, id)
	if err != nil || contract.Status != DocumentDraft {
		return contract, err
	}
	contract.Facts, err = s.contractFacts(ctx, contract.CaseID)
	return contract, err
}

func (s *Store) constructionContractAfter(ctx context.Context, id int64, err error) (ConstructionContract, error) {
	if err != nil {
		return ConstructionContract{}, err
	}
	return s.GetConstructionContract(ctx, id)
}

func (s *Store) ListConstructionContracts(ctx context.Context, caseID int64) ([]ConstructionContract, error) {
	return listOfCase(ctx, s, caseID, s.listConstructionContracts)
}

func (s *Store) listConstructionContracts(ctx context.Context, scope caseScope) (byCase[ConstructionContract], error) {
	where, args := scope.filter("a.case_id")
	contracts, err := queryConstructionContracts(ctx, s.db, where+` ORDER BY a.case_id, a.version DESC`, args...)
	return groupByCase(contracts, func(contract ConstructionContract) int64 { return contract.CaseID }), err
}

func (s *Store) LatestSentConstructionContract(ctx context.Context, caseID int64) (ConstructionContract, error) {
	contracts, err := queryConstructionContracts(ctx, s.db, `a.case_id = ? AND a.sent_at IS NOT NULL ORDER BY a.version DESC LIMIT 1`, caseID)
	if err != nil {
		return ConstructionContract{}, err
	}
	if len(contracts) == 0 {
		return ConstructionContract{}, ErrNotFound
	}
	return contracts[0], nil
}

func (s *Store) StartConstructionContract(ctx context.Context, caseID int64) (ConstructionContract, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		var quoteConfirmed bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM quotes WHERE case_id = cases.id AND status = ?) FROM cases WHERE id = ? FOR UPDATE`, QuoteConfirmed, caseID).Scan(&quoteConfirmed); err != nil {
			return notFoundIfNoRows(err)
		}
		if !quoteConfirmed {
			return fmt.Errorf("%w: a construction contract needs a confirmed quote", ErrWrongState)
		}
		versions, err := queryConstructionContracts(ctx, tx, `a.case_id = ? ORDER BY a.version DESC LIMIT 1`, caseID)
		if err != nil {
			return err
		}
		version, input := 1, defaultConstructionContract()
		switch {
		case len(versions) > 0 && versions[0].Status == DocumentDraft:
			id = versions[0].ID
			return nil
		case len(versions) > 0:
			version, input = versions[0].Version+1, versions[0].ConstructionContractInput
		default:
			previous, err := queryConstructionContracts(ctx, tx, `a.sent_at IS NOT NULL AND `+notOfSample("a.case_id")+` ORDER BY a.sent_at DESC, a.id DESC LIMIT 1`)
			if err != nil {
				return err
			}
			if len(previous) > 0 {
				input = previous[0].ConstructionContractInput
				input.ClientAddress = ""
			}
		}
		content, err := json.Marshal(input)
		if err != nil {
			return fmt.Errorf("encode contract content: %w", err)
		}
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO construction_contracts (case_id, version, status, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, version, DocumentDraft, string(content), now, now).Scan(&id); err != nil {
			return fmt.Errorf("insert construction contract: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	return s.constructionContractAfter(ctx, id, err)
}

func (s *Store) UpdateConstructionContract(ctx context.Context, id int64, input ConstructionContractInput) (ConstructionContract, error) {
	input, err := input.normalized()
	if err != nil {
		return ConstructionContract{}, err
	}
	content, err := json.Marshal(input)
	if err != nil {
		return ConstructionContract{}, fmt.Errorf("encode contract content: %w", err)
	}
	err = contractDocument.change(ctx, s, id, func(tx *Tx, state versionedState, now string) error {
		if state.status != DocumentDraft {
			return fmt.Errorf("%w: a sent construction contract cannot be edited", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE construction_contracts SET content = ?, updated_at = ? WHERE id = ?`, string(content), now, id); err != nil {
			return fmt.Errorf("save construction contract: %w", err)
		}
		return nil
	})
	return s.constructionContractAfter(ctx, id, err)
}

func (s *Store) SendConstructionContract(ctx context.Context, id int64) (ConstructionContract, error) {
	shown, err := s.GetConstructionContract(ctx, id)
	if err != nil {
		return ConstructionContract{}, err
	}
	err = contractDocument.change(ctx, s, id, func(tx *Tx, state versionedState, now string) error {
		if state.status == DocumentConfirmed {
			return fmt.Errorf("%w: construction contract is already signed", ErrWrongState)
		}
		if state.status == DocumentDraft {
			if err := sendContract(ctx, tx, id, shown.Facts, now); err != nil {
				return err
			}
		}
		_, err := ensureShareLink(ctx, tx, state.caseID, ShareConstructionContract, id, now)
		return err
	})
	return s.constructionContractAfter(ctx, id, err)
}

func sendContract(ctx context.Context, tx *Tx, id int64, facts ContractFacts, now string) error {
	contract, err := getConstructionContract(ctx, tx, id)
	if err != nil {
		return err
	}
	if err := contract.readyToSend(); err != nil {
		return err
	}
	if err := facts.readyToSend(); err != nil {
		return err
	}
	facts.NeedsLeft = nil
	encoded, err := json.Marshal(facts)
	if err != nil {
		return fmt.Errorf("encode contract facts: %w", err)
	}
	_, err = tx.ExecContext(ctx,
		`UPDATE construction_contracts SET status = ?, facts = ?, total = ?, quote_version = ?, signable_from = ?, sent_at = ?, updated_at = ? WHERE id = ?`,
		DocumentSent, string(encoded), facts.Total, facts.QuoteVersion, domain.ContractSignableFrom(mustParseTime(now), contract.ReviewDays), now, now, id)
	if err != nil {
		return fmt.Errorf("send construction contract: %w", err)
	}
	return nil
}

func (s *Store) WithdrawConstructionContract(ctx context.Context, id int64) (ConstructionContract, error) {
	return s.constructionContractAfter(ctx, id, contractDocument.withdraw(ctx, s, id))
}

func (s *Store) StopConstructionContract(ctx context.Context, id int64) (ConstructionContract, error) {
	return s.constructionContractAfter(ctx, id, contractDocument.stop(ctx, s, id))
}

func (s *Store) DeleteConstructionContract(ctx context.Context, id int64) error {
	return contractDocument.remove(ctx, s, id)
}

func (s *Store) RecordConstructionContractReminder(ctx context.Context, id int64) (ConstructionContract, error) {
	return s.constructionContractAfter(ctx, id, contractDocument.recordReminder(ctx, s, id))
}

func (s *Store) SignConstructionContract(ctx context.Context, id int64, by Requester) error {
	return contractDocument.sign(ctx, s, id, by, func(tx *Tx, _ string) error {
		contract, err := getConstructionContract(ctx, tx, id)
		if err != nil {
			return err
		}
		if contract.QuoteOutdated {
			return fmt.Errorf("%w: a newer quote was signed after this construction contract", ErrWrongState)
		}
		if s.today() < contract.SignableFrom {
			return fmt.Errorf("%w: construction contract is still in its review period", ErrWrongState)
		}
		return nil
	})
}
