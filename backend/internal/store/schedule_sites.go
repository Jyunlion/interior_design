package store

import (
	"context"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ScheduleSite struct {
	CaseID       int64               `json:"caseId"`
	CaseName     string              `json:"caseName"`
	WorkCalendar domain.WorkCalendar `json:"workCalendar"`
}

func (s *Store) ListScheduleSites(ctx context.Context, from, to string) ([]ScheduleSite, error) {
	if err := checkScheduleRange(from, to); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, name, `+workCalendarColumns+` FROM `+realCases+` cases
		 WHERE archived_at IS NULL AND (
		   EXISTS (SELECT 1 FROM crew_assignments a WHERE a.case_id = cases.id AND a.starts_on <= ? AND a.ends_on >= ?)
		   OR (accepted_at IS NULL AND construction_finished_at IS NULL AND (
		     (start_on <> '' AND start_on <= ?) OR EXISTS (SELECT 1 FROM crew_assignments a WHERE a.case_id = cases.id))))
		 ORDER BY id`, to, from, to)
	if err != nil {
		return nil, fmt.Errorf("list schedule sites: %w", err)
	}
	defer func() { _ = rows.Close() }()
	sites := []ScheduleSite{}
	for rows.Next() {
		var c Case
		var scan workCalendarScan
		if err := rows.Scan(append([]any{&c.ID, &c.Name}, scan.targets(&c)...)...); err != nil {
			return nil, fmt.Errorf("scan schedule site: %w", err)
		}
		scan.apply(&c)
		sites = append(sites, ScheduleSite{CaseID: c.ID, CaseName: c.Name, WorkCalendar: c.Calendar()})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list schedule sites: %w", err)
	}
	return sites, nil
}
