package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

type CrewLastPay struct {
	Amount   int64  `json:"amount"`
	Trade    string `json:"trade"`
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	StartsOn string `json:"startsOn"`
	PerDay   bool   `json:"perDay"`
}

func (s *Store) LastCrewAgreedPay(ctx context.Context, caseID int64, crewName, trade string) (*CrewLastPay, error) {
	crewName = strings.TrimSpace(crewName)
	if crewName == "" {
		return nil, nil
	}
	var last CrewLastPay
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(a.agreed_pay, a.day_rate), a.trade, a.case_id, c.name, a.starts_on, a.day_rate IS NOT NULL
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		 WHERE (a.agreed_pay IS NOT NULL OR a.day_rate IS NOT NULL) AND (a.crew_name = ? OR EXISTS (
		   SELECT 1 FROM crew_contacts k WHERE (k.name = ? OR ? = ANY(`+crewAliasesOf+`)) AND `+crewContactMatch+`))
		 ORDER BY (TRIM(a.trade) = ?) DESC, (a.case_id = ?) DESC, a.starts_on DESC, a.id DESC
		 LIMIT 1`,
		crewName, crewName, crewName, strings.TrimSpace(trade), caseID).
		Scan(&last.Amount, &last.Trade, &last.CaseID, &last.CaseName, &last.StartsOn, &last.PerDay)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("last crew agreed pay: %w", err)
	}
	return &last, nil
}

func (s *Store) crewContactLastPays(ctx context.Context, contactID int64) ([]CrewLastPay, error) {
	pays := []CrewLastPay{}
	err := eachRow(ctx, s.db, "crew contact last pays",
		`SELECT amount, trade, case_id, case_name, starts_on, per_day FROM (
		   SELECT DISTINCT ON (TRIM(a.trade)) COALESCE(a.agreed_pay, a.day_rate) AS amount, TRIM(a.trade) AS trade, a.case_id, c.name AS case_name, a.starts_on,
		          a.day_rate IS NOT NULL AS per_day
		   FROM crew_contacts k JOIN crew_assignments a ON `+crewContactMatch+` JOIN cases c ON c.id = a.case_id
		   WHERE k.id = ? AND (a.agreed_pay IS NOT NULL OR a.day_rate IS NOT NULL)
		   ORDER BY TRIM(a.trade), a.starts_on DESC, a.id DESC
		 ) last ORDER BY starts_on DESC, trade`,
		[]any{contactID},
		func(row rowScanner) error {
			var pay CrewLastPay
			if err := row.Scan(&pay.Amount, &pay.Trade, &pay.CaseID, &pay.CaseName, &pay.StartsOn, &pay.PerDay); err != nil {
				return err
			}
			pays = append(pays, pay)
			return nil
		})
	return pays, err
}
