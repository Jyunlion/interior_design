package store

import (
	"context"
	"fmt"
	"time"
)

const maxMaterialOrderAsks = 200

const materialOrderAskedColumn = `CASE WHEN mo.asked_expected_on = mo.expected_on THEN mo.asked_on ELSE '' END`

type MaterialOrderAsk struct {
	ID      int64  `json:"id"`
	AskedOn string `json:"askedOn"`
}

type MaterialOrdersAskedInput struct {
	Orders []MaterialOrderAsk `json:"orders"`
}

func (input MaterialOrdersAskedInput) validate(today string) error {
	if len(input.Orders) == 0 || len(input.Orders) > maxMaterialOrderAsks {
		return fmt.Errorf("%w: choose 1 to %d material orders", ErrInvalid, maxMaterialOrderAsks)
	}
	listed := map[int64]bool{}
	for _, ask := range input.Orders {
		if listed[ask.ID] {
			return fmt.Errorf("%w: material order %d is listed twice", ErrInvalid, ask.ID)
		}
		listed[ask.ID] = true
		if ask.AskedOn == "" {
			continue
		}
		if _, err := time.Parse(time.DateOnly, ask.AskedOn); err != nil || ask.AskedOn > today {
			return fmt.Errorf("%w: the day a vendor was asked must be a past YYYY-MM-DD", ErrInvalid)
		}
	}
	return nil
}

func (s *Store) SetMaterialOrdersAsked(ctx context.Context, input MaterialOrdersAskedInput) ([]MaterialOrder, error) {
	if err := input.validate(s.today()); err != nil {
		return nil, err
	}
	ids, days := make([]int64, len(input.Orders)), make([]string, len(input.Orders))
	for i, ask := range input.Orders {
		ids[i], days[i] = ask.ID, ask.AskedOn
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		result, err := tx.ExecContext(ctx,
			`UPDATE material_orders mo SET asked_on = v.day, asked_expected_on = mo.expected_on
			 FROM unnest(CAST(? AS BIGINT[]), CAST(? AS TEXT[])) AS v(id, day) WHERE mo.id = v.id`, ids, days)
		if err != nil {
			return fmt.Errorf("record when vendors were asked: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected != int64(len(ids)) {
			return ErrNotFound
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.queryMaterialOrders(ctx, `mo.id = ANY(?)`, ids)
}
