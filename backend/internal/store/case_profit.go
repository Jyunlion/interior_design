package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CaseProfitReport struct {
	domain.CaseProfit
	DesignFeeTotal int64              `json:"designFeeTotal"`
	TargetPercent  int                `json:"targetPercent"`
	Level          domain.ProfitLevel `json:"level"`
	SeenLevel      domain.ProfitLevel `json:"seenLevel"`
}

type profitContractRow struct {
	Total int64             `json:"total"`
	Tax   int64             `json:"tax"`
	Items []domain.LineItem `json:"items"`
}

type profitExpenseRow struct {
	ID           int64  `json:"id"`
	Trade        string `json:"trade"`
	Payee        string `json:"payee"`
	Amount       int64  `json:"amount"`
	AssignmentID int64  `json:"assignmentId"`
	Material     bool   `json:"material"`
}

type profitLaborPriceRow struct {
	Trade    string                 `json:"trade"`
	CrewName string                 `json:"crewName"`
	Lines    []domain.CrewPriceLine `json:"lines"`
}

type profitCrewRow struct {
	ID            int64 `json:"id"`
	Done          bool  `json:"done"`
	CalledOff     bool  `json:"calledOff"`
	WorkerDays    int64 `json:"workerDays"`
	PendingClaims int64 `json:"pendingClaims"`
	LaborOnly     *bool `json:"laborOnly"`
	CrewAssignmentInput
}

type caseProfitRow struct {
	LaborPrices []profitLaborPriceRow `json:"laborPrices"`
	Advanced    []string              `json:"advanced"`

	Name       string              `json:"name"`
	AcceptedAt string              `json:"acceptedAt"`
	Learned    string              `json:"learned"`
	Completed  bool                `json:"completed"`
	SeenLevel  domain.ProfitLevel  `json:"seenLevel"`
	Target     int                 `json:"target"`
	DesignFees int64               `json:"designFees"`
	Quote      *profitContractRow  `json:"quote"`
	Changes    []profitContractRow `json:"changes"`
	Expenses   []profitExpenseRow  `json:"expenses"`
	Crews      []profitCrewRow     `json:"crews"`
	Orders     []string            `json:"orders"`
}

const profitItemsOf = `(SELECT json_agg(json_build_object('trade', li.trade, 'name', li.name, 'unit', li.unit, 'quantityMilli', li.quantity_milli, 'unitPrice', li.unit_price, 'unitCost', li.unit_cost, 'brandModel', li.brand_model)
	ORDER BY li.position) FROM line_items li WHERE li.owner_kind = `

const laborOnlyWorkOrders = `(SELECT bool_or(CAST(current.terms AS JSON)->>'withMaterials' = 'false')
	FROM (SELECT DISTINCT ON (w.series) w.terms FROM crew_work_orders w WHERE w.crew_assignment_id = a.id ORDER BY w.series, w.confirmed_at IS NULL, w.version DESC) current)`

const caseProfitColumn = `json_build_object(
	'name', c.name,
	'acceptedAt', COALESCE(c.accepted_at, ''),
	'learned', c.learned_costs,
	'completed', c.accepted_at IS NOT NULL OR c.archived_at IS NOT NULL,
	'seenLevel', c.profit_level_seen,
	'target', COALESCE((SELECT target_margin_percent FROM studio_profile WHERE id = 1), ?),
	'designFees', COALESCE((SELECT SUM(m.amount) FROM payment_milestones m WHERE m.case_id = c.id AND m.kind = '` + string(MilestoneDesign) + `'), 0),
	'quote', (SELECT json_build_object('total', q.total, 'tax', q.tax, 'items', ` + profitItemsOf + `'` + string(ownerQuote) + `' AND li.owner_id = q.id))
		FROM quotes q WHERE q.case_id = c.id AND q.status = '` + string(QuoteConfirmed) + `' ORDER BY q.version DESC LIMIT 1),
	'changes', (SELECT json_agg(json_build_object('total', o.total, 'tax', o.tax, 'items', ` + profitItemsOf + `'` + string(ownerChangeOrder) + `' AND li.owner_id = o.id)) ORDER BY o.id)
		FROM change_orders o WHERE o.case_id = c.id AND o.status = '` + string(ChangeOrderApproved) + `'),
	'expenses', (SELECT json_agg(json_build_object('id', e.id, 'trade', e.trade, 'payee', e.payee, 'amount', e.amount, 'assignmentId', COALESCE((SELECT k.crew_assignment_id FROM crew_claims k WHERE k.expense_id = e.id), 0),
			'material', EXISTS (SELECT 1 FROM material_orders mo WHERE mo.expense_id = e.id)) ORDER BY e.id)
		FROM case_expenses e WHERE e.case_id = c.id AND NOT e.reimbursable),
	'advanced', (SELECT json_agg(DISTINCT e.trade) FROM case_expenses e WHERE e.case_id = c.id AND e.reimbursable),
	'laborPrices', (SELECT json_agg(json_build_object('trade', r.trade, 'crewName', q.crew_name, 'lines', CAST(r.lines AS JSON)) ORDER BY q.id)
		FROM crew_price_quotes q JOIN crew_price_requests r ON r.id = q.request_id
		WHERE q.case_id = c.id AND q.used_revision > 0 AND CAST(NULLIF(q.answer, '') AS JSON)->>'withMaterials' = 'false'),
	'crews', (SELECT json_agg(json_build_object('id', a.id, 'trade', a.trade, 'crewName', a.crew_name, 'crewPhone', a.crew_phone, 'endsOn', a.ends_on, 'done', a.done_at IS NOT NULL, 'calledOff', a.called_off_at IS NOT NULL,
			'agreedPay', a.agreed_pay, 'dayRate', a.day_rate, 'laborOnly', ` + laborOnlyWorkOrders + `,
			'workerDays', COALESCE((SELECT SUM(d.workers) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id), 0),
			'pendingClaims', COALESCE((SELECT SUM(k.amount) FROM crew_claims k WHERE k.crew_assignment_id = a.id AND k.status = '` + string(CrewClaimPending) + `'), 0)) ORDER BY a.starts_on, a.id)
		FROM crew_assignments a WHERE a.case_id = c.id),
	'orders', (SELECT json_agg(mo.trade ORDER BY mo.id) FROM material_orders mo WHERE mo.case_id = c.id AND mo.expense_id IS NULL))`

const crewNamesQuery = `SELECT 0, CAST((SELECT json_agg(json_build_object('name', k.name, 'aliases', k.aliases, 'phone', k.phone) ORDER BY k.id) FROM crew_contacts k) AS TEXT)`

type crewNames struct {
	byName  map[string]string
	byPhone map[string]string
}

func (names crewNames) keyOf(name, phone string) string {
	plain := plainCrewName(name)
	if key, ok := names.byName[plain]; ok {
		return key
	}
	if key, ok := names.byPhone[phoneDigits(phone)]; ok {
		return key
	}
	return plain
}

func (names *crewNames) UnmarshalJSON(raw []byte) error {
	var contacts []struct {
		Name    string `json:"name"`
		Aliases string `json:"aliases"`
		Phone   string `json:"phone"`
	}
	if err := json.Unmarshal(raw, &contacts); err != nil {
		return err
	}
	names.byName, names.byPhone = map[string]string{}, map[string]string{}
	for _, contact := range contacts {
		key := plainCrewName(contact.Name)
		for _, known := range append([]string{contact.Name}, strings.Split(contact.Aliases, "\n")...) {
			if plain := plainCrewName(known); plain != "" {
				names.byName[plain] = key
			}
		}
		if digits := phoneDigits(contact.Phone); digits != "" {
			names.byPhone[digits] = key
		}
	}
	return nil
}

func (row caseProfitRow) input(names crewNames, today string) domain.CaseProfitInput {
	input := domain.CaseProfitInput{
		Completed: row.Completed, OpenOrderTrades: row.Orders, AdvancedTrades: row.Advanced,
	}
	for _, price := range row.LaborPrices {
		lines := make([]string, 0, len(price.Lines))
		for _, line := range price.Lines {
			lines = append(lines, line.Name)
		}
		input.LaborOnlyPrices = append(input.LaborOnlyPrices, domain.LaborOnlyPrice{Trade: price.Trade, Crew: names.keyOf(price.CrewName, ""), Lines: lines})
	}
	if row.Quote != nil {
		input.Quote = domain.ProfitContract{Revenue: row.Quote.Total - row.Quote.Tax, Items: row.Quote.Items}
	}
	for _, change := range row.Changes {
		input.Changes.Revenue += change.Total - change.Tax
		input.Changes.Items = append(input.Changes.Items, change.Items...)
	}
	for _, expense := range row.Expenses {
		input.Expenses = append(input.Expenses, domain.ProfitExpense{ID: expense.ID, Trade: expense.Trade, Payee: names.keyOf(expense.Payee, ""), Amount: expense.Amount, AssignmentID: expense.AssignmentID, Material: expense.Material})
	}
	for _, crew := range row.Crews {
		agreed := crew.expectedPay()
		daysOver := crew.DayRate != nil && agreed > 0 && crew.EndsOn < today
		input.Crews = append(input.Crews, domain.ProfitCrew{
			AssignmentID: crew.ID, Trade: crew.Trade, Crew: names.keyOf(crew.CrewName, crew.CrewPhone), Agreed: agreed, HasAgreement: agreed > 0,
			StillOpen: !crew.Done && !crew.CalledOff && crew.AgreedPay == nil && !daysOver, PendingClaims: crew.PendingClaims, LaborOnly: crew.LaborOnly,
		})
	}
	return input
}

func (crew profitCrewRow) expectedPay() int64 {
	if crew.CalledOff && crew.AgreedPay != nil {
		return 0
	}
	agreed, _ := crew.agreedPayFor(crew.WorkerDays)
	return agreed
}

func (row caseProfitRow) contractTotal() int64 {
	var total int64
	if row.Quote != nil {
		total = row.Quote.Total
	}
	for _, change := range row.Changes {
		total += change.Total
	}
	return total
}

func (row caseProfitRow) report(input domain.CaseProfitInput) *CaseProfitReport {
	if row.Quote == nil && len(row.Changes) == 0 {
		return nil
	}
	profit := domain.CaseProfitOf(input)
	return &CaseProfitReport{CaseProfit: profit, DesignFeeTotal: row.DesignFees, TargetPercent: row.Target, Level: profit.DropLevel(row.Target), SeenLevel: row.SeenLevel}
}

type caseCosts struct {
	caseProfitRow
	caseID int64
	input  domain.CaseProfitInput
}

func (s *Store) caseProfits(ctx context.Context, where string, args ...any) (map[int64]*CaseProfitReport, error) {
	costs, err := s.listCaseCosts(ctx, where, args...)
	if err != nil {
		return nil, err
	}
	reports := make(map[int64]*CaseProfitReport, len(costs))
	for _, c := range costs {
		reports[c.caseID] = c.report(c.input)
	}
	return reports, nil
}

func (s *Store) listCaseCosts(ctx context.Context, where string, args ...any) ([]caseCosts, error) {
	rows := map[int64]caseProfitRow{}
	var names crewNames
	query := `SELECT c.id, CAST(` + caseProfitColumn + ` AS TEXT) FROM cases c WHERE ` + where + ` UNION ALL ` + crewNamesQuery
	err := eachRow(ctx, s.db, "case profits", query, slices.Concat([]any{DefaultTargetMarginPercent}, args), func(scanned rowScanner) error {
		var caseID int64
		var raw sql.NullString
		if err := scanned.Scan(&caseID, &raw); err != nil || !raw.Valid {
			return err
		}
		if caseID == 0 {
			return json.Unmarshal([]byte(raw.String), &names)
		}
		var row caseProfitRow
		err := json.Unmarshal([]byte(raw.String), &row)
		rows[caseID] = row
		return err
	})
	if err != nil {
		return nil, err
	}
	today := s.today()
	costs := make([]caseCosts, 0, len(rows))
	for _, caseID := range slices.Sorted(maps.Keys(rows)) {
		costs = append(costs, caseCosts{caseProfitRow: rows[caseID], caseID: caseID, input: rows[caseID].input(names, today)})
	}
	return costs, nil
}

func (s *Store) CaseProfit(ctx context.Context, caseID int64) (*CaseProfitReport, error) {
	reports, err := s.caseProfits(ctx, `c.id = ?`, caseID)
	if err != nil {
		return nil, err
	}
	report, found := reports[caseID]
	if !found {
		return nil, ErrNotFound
	}
	return report, nil
}

func (s *Store) SeeCaseProfit(ctx context.Context, caseID int64) (*CaseProfitReport, error) {
	report, err := s.CaseProfit(ctx, caseID)
	if err != nil || report == nil || report.Level == report.SeenLevel {
		return report, err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE cases SET profit_level_seen = ? WHERE id = ?`, report.Level, caseID); err != nil {
		return nil, fmt.Errorf("see case profit: %w", err)
	}
	report.SeenLevel = report.Level
	return report, nil
}

func (s *Store) ListCasesWithProfit(ctx context.Context, archived bool, also ...CaseEnricher) ([]CaseWithSummary, error) {
	if archived {
		return s.ListCases(ctx, archived, also...)
	}
	var cases []CaseWithSummary
	var reports map[int64]*CaseProfitReport
	err := s.TogetherWithMain(ctx,
		readInto(&cases, func(ctx context.Context) ([]CaseWithSummary, error) { return s.ListCases(ctx, archived, also...) }),
		readInto(&reports, func(ctx context.Context) (map[int64]*CaseProfitReport, error) {
			return s.caseProfits(ctx, `c.archived_at IS NULL AND c.accepted_at IS NULL`)
		}))
	if err != nil {
		return nil, err
	}
	addProfitDrops(cases, reports)
	return cases, nil
}

func (s *Store) AddProfitDrops(ctx context.Context, cases []CaseWithSummary) error {
	building := []int64{}
	for _, c := range cases {
		if c.ArchivedAt == nil && c.AcceptedAt == nil && c.Summary.ConfirmedQuoteTotal != 0 {
			building = append(building, c.ID)
		}
	}
	if len(building) == 0 {
		return nil
	}
	reports, err := s.caseProfits(ctx, `c.id = ANY(?)`, building)
	if err != nil {
		return err
	}
	addProfitDrops(cases, reports)
	return nil
}

func addProfitDrops(cases []CaseWithSummary, reports map[int64]*CaseProfitReport) {
	for i := range cases {
		if report := reports[cases[i].ID]; report != nil && report.Level.WorseThan(report.SeenLevel) {
			cases[i].Summary.ProfitDrop = &ProfitDrop{Level: report.Level, Profit: report.Profit, Revenue: report.Revenue, TargetPercent: report.TargetPercent, AtMost: report.AtMost}
		}
	}
}

type ProfitDrop struct {
	Level         domain.ProfitLevel `json:"level"`
	Profit        int64              `json:"profit"`
	Revenue       int64              `json:"revenue"`
	TargetPercent int                `json:"targetPercent"`
	AtMost        bool               `json:"atMost,omitempty"`
}
