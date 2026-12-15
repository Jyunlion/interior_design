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
}

func (s *Store) LastCrewAgreedPay(ctx context.Context, caseID int64, crewName, trade string) (*CrewLastPay, error) {
	crewName = strings.TrimSpace(crewName)
	if crewName == "" {
		return nil, nil
	}
	var last CrewLastPay
	err := s.db.QueryRowContext(ctx,
		`SELECT a.agreed_pay, a.trade, a.case_id, c.name, a.starts_on
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		 WHERE a.agreed_pay IS NOT NULL AND (a.crew_name = ? OR EXISTS (
		   SELECT 1 FROM crew_contacts k WHERE (k.name = ? OR ? = ANY(`+crewAliasesOf+`)) AND `+crewContactMatch+`))
		 ORDER BY (TRIM(a.trade) = ?) DESC, (a.case_id = ?) DESC, a.starts_on DESC, a.id DESC
		 LIMIT 1`,
		crewName, crewName, crewName, strings.TrimSpace(trade), caseID).
		Scan(&last.Amount, &last.Trade, &last.CaseID, &last.CaseName, &last.StartsOn)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("last crew agreed pay: %w", err)
	}
	return &last, nil
}
