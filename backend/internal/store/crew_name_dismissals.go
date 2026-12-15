package store

import (
	"context"
	"fmt"
	"unicode/utf8"
)

const maxDismissedCrewNameRunes = 200

type CrewNameDismissalInput struct {
	Name string `json:"name"`
}

func (s *Store) ListCrewNameDismissals(ctx context.Context) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT name FROM crew_name_dismissals ORDER BY name`)
	if err != nil {
		return nil, fmt.Errorf("list crew name dismissals: %w", err)
	}
	defer func() { _ = rows.Close() }()
	names := []string{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, fmt.Errorf("scan crew name dismissal: %w", err)
		}
		names = append(names, name)
	}
	return names, rows.Err()
}

func (s *Store) DismissCrewName(ctx context.Context, input CrewNameDismissalInput) error {
	name := crewNameText(input.Name)
	if name == "" {
		return fmt.Errorf("%w: crew name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(name) > maxDismissedCrewNameRunes {
		return fmt.Errorf("%w: dismissed crew name is too long", ErrInvalid)
	}
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO crew_name_dismissals (name, dismissed_at) VALUES (?, ?) ON CONFLICT (name) DO NOTHING`,
		name, s.timestamp())
	if err != nil {
		return fmt.Errorf("dismiss crew name: %w", err)
	}
	return nil
}
