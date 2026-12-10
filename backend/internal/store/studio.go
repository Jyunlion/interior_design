package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

type Studio struct {
	Name    string `json:"name"`
	Phone   string `json:"phone"`
	LineID  string `json:"lineId"`
	TaxID   string `json:"taxId"`
	Address string `json:"address"`
}

func (s Studio) IsEmpty() bool {
	return s == Studio{}
}

var studioLimits = []struct {
	label string
	max   int
	value func(*Studio) *string
}{
	{"name", 60, func(s *Studio) *string { return &s.Name }},
	{"phone", 30, func(s *Studio) *string { return &s.Phone }},
	{"line id", 40, func(s *Studio) *string { return &s.LineID }},
	{"tax id", 8, func(s *Studio) *string { return &s.TaxID }},
	{"address", 120, func(s *Studio) *string { return &s.Address }},
}

func normalizeStudio(input Studio) (Studio, error) {
	for _, limit := range studioLimits {
		field := limit.value(&input)
		*field = strings.TrimSpace(*field)
		if utf8.RuneCountInString(*field) > limit.max {
			return Studio{}, fmt.Errorf("%w: %s is longer than %d characters", ErrInvalid, limit.label, limit.max)
		}
	}
	if input.TaxID != "" && !isTaxID(input.TaxID) {
		return Studio{}, fmt.Errorf("%w: tax id must be 8 digits", ErrInvalid)
	}
	return input, nil
}

func isTaxID(value string) bool {
	if len(value) != 8 {
		return false
	}
	for _, r := range value {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func (s *Store) GetStudio(ctx context.Context) (Studio, error) {
	var studio Studio
	err := s.db.QueryRowContext(ctx,
		`SELECT name, phone, line_id, tax_id, address FROM studio_profile WHERE id = 1`).
		Scan(&studio.Name, &studio.Phone, &studio.LineID, &studio.TaxID, &studio.Address)
	if errors.Is(err, sql.ErrNoRows) {
		return Studio{}, nil
	}
	if err != nil {
		return Studio{}, fmt.Errorf("get studio: %w", err)
	}
	return studio, nil
}

func (s *Store) SaveStudio(ctx context.Context, input Studio) (Studio, error) {
	studio, err := normalizeStudio(input)
	if err != nil {
		return Studio{}, err
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO studio_profile (id, name, phone, line_id, tax_id, address, updated_at)
		 VALUES (1, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, line_id = EXCLUDED.line_id,
		   tax_id = EXCLUDED.tax_id, address = EXCLUDED.address, updated_at = EXCLUDED.updated_at`,
		studio.Name, studio.Phone, studio.LineID, studio.TaxID, studio.Address, s.timestamp())
	if err != nil {
		return Studio{}, fmt.Errorf("save studio: %w", err)
	}
	return studio, nil
}
