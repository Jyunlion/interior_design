package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const settlementContractsQuery = `SELECT target.id, q.version, q.total, q.discount, q.design_credit, q.tax,
	(SELECT CAST(json_agg(json_build_object('number', o.number, 'title', o.title, 'total', o.total, 'decidedAt', o.decided_at) ORDER BY o.number) AS TEXT)
	   FROM change_orders o WHERE o.case_id = target.id AND o.status = ?),
	(SELECT CAST(json_agg(json_build_object('spentOn', e.spent_on, 'payee', e.payee, 'note', e.note, 'amount', e.amount) ORDER BY e.spent_on, e.id) AS TEXT)
	   FROM case_expenses e WHERE e.case_id = target.id AND e.reimbursable),
	(SELECT CAST(json_agg(json_build_object('refundedOn', r.refunded_on, 'amount', r.amount, 'method', r.method, 'accountLast5', r.account_last5) ORDER BY r.refunded_on, r.id) AS TEXT)
	   FROM client_refunds r WHERE r.case_id = target.id)
 FROM cases target
 LEFT JOIN LATERAL (SELECT version, total, discount, design_credit, tax FROM quotes WHERE case_id = target.id AND status = ? ORDER BY version DESC LIMIT 1) q ON TRUE
 WHERE target.id = ANY(?)`

type settlementChangeRow struct {
	domain.SettlementChange
	DecidedAt *string `json:"decidedAt"`
}

func settlementContracts(ctx context.Context, q queryer, caseIDs []int64, inputs map[int64]*settlementInputs) error {
	return eachRow(ctx, q, "settlement contracts", settlementContractsQuery, []any{ChangeOrderApproved, QuoteConfirmed, caseIDs},
		func(row rowScanner) error {
			var caseID int64
			var version, total, discount, credit, tax sql.NullInt64
			var changesJSON, advancesJSON, refundsJSON sql.NullString
			if err := row.Scan(&caseID, &version, &total, &discount, &credit, &tax, &changesJSON, &advancesJSON, &refundsJSON); err != nil {
				return err
			}
			in := inputs[caseID]
			if version.Valid {
				in.quote = &domain.SettlementQuote{Version: version.Int64, Subtotal: total.Int64 + discount.Int64 + credit.Int64 - tax.Int64,
					Total: total.Int64, Discount: discount.Int64, Credit: credit.Int64, Tax: tax.Int64}
			}
			var changes []settlementChangeRow
			if err := decodeJSONColumn(changesJSON, &changes); err != nil {
				return err
			}
			for _, change := range changes {
				if change.DecidedAt != nil {
					change.DecidedOn = taipeiDate(parseTime(sql.NullString{String: *change.DecidedAt, Valid: true}))
				}
				in.changes = append(in.changes, change.SettlementChange)
			}
			if err := decodeJSONColumn(advancesJSON, &in.advances); err != nil {
				return err
			}
			return decodeJSONColumn(refundsJSON, &in.refunds)
		})
}

func decodeJSONColumn(column sql.NullString, target any) error {
	if !column.Valid {
		return nil
	}
	if err := json.Unmarshal([]byte(column.String), target); err != nil {
		return fmt.Errorf("decode json column: %w", err)
	}
	return nil
}
