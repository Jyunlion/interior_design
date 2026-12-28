package store

import (
	"context"
	"fmt"
)

type ClientLimitInput struct {
	Limit    int64 `json:"limit"`
	AsBudget bool  `json:"asBudget"`
}

func (s *Store) SetClientLimit(ctx context.Context, caseID int64, input ClientLimitInput) (ClientLimitInput, error) {
	if input.Limit <= 0 || input.Limit > maxCaseBudget {
		return ClientLimitInput{}, fmt.Errorf("%w: the client's limit is out of range", ErrInvalid)
	}
	return input, s.inTx(ctx, func(tx *Tx) error {
		result, err := tx.ExecContext(ctx, `UPDATE cases SET client_limit = ?, budget = CASE WHEN ? THEN ? ELSE budget END WHERE id = ?`, input.Limit, input.AsBudget, input.Limit, caseID)
		if err != nil {
			return fmt.Errorf("remember the client's limit: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}
