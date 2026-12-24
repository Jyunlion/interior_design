package store

import (
	"database/sql"
	"encoding/json"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewClaimPay struct {
	Agreed     *int64 `json:"agreed"`
	DayRate    *int64 `json:"dayRate"`
	WorkerDays int64  `json:"workerDays"`
	Charged    int64  `json:"charged"`
	Paid       int64  `json:"paid"`
	Elsewhere  int64  `json:"elsewhere"`

	Stages []domain.CrewPayStage `json:"stages,omitempty"`
}

const crewChargedPayOf = `(SELECT COALESCE(SUM(COALESCE(charged.amount, asked.amount)), 0) FROM crew_claims asked LEFT JOIN case_expenses charged ON charged.id = asked.expense_id
	WHERE asked.crew_assignment_id = a.id AND asked.status IN ('` + string(CrewClaimPending) + `', '` + string(CrewClaimRecorded) + `')`

const crewChargedPay = crewChargedPayOf + `)`

func crewClaimPayColumns(claimID string) string {
	return `a.agreed_pay, a.day_rate, (SELECT COALESCE(SUM(d.workers), 0) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id), ` + crewChargedPayOf + ` AND (asked.status = '` + string(CrewClaimRecorded) + `' OR asked.id <= ` + claimID + `)),
	(SELECT COALESCE(SUM(settled.amount), 0) FROM crew_claims asked JOIN case_expenses settled ON settled.id = asked.expense_id WHERE asked.crew_assignment_id = a.id AND settled.paid = 1),
	COALESCE((SELECT CAST(json_agg(json_build_object('trade', e.trade, 'amount', e.amount)) AS TEXT) FROM case_expenses e
		WHERE e.case_id = a.case_id AND NOT e.reimbursable AND a.crew_name <> '' AND NOT EXISTS (SELECT 1 FROM crew_claims linked WHERE linked.expense_id = e.id)
			AND (btrim(e.payee) = a.crew_name OR EXISTS (SELECT 1 FROM crew_contacts k WHERE ` + crewPayeeMatch + ` AND ` + crewContactMatch + `))), ''),
	COALESCE((SELECT CAST(json_agg(json_build_object('series', w.series, 'total', w.total, 'terms', w.terms) ORDER BY w.series, w.version) AS TEXT)
		FROM crew_work_orders w WHERE w.crew_assignment_id = a.id AND w.confirmed_at IS NOT NULL), '[]')`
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
	agreed, dayRate           sql.NullInt64
	workerDays, charged, paid int64
	elsewhere, workOrders     string
}

func (scan *crewClaimPayScan) targets() []any {
	return []any{&scan.agreed, &scan.dayRate, &scan.workerDays, &scan.charged, &scan.paid, &scan.elsewhere, &scan.workOrders}
}

func (scan crewClaimPayScan) of(trade string) (CrewClaimPay, error) {
	pay := CrewClaimPay{DayRate: nullableID(scan.dayRate), WorkerDays: scan.workerDays, Charged: scan.charged, Paid: scan.paid}
	terms := CrewAssignmentInput{AgreedPay: nullableID(scan.agreed), DayRate: pay.DayRate}
	if agreed, known := terms.agreedPayFor(scan.workerDays); known {
		pay.Agreed = &agreed
	}
	var err error
	if pay.Elsewhere, err = recordedLabor(scan.elsewhere, trade); err != nil {
		return pay, err
	}
	pay.Stages, err = confirmedPayStages(scan.workOrders)
	return pay, err
}
