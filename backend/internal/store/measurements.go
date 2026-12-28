package store

import (
	"context"
	"encoding/json"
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
	maxMeasurementOpenings  = 20
	maxOpeningCount         = 99
)

const (
	OpeningDoor   = "door"
	OpeningWindow = "window"
)

type MeasurementOpeningInput struct {
	Kind     string `json:"kind"`
	WidthCm  int    `json:"widthCm"`
	HeightCm int    `json:"heightCm"`
	Count    int    `json:"count"`
}

type MeasurementInput struct {
	Name     string                    `json:"name"`
	LengthCm int                       `json:"lengthCm"`
	WidthCm  int                       `json:"widthCm"`
	HeightCm int                       `json:"heightCm"`
	Note     string                    `json:"note"`
	Openings []MeasurementOpeningInput `json:"openings"`
}

type Measurement = MeasurementInput

func (opening MeasurementOpeningInput) validate() error {
	if opening.Kind != OpeningDoor && opening.Kind != OpeningWindow {
		return fmt.Errorf("%w: opening kind must be door or window", ErrInvalid)
	}
	if opening.WidthCm < 0 || opening.WidthCm > maxMeasurementSideCm {
		return fmt.Errorf("%w: opening width must be between 1 and 10000 cm, or 0 when not measured yet", ErrInvalid)
	}
	if opening.HeightCm < 0 || opening.HeightCm > maxMeasurementHeightCm {
		return fmt.Errorf("%w: opening height must be between 1 and 1000 cm, or 0 when not measured yet", ErrInvalid)
	}
	if opening.WidthCm == 0 && opening.HeightCm == 0 {
		return fmt.Errorf("%w: an opening needs a width or a height", ErrInvalid)
	}
	if opening.Count < 1 || opening.Count > maxOpeningCount {
		return fmt.Errorf("%w: opening count must be between 1 and 99", ErrInvalid)
	}
	return nil
}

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
	if len(input.Openings) > maxMeasurementOpenings {
		return input, fmt.Errorf("%w: at most 20 openings per measurement", ErrInvalid)
	}
	for _, opening := range input.Openings {
		if err := opening.validate(); err != nil {
			return input, err
		}
	}
	if input.Openings == nil {
		input.Openings = []MeasurementOpeningInput{}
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
	return listOfCase(ctx, s, caseID, s.listMeasurements)
}

func (s *Store) listMeasurements(ctx context.Context, scope caseScope) (byCase[Measurement], error) {
	where, args := scope.filter("case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT case_id, name, length_cm, width_cm, height_cm, note, openings FROM case_measurements WHERE `+where+` ORDER BY position, id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list measurements: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := byCase[Measurement]{}
	for rows.Next() {
		var caseID int64
		var item Measurement
		var openings []byte
		if err := rows.Scan(&caseID, &item.Name, &item.LengthCm, &item.WidthCm, &item.HeightCm, &item.Note, &openings); err != nil {
			return nil, fmt.Errorf("scan measurement: %w", err)
		}
		if err := json.Unmarshal(openings, &item.Openings); err != nil {
			return nil, fmt.Errorf("decode measurement openings: %w", err)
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
	before, err := s.ListMeasurements(ctx, caseID)
	if err != nil {
		return nil, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		renamed := renamedRooms(before, items)
		if err := moveSurfaces(ctx, tx, caseID, renamed); err != nil {
			return err
		}
		if err := movePhotoSpaces(ctx, tx, caseID, renamed); err != nil {
			return err
		}
		tx.later(`DELETE FROM case_measurements WHERE case_id = ?`, caseID)
		rows := make([][]any, len(items))
		for position, item := range items {
			openings, err := json.Marshal(item.Openings)
			if err != nil {
				return fmt.Errorf("encode measurement openings: %w", err)
			}
			rows[position] = []any{caseID, position, item.Name, item.LengthCm, item.WidthCm, item.HeightCm, item.Note, string(openings)}
		}
		if _, err := addRows(ctx, tx, "measurements", `case_measurements (case_id, position, name, length_cm, width_cm, height_cm, note, openings)`, `(?, ?, ?, ?, ?, ?, ?, ?)`, rows); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return nil, err
	}
	return answer(s, nil, func() ([]Measurement, error) { return s.ListMeasurements(ctx, caseID) })
}
