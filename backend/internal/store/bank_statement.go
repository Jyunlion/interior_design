package store

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type BankMatchKind string

const (
	BankMatchMilestone BankMatchKind = "milestone"
	BankMatchReport    BankMatchKind = "report"
	BankMatchBatch     BankMatchKind = "batch"
)

type BankStatementInput struct {
	Text string `json:"text"`
}

type BankMatchCandidate struct {
	Kind         BankMatchKind `json:"kind"`
	ID           int64         `json:"id"`
	MilestoneID  int64         `json:"milestoneId"`
	CaseID       int64         `json:"caseId"`
	CaseName     string        `json:"caseName"`
	ClientName   string        `json:"clientName"`
	Name         string        `json:"name"`
	Amount       int64         `json:"amount"`
	AccountLast5 string        `json:"accountLast5"`
	ReportedBy   string        `json:"reportedBy"`

	tails []string
}

type BankMatchLine struct {
	domain.BankDeposit
	Confidence   domain.DepositConfidence `json:"confidence"`
	Suggestion   *BankMatchCandidate      `json:"suggestion"`
	NameMatch    bool                     `json:"nameMatch"`
	Alternatives []BankMatchCandidate     `json:"alternatives"`
	Recorded     *RecordedPayment         `json:"recorded"`
}

type RecordedPayment struct {
	CaseID     int64  `json:"caseId"`
	CaseName   string `json:"caseName"`
	ClientName string `json:"clientName"`
	Name       string `json:"name"`

	paidOn string
	amount int64
	tail   string
}

type recordedBatch struct {
	id     int64
	paidOn string
	tail   string
}

type BankStatementMatch struct {
	Lines        []BankMatchLine `json:"lines"`
	IgnoredLines int             `json:"ignoredLines"`
}

func (s *Store) MatchBankStatement(ctx context.Context, input BankStatementInput) (BankStatementMatch, error) {
	if strings.TrimSpace(input.Text) == "" {
		return BankStatementMatch{}, fmt.Errorf("%w: paste bank statement text", ErrInvalid)
	}
	if len(input.Text) > domain.MaxBankStatementBytes {
		return BankStatementMatch{}, fmt.Errorf("%w: bank statement is too long", ErrInvalid)
	}
	statement := domain.ParseBankStatement(input.Text)
	result := BankStatementMatch{Lines: []BankMatchLine{}, IgnoredLines: statement.IgnoredLines}
	if len(statement.Deposits) == 0 {
		return result, nil
	}
	candidates, err := s.bankMatchCandidates(ctx)
	if err != nil {
		return BankStatementMatch{}, err
	}
	recorded, err := s.recordedDeposits(ctx, statement.Deposits)
	if err != nil {
		return BankStatementMatch{}, err
	}
	pool := make([]domain.DepositCandidate, len(candidates))
	for i, c := range candidates {
		pool[i] = domain.DepositCandidate{
			Amount: c.Amount, Tails: c.tails, AllowPartial: c.Kind == BankMatchMilestone,
			CaseID: c.CaseID, ClientName: c.ClientName, CaseName: c.CaseName, Reported: c.Kind != BankMatchMilestone,
		}
	}
	records := make([]domain.RecordedDeposit, len(recorded))
	for i, r := range recorded {
		records[i] = domain.RecordedDeposit{Date: r.paidOn, Amount: r.amount, Tail: r.tail, ClientName: r.ClientName, CaseName: r.CaseName}
	}
	for i, match := range domain.MatchDeposits(statement.Deposits, pool, records) {
		line := BankMatchLine{BankDeposit: statement.Deposits[i], Confidence: match.Confidence, NameMatch: match.NameMatch, Alternatives: []BankMatchCandidate{}}
		if match.Candidate >= 0 {
			suggestion := candidates[match.Candidate]
			line.Suggestion = &suggestion
		}
		if match.Recorded != nil {
			line.Recorded = &recorded[*match.Recorded]
		}
		for _, j := range match.Alternatives {
			line.Alternatives = append(line.Alternatives, candidates[j])
		}
		result.Lines = append(result.Lines, line)
	}
	return result, nil
}

func (s *Store) bankMatchCandidates(ctx context.Context) ([]BankMatchCandidate, error) {
	caseTails, err := s.knownCaseTails(ctx)
	if err != nil {
		return nil, err
	}
	reported, err := s.pendingReportCandidates(ctx, caseTails)
	if err != nil {
		return nil, err
	}
	receivables, err := s.listReceivables(ctx, everyRealCase, s.Now())
	if err != nil {
		return nil, err
	}
	candidates := reported
	for _, r := range receivables {
		if r.TransferReported || r.Amount <= 0 {
			continue
		}
		candidates = append(candidates, BankMatchCandidate{
			Kind: BankMatchMilestone, ID: r.MilestoneID, MilestoneID: r.MilestoneID, CaseID: r.CaseID,
			CaseName: r.CaseName, ClientName: r.ClientName, Name: r.Name, Amount: r.Amount, tails: caseTails[r.CaseID],
		})
	}
	return candidates, nil
}

func (s *Store) knownCaseTails(ctx context.Context) (map[int64][]string, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT DISTINCT m.case_id, p.account_last5 FROM milestone_payments p
		 JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE p.account_last5 <> '' AND c.archived_at IS NULL
		 UNION
		 SELECT DISTINCT m.case_id, r.account_last5 FROM payment_transfer_reports r
		 JOIN payment_milestones m ON m.id = r.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE r.account_last5 <> '' AND c.archived_at IS NULL`)
	if err != nil {
		return nil, fmt.Errorf("list case account tails: %w", err)
	}
	defer func() { _ = rows.Close() }()
	tails := map[int64][]string{}
	for rows.Next() {
		var caseID int64
		var tail string
		if err := rows.Scan(&caseID, &tail); err != nil {
			return nil, fmt.Errorf("scan case account tail: %w", err)
		}
		tails[caseID] = append(tails[caseID], tail)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate case account tails: %w", err)
	}
	return tails, nil
}

func (s *Store) pendingReportCandidates(ctx context.Context, caseTails map[int64][]string) ([]BankMatchCandidate, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT r.id, COALESCE(r.batch_id, 0), r.milestone_id, c.id, c.name, c.client_name, `+installmentLabel+`, r.amount, r.account_last5, r.reported_by
		 FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE r.resolution = '' AND m.paid_at IS NULL AND c.archived_at IS NULL
		 ORDER BY r.reported_at, r.id`)
	if err != nil {
		return nil, fmt.Errorf("list pending transfer reports: %w", err)
	}
	defer func() { _ = rows.Close() }()
	candidates := []BankMatchCandidate{}
	batchIndex := map[int64]int{}
	for rows.Next() {
		var c BankMatchCandidate
		var batchID int64
		if err := rows.Scan(&c.ID, &batchID, &c.MilestoneID, &c.CaseID, &c.CaseName, &c.ClientName, &c.Name, &c.Amount, &c.AccountLast5, &c.ReportedBy); err != nil {
			return nil, fmt.Errorf("scan pending transfer report: %w", err)
		}
		c.Kind = BankMatchReport
		c.tails = caseTails[c.CaseID]
		if batchID == 0 {
			candidates = append(candidates, c)
			continue
		}
		if at, ok := batchIndex[batchID]; ok {
			candidates[at].Amount += c.Amount
			candidates[at].Name += "、" + c.Name
			continue
		}
		c.Kind, c.ID = BankMatchBatch, batchID
		batchIndex[batchID] = len(candidates)
		candidates = append(candidates, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate pending transfer reports: %w", err)
	}
	return candidates, nil
}

func (s *Store) recordedDeposits(ctx context.Context, deposits []domain.BankDeposit) ([]RecordedPayment, error) {
	dates := make([]string, len(deposits))
	for i, d := range deposits {
		dates[i] = d.Date
	}
	sort.Strings(dates)
	last, err := time.Parse(time.DateOnly, dates[len(dates)-1])
	if err != nil {
		return nil, fmt.Errorf("recorded deposits range: %w", err)
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.paid_at, p.amount, p.account_last5, m.case_id, c.name, c.client_name, `+installmentLabel+`,
		   COALESCE((SELECT MAX(r.batch_id) FROM payment_transfer_reports r WHERE r.payment_id = p.id), 0)
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE p.paid_at >= ? AND p.paid_at < ? ORDER BY p.paid_at, p.id`,
		dates[0], last.AddDate(0, 0, 1).Format(time.DateOnly))
	if err != nil {
		return nil, fmt.Errorf("list recorded deposits: %w", err)
	}
	defer func() { _ = rows.Close() }()
	recorded := []RecordedPayment{}
	batchIndex := map[recordedBatch]int{}
	for rows.Next() {
		var paidAt string
		var batchID int64
		var r RecordedPayment
		if err := rows.Scan(&paidAt, &r.amount, &r.tail, &r.CaseID, &r.CaseName, &r.ClientName, &r.Name, &batchID); err != nil {
			return nil, fmt.Errorf("scan recorded deposit: %w", err)
		}
		if parsed, err := time.Parse(time.RFC3339, paidAt); err == nil {
			r.paidOn = parsed.In(domain.Taipei).Format(time.DateOnly)
		}
		batch := recordedBatch{id: batchID, paidOn: r.paidOn, tail: r.tail}
		if at, ok := batchIndex[batch]; ok && batchID != 0 {
			recorded[at].amount += r.amount
			recorded[at].Name += "、" + r.Name
			continue
		}
		batchIndex[batch] = len(recorded)
		recorded = append(recorded, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate recorded deposits: %w", err)
	}
	return recorded, nil
}
