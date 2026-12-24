package store

import (
	"context"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewLastPay struct {
	Amount   int64  `json:"amount"`
	Trade    string `json:"trade"`
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	StartsOn string `json:"startsOn"`
	PerDay   bool   `json:"perDay"`

	FromPriceQuote bool `json:"fromPriceQuote"`
}

func (s *Store) LastCrewAgreedPay(ctx context.Context, caseID int64, crewName, trade string) (*CrewLastPay, error) {
	crewName = strings.TrimSpace(crewName)
	if crewName == "" {
		return nil, nil
	}
	var first, sameTrade *CrewLastPay
	err := eachRow(ctx, s.db, "last crew agreed pay",
		`SELECT COALESCE(a.agreed_pay, a.day_rate), a.trade, a.case_id, c.name, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.day_rate IS NOT NULL
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		 WHERE (NOT c.is_sample OR c.id = ?) AND (a.agreed_pay IS NOT NULL OR a.day_rate IS NOT NULL) AND (a.crew_name = ? OR EXISTS (
		   SELECT 1 FROM crew_contacts k WHERE (k.name = ? OR ? = ANY(`+crewAliasesOf+`)) AND `+crewContactMatch+`))
		 ORDER BY (a.case_id = ?) DESC, a.starts_on DESC, a.id DESC`,
		[]any{caseID, crewName, crewName, crewName, caseID},
		func(row rowScanner) error {
			var pay CrewLastPay
			if err := row.Scan(&pay.Amount, &pay.Trade, &pay.CaseID, &pay.CaseName, scanEntryDay(&pay.StartsOn), &pay.PerDay); err != nil {
				return err
			}
			if first == nil {
				first = &pay
			}
			if sameTrade == nil && domain.SameTrade(pay.Trade, trade) {
				sameTrade = &pay
			}
			return nil
		})
	if err != nil {
		return nil, err
	}
	if sameTrade != nil && sameTrade.CaseID == caseID {
		return sameTrade, nil
	}
	used, err := s.usedCrewPrice(ctx, caseID, crewName, trade)
	if err != nil || used != nil {
		return used, err
	}
	if sameTrade != nil {
		return sameTrade, nil
	}
	return first, nil
}

func (s *Store) crewContactLastPays(ctx context.Context, contactID int64) ([]CrewLastPay, error) {
	pays := []CrewLastPay{}
	seen := map[string]bool{}
	err := eachRow(ctx, s.db, "crew contact last pays",
		`SELECT COALESCE(a.agreed_pay, a.day_rate), TRIM(a.trade), a.case_id, c.name, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.day_rate IS NOT NULL
		 FROM crew_contacts k JOIN crew_assignments a ON `+crewContactMatch+` JOIN `+realCases+` c ON c.id = a.case_id
		 WHERE k.id = ? AND (a.agreed_pay IS NOT NULL OR a.day_rate IS NOT NULL)
		 ORDER BY a.starts_on DESC, a.id DESC`,
		[]any{contactID},
		func(row rowScanner) error {
			var pay CrewLastPay
			if err := row.Scan(&pay.Amount, &pay.Trade, &pay.CaseID, &pay.CaseName, scanEntryDay(&pay.StartsOn), &pay.PerDay); err != nil {
				return err
			}
			if key := domain.TradeKey(pay.Trade); !seen[key] {
				seen[key] = true
				pays = append(pays, pay)
			}
			return nil
		})
	slices.SortStableFunc(pays, func(a, b CrewLastPay) int {
		if a.StartsOn != b.StartsOn {
			return strings.Compare(b.StartsOn, a.StartsOn)
		}
		return strings.Compare(a.Trade, b.Trade)
	})
	return pays, err
}
