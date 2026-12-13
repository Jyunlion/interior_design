package store

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"
)

const (
	maxMeasurements         = 50
	maxMeasurementNameRunes = 20
	maxMeasurementNoteRunes = 100
	maxMeasurementSideCm    = 10000
	maxMeasurementHeightCm  = 1000
)

type MeasurementInput struct {
	Name     string `json:"name"`
	LengthCm int    `json:"lengthCm"`
	WidthCm  int    `json:"widthCm"`
	HeightCm int    `json:"heightCm"`
	Note     string `json:"note"`
}

type Measurement = MeasurementInput

func (input MeasurementInput) normalized() (MeasurementInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Note = strings.TrimSpace(input.Note)
	if input.Name == "" {
		return input, fmt.Errorf("%w: measurement name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Name) > maxMeasurementNameRunes {
		return input, fmt.Errorf("%w: measurement name must be at most 20 characters", ErrInvalid)
	}
	if input.LengthCm < 1 || input.LengthCm > maxMeasurementSideCm || input.WidthCm < 1 || input.WidthCm > maxMeasurementSideCm {
		return input, fmt.Errorf("%w: measurement length and width must be between 1 and 10000 cm", ErrInvalid)
	}
	if input.HeightCm < 0 || input.HeightCm > maxMeasurementHeightCm {
		return input, fmt.Errorf("%w: measurement height must be between 0 and 1000 cm", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxMeasurementNoteRunes {
		return input, fmt.Errorf("%w: measurement note must be at most 100 characters", ErrInvalid)
	}
	return input, nil
}

func normalizeMeasurements(inputs []MeasurementInput) ([]MeasurementInput, error) {
	if len(inputs) > maxMeasurements {
		return nil, fmt.Errorf("%w: at most 50 measurements", ErrInvalid)
	}
	result := make([]MeasurementInput, 0, len(inputs))
	for _, input := range inputs {
		item, err := input.normalized()
		if err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, nil
}

func (s *Store) ListMeasurements(ctx context.Context, caseID int64) ([]Measurement, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	items, err := s.listMeasurements(ctx, oneCase(caseID))
	return items.of(caseID), err
}

func (s *Store) listMeasurements(ctx context.Context, scope caseScope) (byCase[Measurement], error) {
	where, args := scope.filter("case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT case_id, name, length_cm, width_cm, height_cm, note FROM case_measurements WHERE `+where+` ORDER BY position, id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list measurements: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := byCase[Measurement]{}
	for rows.Next() {
		var caseID int64
		var item Measurement
		if err := rows.Scan(&caseID, &item.Name, &item.LengthCm, &item.WidthCm, &item.HeightCm, &item.Note); err != nil {
			return nil, fmt.Errorf("scan measurement: %w", err)
		}
		items.add(caseID, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate measurements: %w", err)
	}
	return items, nil
}

func (s *Store) ReplaceMeasurements(ctx context.Context, caseID int64, inputs []MeasurementInput) ([]Measurement, error) {
	items, err := normalizeMeasurements(inputs)
	if err != nil {
		return nil, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_measurements WHERE case_id = ?`, caseID); err != nil {
			return fmt.Errorf("clear measurements: %w", err)
		}
		for position, item := range items {
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO case_measurements (case_id, position, name, length_cm, width_cm, height_cm, note) VALUES (?, ?, ?, ?, ?, ?, ?)`,
				caseID, position, item.Name, item.LengthCm, item.WidthCm, item.HeightCm, item.Note); err != nil {
				return fmt.Errorf("insert measurement: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return nil, err
	}
	return s.ListMeasurements(ctx, caseID)
}
