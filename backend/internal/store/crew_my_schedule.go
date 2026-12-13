package store

import (
	"context"
	"database/sql"
	"fmt"
)

const maxCrewScheduleVisits = 200

type CrewScheduleVisit struct {
	ID           int64  `json:"-"`
	Trade        string `json:"trade"`
	CaseName     string `json:"caseName"`
	Address      string `json:"address"`
	StartsOn     string `json:"startsOn"`
	EndsOn       string `json:"endsOn"`
	Confirmed    bool   `json:"confirmed"`
	Rescheduling bool   `json:"rescheduling"`
	Done         bool   `json:"-"`
	CrewToken    string `json:"crewToken"`
}

type CrewSchedule struct {
	CrewName string              `json:"crewName"`
	Visits   []CrewScheduleVisit `json:"visits"`
}

func (s *Store) CrewScheduleToken(ctx context.Context, contactID int64) (string, error) {
	var token sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT schedule_token FROM crew_contacts WHERE id = ?`, contactID).Scan(&token)
	if err != nil {
		return "", notFoundIfNoRows(err)
	}
	return token.String, nil
}

func (s *Store) RotateCrewScheduleLink(ctx context.Context, contactID int64) (string, error) {
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	if err := s.setCrewScheduleToken(ctx, contactID, token); err != nil {
		return "", err
	}
	return token, nil
}

func (s *Store) RevokeCrewScheduleLink(ctx context.Context, contactID int64) error {
	return s.setCrewScheduleToken(ctx, contactID, nil)
}

func (s *Store) setCrewScheduleToken(ctx context.Context, contactID int64, token any) error {
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_contacts SET schedule_token = ?, updated_at = ? WHERE id = ?`, token, s.timestamp(), contactID)
	if err != nil {
		return fmt.Errorf("set crew schedule link: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CrewScheduleByToken(ctx context.Context, token, from string) (CrewSchedule, error) {
	if token == "" {
		return CrewSchedule{}, ErrNotFound
	}
	var contactID int64
	var schedule CrewSchedule
	err := s.db.QueryRowContext(ctx, `SELECT id, name FROM crew_contacts WHERE schedule_token = ?`, token).Scan(&contactID, &schedule.CrewName)
	if err != nil {
		return CrewSchedule{}, notFoundIfNoRows(err)
	}
	schedule.Visits, err = s.crewScheduleVisits(ctx, contactID, from)
	if err != nil {
		return CrewSchedule{}, err
	}
	return schedule, nil
}

func (s *Store) crewScheduleVisits(ctx context.Context, contactID int64, from string) ([]CrewScheduleVisit, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT a.id, a.trade, c.name, c.address, a.starts_on, a.ends_on,
		        a.confirmed_at IS NOT NULL, a.reschedule_requested_at IS NOT NULL, a.done_at IS NOT NULL,
		        COALESCE((SELECT l.token FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL
		                  ORDER BY l.created_at DESC LIMIT 1), '')
		 FROM crew_contacts k JOIN crew_assignments a ON `+crewContactMatch+` JOIN cases c ON c.id = a.case_id
		 WHERE k.id = ? AND c.archived_at IS NULL AND a.ends_on >= ?
		 ORDER BY a.starts_on, a.ends_on, a.id
		 LIMIT ?`, ShareCrew, contactID, from, maxCrewScheduleVisits)
	if err != nil {
		return nil, fmt.Errorf("list crew schedule: %w", err)
	}
	defer func() { _ = rows.Close() }()
	visits := []CrewScheduleVisit{}
	for rows.Next() {
		var visit CrewScheduleVisit
		if err := rows.Scan(&visit.ID, &visit.Trade, &visit.CaseName, &visit.Address, &visit.StartsOn, &visit.EndsOn,
			&visit.Confirmed, &visit.Rescheduling, &visit.Done, &visit.CrewToken); err != nil {
			return nil, fmt.Errorf("scan crew schedule: %w", err)
		}
		visits = append(visits, visit)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew schedule: %w", err)
	}
	return visits, nil
}
