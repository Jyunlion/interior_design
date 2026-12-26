package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type WorkloadStage string

const (
	WorkloadLead     WorkloadStage = "lead"
	WorkloadDesign   WorkloadStage = "design"
	WorkloadBuild    WorkloadStage = "build"
	WorkloadFinished WorkloadStage = "finished"
)

type OfferBasis string

const (
	OfferFromQuote    OfferBasis = "quote"
	OfferFromEstimate OfferBasis = "estimate"
	OfferFromBudget   OfferBasis = "budget"
)

type OfferedInstallment struct {
	Name            string `json:"name"`
	Amount          int64  `json:"amount"`
	RetentionMonths int    `json:"retentionMonths"`
}

type WorkloadOffer struct {
	Basis        OfferBasis           `json:"basis"`
	Total        int64                `json:"total"`
	Cost         int64                `json:"cost,omitempty"`
	Installments []OfferedInstallment `json:"installments"`
}

type WorkloadRow struct {
	Kind        LeadKind       `json:"kind"`
	ID          int64          `json:"id"`
	Name        string         `json:"name"`
	Stage       WorkloadStage  `json:"stage"`
	DesignFrom  string         `json:"designFrom,omitempty"`
	DesignTo    string         `json:"designTo,omitempty"`
	BuildFrom   string         `json:"buildFrom,omitempty"`
	BuildTo     string         `json:"buildTo,omitempty"`
	FinishMonth string         `json:"finishMonth,omitempty"`
	Offer       *WorkloadOffer `json:"offer,omitempty"`
}

type Workload struct {
	Today  string            `json:"today"`
	Rows   []WorkloadRow     `json:"rows"`
	Habits domain.CaseHabits `json:"habits"`
}

const (
	habitCases = `SELECT id FROM ` + realCases + ` finished WHERE accepted_at IS NOT NULL ORDER BY accepted_at DESC, id DESC LIMIT 12`

	constructionInstallments = `(SELECT COALESCE(json_agg(json_build_object('name', m.name, 'retentionMonths', m.retention_months, 'requestedAt', m.requested_at,
		'amount', m.amount - COALESCE((SELECT SUM(a.amount) FROM payment_adjustments a WHERE a.milestone_id = m.id), 0)) ORDER BY m.position, m.id), '[]')::text
		FROM payment_milestones m WHERE m.case_id = c.id AND m.kind = '` + string(MilestoneConstruction) + `')`

	unsignedQuoteOffer = `(SELECT json_build_object('basis', '` + string(OfferFromQuote) + `', 'total', q.total, 'installments', json_build_array(),
		'cost', (SELECT CASE WHEN bool_or(li.unit_cost = 0 AND li.quantity_milli * li.unit_price > 0) THEN 0
			ELSE COALESCE(SUM(ROUND(li.quantity_milli * li.unit_cost / 1000.0)), 0) END FROM line_items li WHERE li.owner_kind = '` + string(ownerQuote) + `' AND li.owner_id = q.id))::text
		FROM quotes q WHERE q.case_id = c.id AND q.total > 0 AND q.status IN ('` + string(QuoteDraft) + `', '` + string(QuoteSent) + `') ORDER BY q.version DESC LIMIT 1)`
)

type storedInstallment struct {
	OfferedInstallment
	RequestedAt *string `json:"requestedAt"`
}

func (s *Store) Workload(ctx context.Context) (Workload, error) {
	load := Workload{Today: s.today()}
	var cases, intakes []WorkloadRow
	var past []domain.PastCase
	var costs []caseCosts
	studio := Studio{}
	err := s.Together(ctx,
		readInto(&cases, s.workloadCases),
		readInto(&intakes, s.workloadIntakes),
		readInto(&past, s.pastCases),
		readInto(&costs, func(ctx context.Context) ([]caseCosts, error) {
			return s.listCaseCosts(ctx, `c.id IN (`+habitCases+`)`)
		}),
		readInto(&studio, s.GetStudio))
	if err != nil {
		return Workload{}, err
	}
	load.Rows = append(cases, intakes...)
	load.Habits = domain.CaseHabitsOf(withCosts(past, costs), studio.TargetMarginPercent)
	return load, nil
}

func withCosts(past []domain.PastCase, costs []caseCosts) []domain.PastCase {
	costOf := make(map[int64]caseCosts, len(costs))
	for _, c := range costs {
		costOf[c.caseID] = c
	}
	for i := range past {
		c := costOf[past[i].ID]
		past[i].Cost = domain.CaseProfitOf(c.input).Cost
		if c.Quote != nil {
			past[i].Total = c.Quote.Total
		}
		for _, change := range c.Changes {
			past[i].Total += change.Total
		}
	}
	return past
}

func (s *Store) pastCases(ctx context.Context) ([]domain.PastCase, error) {
	past := []domain.PastCase{}
	err := eachRow(ctx, s.db, "past cases",
		`SELECT c.id, COALESCE((SELECT MIN(a.starts_on) FROM `+siteVisits+` a WHERE a.case_id = c.id), c.start_on), COALESCE(c.construction_finished_at, c.accepted_at), `+constructionInstallments+`,
		   (SELECT COALESCE(json_agg(json_build_object('on', e.paid_on, 'amount', e.amount, 'material', EXISTS (SELECT 1 FROM material_orders mo WHERE mo.expense_id = e.id)) ORDER BY e.id), '[]')::text
		    FROM case_expenses e WHERE e.case_id = c.id AND NOT e.reimbursable AND e.paid = 1 AND e.paid_on IS NOT NULL)
		 FROM cases c WHERE c.id IN (`+habitCases+`) ORDER BY c.accepted_at DESC, c.id DESC`, nil,
		func(row rowScanner) error {
			var found domain.PastCase
			var finishedAt sql.NullString
			var installments, payments string
			if err := row.Scan(&found.ID, &found.StartOn, &finishedAt, &installments, &payments); err != nil {
				return err
			}
			found.FinishOn = taipeiDayOf(finishedAt)
			stored, err := decodeInstallments(installments)
			if err != nil {
				return err
			}
			for _, installment := range stored {
				asked := domain.PastInstallment{Name: installment.Name, Amount: installment.Amount, RetentionMonths: installment.RetentionMonths}
				if installment.RequestedAt != nil {
					asked.RequestedOn = taipeiDayOf(sql.NullString{String: *installment.RequestedAt, Valid: true})
				}
				found.Installments = append(found.Installments, asked)
			}
			if err := json.Unmarshal([]byte(payments), &found.Payments); err != nil {
				return fmt.Errorf("decode past payments: %w", err)
			}
			past = append(past, found)
			return nil
		})
	return past, err
}

func decodeInstallments(raw string) ([]storedInstallment, error) {
	var stored []storedInstallment
	if err := json.Unmarshal([]byte(raw), &stored); err != nil {
		return nil, fmt.Errorf("decode installments: %w", err)
	}
	return stored, nil
}

type workloadScan struct {
	WorkloadRow
	signed, started, finished            bool
	firstVisitOn, lastVisitOn            string
	planned                              string
	offer                                sql.NullString
	estimate, budget                     int64
	agreed                               domain.DesignDaysTerms
	signedAt, firstSignedAt, firstPaidAt sql.NullString
	firstStepOn, lastStepOn              string
}

func (s *Store) workloadCases(ctx context.Context) ([]WorkloadRow, error) {
	rows := []WorkloadRow{}
	err := eachRow(ctx, s.db, "workload cases",
		`SELECT c.id, c.name, c.start_on, c.finish_on, EXISTS (SELECT 1 FROM quotes q WHERE q.case_id = c.id AND q.status = ?),
		   COALESCE(visits.first_on <= ?, false), c.construction_finished_at IS NOT NULL, COALESCE(visits.first_on, ''), COALESCE(visits.last_on, ''),
		   `+constructionInstallments+`, `+unsignedQuoteOffer+`,
		   COALESCE((SELECT (e.low_total + e.high_total) / 2 FROM case_estimates e WHERE e.case_id = c.id AND e.high_total > 0 ORDER BY e.version DESC LIMIT 1), 0), c.budget,
		   COALESCE(da.expected_days, 0), COALESCE(da.terms, ''), da.confirmed_at,
		   (SELECT MIN(f.confirmed_at) FROM design_agreements f WHERE f.case_id = c.id AND f.status = da.status),
		   (SELECT MIN(m.paid_at) FROM payment_milestones m WHERE m.case_id = c.id AND m.design_agreement_id IS NOT NULL),
		   COALESCE((SELECT MIN(ds.due_on) FROM design_steps ds WHERE ds.case_id = c.id AND ds.skipped_at IS NULL), ''),
		   COALESCE((SELECT MAX(ds.due_on) FROM design_steps ds WHERE ds.case_id = c.id AND `+openDesignStep+`), ''),
		   COALESCE((SELECT i.finish_by FROM client_intakes i WHERE i.case_id = c.id LIMIT 1), '')
		 FROM `+realCases+` c
		 LEFT JOIN LATERAL (SELECT MIN(a.starts_on) AS first_on, MAX(a.ends_on) AS last_on FROM `+siteVisits+` a WHERE a.case_id = c.id) visits ON true
		 LEFT JOIN LATERAL (SELECT * FROM design_agreements a WHERE a.case_id = c.id AND a.status = ? ORDER BY a.version DESC LIMIT 1) da ON true
		 WHERE c.archived_at IS NULL AND c.accepted_at IS NULL ORDER BY c.id`,
		[]any{QuoteConfirmed, s.today(), DesignAgreementConfirmed},
		func(row rowScanner) error {
			found := workloadScan{WorkloadRow: WorkloadRow{Kind: LeadCase}}
			if err := row.Scan(&found.ID, &found.Name, &found.BuildFrom, &found.BuildTo, &found.signed, &found.started, &found.finished, &found.firstVisitOn, &found.lastVisitOn,
				&found.planned, &found.offer, &found.estimate, &found.budget, &found.agreed.Days, &found.agreed.Terms, &found.signedAt, &found.firstSignedAt, &found.firstPaidAt,
				&found.firstStepOn, &found.lastStepOn, &found.FinishMonth); err != nil {
				return err
			}
			settled, err := found.row()
			rows = append(rows, settled)
			return err
		})
	return rows, err
}

func (found workloadScan) row() (WorkloadRow, error) {
	row := found.WorkloadRow
	row.BuildFrom, row.BuildTo = cmp.Or(found.firstVisitOn, row.BuildFrom), max(found.lastVisitOn, row.BuildTo)
	switch {
	case found.finished:
		row.Stage = WorkloadFinished
	case found.signed || found.started:
		row.Stage = WorkloadBuild
	case found.signedAt.Valid:
		row.Stage = WorkloadDesign
	default:
		row.Stage = WorkloadLead
	}
	if row.Stage == WorkloadDesign || row.Stage == WorkloadLead {
		found.addDesign(&row)
	}
	if found.signed {
		return row, nil
	}
	return row, found.addOffer(&row)
}

func (found workloadScan) addDesign(row *WorkloadRow) {
	agreed := found.agreed
	agreed.SignedOn, agreed.FirstSignedOn, agreed.FirstFeeOn = taipeiDayOf(found.signedAt), taipeiDayOf(found.firstSignedAt), taipeiDayOf(found.firstPaidAt)
	row.DesignFrom, row.DesignTo = found.firstStepOn, found.lastStepOn
	if agreed.SignedOn != "" {
		row.DesignFrom = earliest(found.firstStepOn, agreed.FirstSignedOn)
	}
	if end, ok := domain.AgreedDesignEndOf(agreed); ok && row.DesignTo == "" {
		row.DesignTo = end.EndOn
	}
}

func (found workloadScan) addOffer(row *WorkloadRow) error {
	offer := WorkloadOffer{Installments: []OfferedInstallment{}}
	switch {
	case found.offer.Valid:
		if err := json.Unmarshal([]byte(found.offer.String), &offer); err != nil {
			return fmt.Errorf("decode quote offer: %w", err)
		}
		planned, err := decodeInstallments(found.planned)
		if err != nil {
			return err
		}
		for _, installment := range planned {
			offer.Installments = append(offer.Installments, installment.OfferedInstallment)
		}
	case found.estimate > 0:
		offer.Basis, offer.Total = OfferFromEstimate, found.estimate
	case found.budget > 0:
		offer.Basis, offer.Total = OfferFromBudget, found.budget
	default:
		return nil
	}
	row.Offer = &offer
	return nil
}

func (s *Store) workloadIntakes(ctx context.Context) ([]WorkloadRow, error) {
	rows := []WorkloadRow{}
	err := eachRow(ctx, s.db, "workload intakes",
		`SELECT id, COALESCE(NULLIF(contact_name, ''), label), budget, finish_by FROM client_intakes WHERE `+openIntakeLead+` AND submitted_at IS NOT NULL ORDER BY id`, nil,
		func(scanned rowScanner) error {
			row := WorkloadRow{Kind: LeadIntake, Stage: WorkloadLead}
			var budget int64
			err := scanned.Scan(&row.ID, &row.Name, &budget, &row.FinishMonth)
			row.Name = strings.TrimSpace(row.Name)
			if budget > 0 {
				row.Offer = &WorkloadOffer{Basis: OfferFromBudget, Total: budget, Installments: []OfferedInstallment{}}
			}
			rows = append(rows, row)
			return err
		})
	return rows, err
}
