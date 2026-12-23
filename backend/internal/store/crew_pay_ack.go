package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

type CrewPayAck struct {
	At     time.Time `json:"at"`
	By     string    `json:"by"`
	Amount int64     `json:"amount"`
	PerDay bool      `json:"perDay"`
}

type CrewPayAckInput struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
	PerDay bool   `json:"perDay"`
}

func crewPayAck(at sql.NullString, by string, amount sql.NullInt64, perDay bool) *CrewPayAck {
	when := parseTime(at)
	if when == nil || !amount.Valid {
		return nil
	}
	return &CrewPayAck{At: *when, By: by, Amount: amount.Int64, PerDay: perDay}
}

func (s *Store) AcknowledgeCrewPay(ctx context.Context, id int64, input CrewPayAckInput) (CrewAssignment, error) {
	name, err := signerName(input.Name)
	if err != nil {
		return CrewAssignment{}, err
	}
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if current.AgreedPay == nil && current.DayRate == nil {
		return CrewAssignment{}, fmt.Errorf("%w: no agreed pay to acknowledge", ErrWrongState)
	}
	column := "agreed_pay"
	if input.PerDay {
		column = "day_rate"
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_assignments SET pay_acked_at = ?, pay_acked_by = ?, pay_acked_amount = `+column+`, pay_acked_per_day = ? WHERE id = ? AND `+column+` = ?`,
		s.timestamp(), name, input.PerDay, id, input.Amount)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("acknowledge crew pay: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewAssignment{}, fmt.Errorf("%w: agreed pay changed", ErrContentChanged)
	}
	return s.GetCrewAssignment(ctx, id)
}
