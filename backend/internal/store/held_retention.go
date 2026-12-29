package store

import (
	"context"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type HeldRetention struct {
	Amount int64  `json:"amount"`
	Months int    `json:"months"`
	DueOn  string `json:"dueOn,omitempty"`
}

func (s *Store) HeldRetention(ctx context.Context, caseID int64) (*HeldRetention, error) {
	var settlement domain.Settlement
	var c Case
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			settlement, _, err = computeSettlement(ctx, s.db, caseID)
			return err
		},
		readOf(&c, caseID, s.GetCase))
	if err != nil || settlement.RetentionHeld == 0 {
		return nil, err
	}
	months := settlement.Retention[0].RetentionMonths
	for _, item := range settlement.Retention {
		months = min(months, item.RetentionMonths)
	}
	held := &HeldRetention{Amount: settlement.RetentionHeld, Months: months}
	if c.AcceptedAt != nil {
		held.DueOn = domain.RetentionDueOn(*c.AcceptedAt, months).Format(time.DateOnly)
	}
	return held, nil
}
