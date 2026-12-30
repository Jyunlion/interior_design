package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewClaimPay struct {
	Agreed     *int64 `json:"agreed"`
	DayRate    *int64 `json:"dayRate"`
	WorkerDays int64  `json:"workerDays"`
	Charged    int64  `json:"charged"`
	Direct     int64  `json:"direct"`
	Recorded   int64  `json:"recorded"`
	Paid       int64  `json:"paid"`
	Elsewhere  int64  `json:"elsewhere"`

	Stages []domain.CrewPayStage `json:"stages,omitempty"`

	PhoneAgreements []PhoneAgreement `json:"phoneAgreements,omitempty"`
}

const crewChargedPayOf = `(SELECT COALESCE(SUM(COALESCE(charged.amount, asked.amount)), 0) FROM crew_claims asked LEFT JOIN case_expenses charged ON charged.id = asked.expense_id
	WHERE asked.crew_assignment_id = a.id AND asked.status IN ('` + string(CrewClaimPending) + `', '` + string(CrewClaimRecorded) + `')`

const crewChargedPay = crewChargedPayOf + `)`

const crewRecordedPayOf = `(SELECT COALESCE(SUM(settled.amount), 0) FROM crew_claims asked JOIN case_expenses settled ON settled.id = asked.expense_id WHERE asked.crew_assignment_id = a.id`

const crewRecordedPayColumns = crewRecordedPayOf + `), ` + crewRecordedPayOf + ` AND settled.paid = 1)`

const crewOwnNames = `(ARRAY[a.crew_name] || COALESCE((SELECT ARRAY[k.name] || ` + crewAliasesOf + ` FROM crew_contacts k
	WHERE a.crew_name = k.name OR a.crew_name = ANY(` + crewAliasesOf + `) LIMIT 1), '{}'))`

const crewContactNames = `SELECT unnest(k.name || ` + crewAliasesOf + `) FROM crew_contacts k WHERE `

const crewVisitsMaybePaidBy = `(SELECT json_agg(json_build_object('id', a.id, 'trade', a.trade)) FROM crew_assignments a
	WHERE a.case_id = e.case_id AND (a.crew_name = '' OR a.crew_name = btrim(e.payee) OR a.crew_name = ANY(ARRAY(` + crewContactNames + crewPayeeMatch + `))
		OR a.crew_phone <> '' AND regexp_replace(a.crew_phone, '[^0-9]', '', 'g') = ANY(ARRAY(SELECT NULLIF(regexp_replace(k.phone, '[^0-9]', '', 'g'), '') FROM crew_contacts k WHERE ` + crewPayeeMatch + `))))`

const crewDirectExpenses = `COALESCE((SELECT CAST(json_agg(json_build_object('trade', e.trade, 'amount', e.amount, 'paid', e.paid = 1, 'visits', ` + crewVisitsMaybePaidBy + `)) AS TEXT)
	FROM case_expenses e WHERE e.case_id = a.case_id AND NOT e.reimbursable AND a.crew_name <> '' AND btrim(e.payee) = ANY(CAST((SELECT ` + crewOwnNames + `) AS TEXT[]))
		AND NOT EXISTS (SELECT 1 FROM crew_claims linked WHERE linked.expense_id = e.id)
		AND NOT EXISTS (SELECT 1 FROM material_orders bought WHERE bought.expense_id = e.id)
		AND NOT EXISTS (SELECT 1 FROM case_deposits held WHERE held.expense_id = e.id)), '')`

type directExpense struct {
	Trade  string        `json:"trade"`
	Amount int64         `json:"amount"`
	Paid   bool          `json:"paid"`
	Visits []tradedVisit `json:"visits"`
}

type tradedVisit struct {
	ID    int64  `json:"id"`
	Trade string `json:"trade"`
}

func (expense directExpense) belongsOnlyTo(visit tradedVisit) bool {
	return domain.SameTrade(expense.Trade, visit.Trade) && !slices.ContainsFunc(expense.Visits, func(other tradedVisit) bool {
		return other.ID != visit.ID && domain.SameTrade(other.Trade, visit.Trade)
	})
}

func directPay(raw string, visit tradedVisit) (recorded, paid int64, err error) {
	if raw == "" {
		return 0, 0, nil
	}
	var expenses []directExpense
	if err := json.Unmarshal([]byte(raw), &expenses); err != nil {
		return 0, 0, fmt.Errorf("decode direct crew expenses: %w", err)
	}
	for _, expense := range expenses {
		if !expense.belongsOnlyTo(visit) {
			continue
		}
		recorded += expense.Amount
		if expense.Paid {
			paid += expense.Amount
		}
	}
	return recorded, paid, nil
}

func crewClaimPayColumns(claimID string) string {
	return `a.agreed_pay, a.day_rate, (SELECT COALESCE(SUM(d.workers), 0) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id), ` + crewChargedPayOf + ` AND (asked.status = '` + string(CrewClaimRecorded) + `' OR asked.id <= ` + claimID + `)),
	` + crewRecordedPayColumns + `,
	COALESCE((SELECT CAST(json_agg(json_build_object('trade', e.trade, 'amount', e.amount)) AS TEXT) FROM case_expenses e
		WHERE e.case_id = a.case_id AND NOT e.reimbursable AND a.crew_name <> '' AND NOT EXISTS (SELECT 1 FROM crew_claims linked WHERE linked.expense_id = e.id)
			AND (btrim(e.payee) = a.crew_name OR e.payee = ANY(ARRAY(` + crewContactNames + crewContactMatch + `)))), ''), ` + crewDirectExpenses + `,
	COALESCE((SELECT CAST(json_agg(json_build_object('series', w.series, 'total', w.total, 'terms', w.terms) ORDER BY w.series, w.version) AS TEXT)
		FROM crew_work_orders w WHERE w.crew_assignment_id = a.id AND w.confirmed_at IS NOT NULL), '[]'), ` + visitPhoneAgreements
}

type confirmedWorkOrder struct {
	Series int    `json:"series"`
	Total  int64  `json:"total"`
	Terms  string `json:"terms"`
}

func confirmedPayStages(raw string) ([]domain.CrewPayStage, error) {
	var orders []confirmedWorkOrder
	if err := json.Unmarshal([]byte(raw), &orders); err != nil {
		return nil, fmt.Errorf("decode confirmed work orders: %w", err)
	}
	states := make([]domain.WorkOrderState, len(orders))
	for i, order := range orders {
		var terms domain.WorkOrderTerms
		if err := json.Unmarshal([]byte(order.Terms), &terms); err != nil {
			return nil, fmt.Errorf("decode confirmed work order terms: %w", err)
		}
		states[i] = domain.WorkOrderState{Series: order.Series, Total: order.Total, Confirmed: true, Payment: terms.Payment, PayStages: terms.PayStages}
	}
	return domain.AgreedPaySplit(states).Stages, nil
}

type crewClaimPayScan struct {
	agreed, dayRate                     sql.NullInt64
	workerDays, charged, recorded, paid int64
	unlinked, direct                    string
	workOrders                          string
	phoneAgreements                     string
}

func (scan *crewClaimPayScan) targets() []any {
	return []any{&scan.agreed, &scan.dayRate, &scan.workerDays, &scan.charged, &scan.recorded, &scan.paid, &scan.unlinked, &scan.direct, &scan.workOrders, &scan.phoneAgreements}
}

func (scan crewClaimPayScan) of(visit tradedVisit) (CrewClaimPay, error) {
	pay := CrewClaimPay{DayRate: nullableID(scan.dayRate), WorkerDays: scan.workerDays, Charged: scan.charged, Recorded: scan.recorded, Paid: scan.paid}
	terms := CrewAssignmentInput{AgreedPay: nullableID(scan.agreed), DayRate: pay.DayRate}
	if agreed, known := terms.agreedPayFor(scan.workerDays); known {
		pay.Agreed = &agreed
	}
	unlinked, err := recordedLabor(scan.unlinked, visit.Trade)
	if err != nil {
		return pay, err
	}
	direct, directPaid, err := directPay(scan.direct, visit)
	if err != nil {
		return pay, err
	}
	pay.Direct, pay.Elsewhere = direct, unlinked-direct
	pay.Recorded += direct
	pay.Paid += directPaid
	if pay.Stages, err = confirmedPayStages(scan.workOrders); err != nil {
		return pay, err
	}
	pay.PhoneAgreements, err = decodePhoneAgreements(scan.phoneAgreements)
	return pay, err
}

type CrewPayStanding struct {
	Recorded int64 `json:"recorded"`
	Paid     int64 `json:"paid"`
}

func (a CrewAssignment) PayStanding() CrewPayStanding {
	return CrewPayStanding{Recorded: a.recordedPay, Paid: a.paidPay}
}

func (a CrewAssignment) AwaitsPay() bool {
	return a.DoneAt != nil && a.CalledOffAt == nil && a.AgreedPay == nil && a.DayRate == nil && len(a.WorkOrders) == 0 && a.ChargedPay+a.DirectPay == 0
}
