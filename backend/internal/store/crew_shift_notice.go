package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	shiftNoticeDays     = 7
	maxShiftReasonRunes = 500
	maxShiftToldRunes   = 200
	shiftClient         = "client"
)

type ShiftedCrewVisit struct {
	CrewAssignment
	ShareToken string    `json:"shareToken"`
	MovedFrom  CrewDates `json:"movedFrom"`
}

type ShiftNotice struct {
	CaseID       int64                `json:"caseId"`
	CaseName     string               `json:"caseName"`
	Key          string               `json:"key"`
	Visits       []ShiftedCrewVisit   `json:"visits"`
	FinishChange *FinishChange        `json:"finishChange"`
	Appointments []ShiftedAppointment `json:"appointments"`
	Deliveries   []ShiftedDelivery    `json:"deliveries"`
	Sent         []string             `json:"sent"`
	Reason       string               `json:"reason"`
	Late         *bool                `json:"late,omitempty"`
}

type ShiftNoticeInput struct {
	Key  string `json:"key"`
	Sent string `json:"sent"`
	Done bool   `json:"done"`
}

type keptNotice struct {
	Key          string               `json:"key"`
	MovedFrom    map[int64]CrewDates  `json:"movedFrom"`
	Appointments []ShiftedAppointment `json:"appointments"`
	Deliveries   []ShiftedDelivery    `json:"deliveries"`
	Sent         []string             `json:"sent"`
	Reason       string               `json:"reason"`
	Late         *bool                `json:"late"`
}

func newKeptNotice(plan CrewShiftPlan, reason string, finishMoved bool) keptNotice {
	kept := keptNotice{Key: plan.Version, MovedFrom: map[int64]CrewDates{}, Appointments: plan.Appointments, Deliveries: plan.Deliveries, Sent: []string{}, Reason: strings.TrimSpace(reason)}
	for _, visit := range plan.moving() {
		kept.MovedFrom[visit.ID] = visit.From
	}
	if plan.FinishOn != "" {
		late := plan.LastEndsOn > plan.FinishOn && !finishMoved
		kept.Late = &late
	}
	return kept
}

func (kept keptNotice) save(ctx context.Context, tx *Tx, caseID int64) error {
	content, err := json.Marshal(kept)
	if err != nil {
		return fmt.Errorf("encode shift notice: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE crew_shifts SET notice = ? WHERE case_id = ?`, string(content), caseID); err != nil {
		return fmt.Errorf("save shift notice: %w", err)
	}
	return nil
}

func (s *Store) ShiftNotices(ctx context.Context) ([]ShiftNotice, error) {
	return s.shiftNotices(ctx, `NOT c.is_sample AND c.archived_at IS NULL`)
}

func (s *Store) CaseShiftNotices(ctx context.Context, caseID int64) ([]ShiftNotice, error) {
	return s.shiftNotices(ctx, `c.id = ?`, caseID)
}

func (s *Store) shiftNotices(ctx context.Context, where string, args ...any) ([]ShiftNotice, error) {
	notices := []ShiftNotice{}
	movedFrom := map[int64]CrewDates{}
	finishChanges := map[int64]int64{}
	since := formatTime(s.Now().AddDate(0, 0, -shiftNoticeDays))
	err := eachRow(ctx, s.db, "shift notices",
		`SELECT c.id, c.name, shift.key, shift.before, shift.notice FROM crew_shifts shift JOIN cases c ON c.id = shift.case_id
		 WHERE shift.notice <> '' AND shift.created_at > ? AND `+where+` ORDER BY shift.created_at, c.id`, append([]any{since}, args...),
		func(row rowScanner) error {
			var notice ShiftNotice
			var before, content string
			if err := row.Scan(&notice.CaseID, &notice.CaseName, &notice.Key, &before, &content); err != nil {
				return err
			}
			var kept keptNotice
			var undo crewShiftUndo
			if err := json.Unmarshal([]byte(content), &kept); err != nil {
				return fmt.Errorf("decode shift notice: %w", err)
			}
			if err := json.Unmarshal([]byte(before), &undo); err != nil {
				return fmt.Errorf("decode crew shift undo: %w", err)
			}
			if kept.Key != notice.Key {
				return nil
			}
			for id, from := range kept.MovedFrom {
				movedFrom[id] = from
			}
			finishChanges[notice.CaseID] = undo.FinishChangeID
			notice.Visits = []ShiftedCrewVisit{}
			notice.Appointments, notice.Deliveries, notice.Sent = kept.Appointments, kept.Deliveries, kept.Sent
			notice.Reason, notice.Late = kept.Reason, kept.Late
			notices = append(notices, notice)
			return nil
		})
	if err != nil || len(notices) == 0 {
		return notices, err
	}
	visits, err := s.shiftedVisits(ctx, movedFrom)
	if err != nil {
		return nil, err
	}
	for i := range notices {
		notice := &notices[i]
		for _, visit := range visits {
			if visit.CaseID == notice.CaseID {
				notice.Visits = append(notice.Visits, visit)
			}
		}
		if notice.FinishChange, err = s.finishChange(ctx, notice.CaseID, finishChanges[notice.CaseID]); err != nil {
			return nil, err
		}
	}
	return notices, nil
}

func (s *Store) shiftedVisits(ctx context.Context, movedFrom map[int64]CrewDates) ([]ShiftedCrewVisit, error) {
	ids := []int64{}
	for id := range movedFrom {
		ids = append(ids, id)
	}
	assignments, err := s.queryCrewAssignments(ctx, `a.id = ANY(?) AND a.done_at IS NULL`, ids)
	if err != nil {
		return nil, err
	}
	tokens := map[int64]string{}
	err = eachRow(ctx, s.db, "shifted crew links", `SELECT target_id, token FROM share_links WHERE kind = ? AND target_id = ANY(?) AND revoked_at IS NULL ORDER BY created_at`, []any{ShareCrew, ids},
		func(row rowScanner) error {
			var id int64
			var token string
			err := row.Scan(&id, &token)
			tokens[id] = token
			return err
		})
	if err != nil {
		return nil, err
	}
	visits := []ShiftedCrewVisit{}
	for _, assignment := range assignments {
		visits = append(visits, ShiftedCrewVisit{CrewAssignment: assignment, ShareToken: tokens[assignment.ID], MovedFrom: movedFrom[assignment.ID]})
	}
	return visits, nil
}

func (s *Store) finishChange(ctx context.Context, caseID, id int64) (*FinishChange, error) {
	if id == 0 {
		return nil, nil
	}
	changes, err := s.ListFinishChanges(ctx, caseID)
	if err != nil {
		return nil, err
	}
	index := slices.IndexFunc(changes, func(change FinishChange) bool { return change.ID == id })
	if index < 0 {
		return nil, nil
	}
	return &changes[index], nil
}

func (s *Store) UpdateShiftNotice(ctx context.Context, caseID int64, input ShiftNoticeInput) error {
	if !input.Done && input.Sent == "" || utf8.RuneCountInString(input.Sent) > maxShiftToldRunes {
		return fmt.Errorf("%w: who was told is required", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var content string
		err := tx.QueryRowContext(ctx, `SELECT notice FROM crew_shifts WHERE case_id = ? AND key = ? AND notice <> '' FOR UPDATE`, caseID, input.Key).Scan(&content)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read shift notice: %w", err)
		}
		if input.Done {
			_, err := tx.ExecContext(ctx, `UPDATE crew_shifts SET notice = '' WHERE case_id = ?`, caseID)
			return err
		}
		var kept keptNotice
		if err := json.Unmarshal([]byte(content), &kept); err != nil {
			return fmt.Errorf("decode shift notice: %w", err)
		}
		if slices.Contains(kept.Sent, input.Sent) {
			return nil
		}
		kept.Sent = append(kept.Sent, input.Sent)
		if input.Sent == shiftClient {
			if err := tx.markShiftedVisitsMoving(ctx, caseID, kept.Appointments, s.timestamp()); err != nil {
				return err
			}
		}
		return kept.save(ctx, tx, caseID)
	})
}
