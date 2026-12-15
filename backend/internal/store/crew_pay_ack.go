package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

type CrewPayAck struct {
	At     time.Time `json:"at"`
	By     string    `json:"by"`
	Amount int64     `json:"amount"`
}

type CrewPayAckInput struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
}

func crewPayAck(at sql.NullString, by string, amount sql.NullInt64) *CrewPayAck {
	when := parseTime(at)
	if when == nil || !amount.Valid {
		return nil
	}
	return &CrewPayAck{At: *when, By: by, Amount: amount.Int64}
}

func (s *Store) AcknowledgeCrewPay(ctx context.Context, id int64, input CrewPayAckInput) (CrewAssignment, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return CrewAssignment{}, fmt.Errorf("%w: name is required", ErrInvalid)
	}
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if current.AgreedPay == nil {
		return CrewAssignment{}, fmt.Errorf("%w: no agreed pay to acknowledge", ErrWrongState)
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_assignments SET pay_acked_at = ?, pay_acked_by = ?, pay_acked_amount = agreed_pay WHERE id = ? AND agreed_pay = ?`,
		s.timestamp(), truncateRunes(name, 40), id, input.Amount)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("acknowledge crew pay: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewAssignment{}, fmt.Errorf("%w: agreed pay changed", ErrWrongState)
	}
	return s.GetCrewAssignment(ctx, id)
}
