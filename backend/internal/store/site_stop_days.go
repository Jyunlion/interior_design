package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	StopWeather      = "weather"
	StopClientChange = "client_change"
	StopMaterial     = "material"
	StopOther        = "other"
)

var stopReasonLabels = map[string]string{
	"":               "",
	StopWeather:      "天候",
	StopClientChange: "業主變更",
	StopMaterial:     "缺料",
	StopOther:        "其他",
}

var stopReasonPriority = map[string]int{StopWeather: 0, StopClientChange: 1, StopMaterial: 2, StopOther: 3}

type StopDay struct {
	Date   string `json:"date"`
	Reason string `json:"reason"`
}

type StopDays struct {
	Days         []StopDay `json:"days"`
	LastChangeOn string    `json:"lastChangeOn"`
}

func (s *Store) ListStopDays(ctx context.Context, caseID int64) (StopDays, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return StopDays{}, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT log_date, stop_reason FROM site_logs WHERE case_id = ? AND stop_reason <> '' ORDER BY log_date, id`, caseID)
	if err != nil {
		return StopDays{}, fmt.Errorf("list stop days: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var marked []StopDay
	for rows.Next() {
		var day StopDay
		if err := rows.Scan(&day.Date, &day.Reason); err != nil {
			return StopDays{}, fmt.Errorf("scan stop day: %w", err)
		}
		marked = append(marked, day)
	}
	if err := rows.Err(); err != nil {
		return StopDays{}, fmt.Errorf("iterate stop days: %w", err)
	}
	lastChangeOn, err := s.lastFinishChangeOn(ctx, caseID)
	if err != nil {
		return StopDays{}, err
	}
	return StopDays{Days: dedupeStopDays(marked), LastChangeOn: lastChangeOn}, nil
}

func dedupeStopDays(marked []StopDay) []StopDay {
	days := []StopDay{}
	for _, day := range marked {
		last := len(days) - 1
		if last >= 0 && days[last].Date == day.Date {
			if stopReasonPriority[day.Reason] < stopReasonPriority[days[last].Reason] {
				days[last].Reason = day.Reason
			}
			continue
		}
		days = append(days, day)
	}
	return days
}

func (s *Store) lastFinishChangeOn(ctx context.Context, caseID int64) (string, error) {
	var changedAt string
	err := s.db.QueryRowContext(ctx, `SELECT changed_at FROM case_finish_changes WHERE case_id = ? ORDER BY id DESC LIMIT 1`, caseID).Scan(&changedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("last finish change: %w", err)
	}
	return mustParseTime(changedAt).In(domain.Taipei).Format(time.DateOnly), nil
}
