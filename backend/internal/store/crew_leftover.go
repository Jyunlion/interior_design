package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

type CrewLeftoverInput struct {
	Name     string   `json:"name"`
	Note     string   `json:"note"`
	PhotoIDs []int64  `json:"photoIds"`
	ItemKeys []string `json:"itemKeys"`
}

type CrewUnfinishedResolveInput struct {
	ItemKeys []string `json:"itemKeys"`
}

func (s *Store) ReportCrewLeftoverDone(ctx context.Context, id int64, input CrewLeftoverInput) (CrewAssignment, error) {
	name := strings.TrimSpace(input.Name)
	note := strings.TrimSpace(input.Note)
	if name == "" {
		return CrewAssignment{}, fmt.Errorf("%w: name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(note) > maxCrewNoteRune {
		return CrewAssignment{}, fmt.Errorf("%w: note is too long", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		lastReport, finished, err := s.finishLeftovers(ctx, tx, id, input.ItemKeys)
		if err != nil {
			return err
		}
		if err := keepLeftoverPhotos(ctx, tx, id, lastReport, input.PhotoIDs); err != nil {
			return err
		}
		items, err := json.Marshal(finished)
		if err != nil {
			return fmt.Errorf("encode finished leftovers: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO crew_leftover_reports (crew_assignment_id, items, reported_by, note, reported_at) VALUES (?, ?, ?, ?, ?)`,
			id, string(items), truncateRunes(name, 40), note, s.timestamp()); err != nil {
			return fmt.Errorf("insert leftover report: %w", err)
		}
		return nil
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) ResolveCrewUnfinished(ctx context.Context, id int64, input CrewUnfinishedResolveInput) (CrewAssignment, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		_, _, err := s.finishLeftovers(ctx, tx, id, input.ItemKeys)
		return err
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) finishLeftovers(ctx context.Context, tx *Tx, id int64, keys []string) (string, []CrewUnfinishedItem, error) {
	if len(keys) == 0 {
		return "", nil, fmt.Errorf("%w: choose finished items", ErrInvalid)
	}
	var caseID int64
	var doneAt, lastReport, reworkDoneAt *string
	var raw string
	err := tx.QueryRowContext(ctx,
		`SELECT case_id, done_at, done_unfinished,
		        (SELECT MAX(reported_at) FROM crew_leftover_reports r WHERE r.crew_assignment_id = a.id), rework_done_at
		 FROM crew_assignments a WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &doneAt, &raw, &lastReport, &reworkDoneAt)
	if err != nil {
		return "", nil, notFoundIfNoRows(err)
	}
	if doneAt == nil {
		return "", nil, fmt.Errorf("%w: crew has not reported done", ErrWrongState)
	}
	unfinished, err := decodeUnfinished(raw)
	if err != nil {
		return "", nil, err
	}
	remaining := []CrewUnfinishedItem{}
	finished := []CrewUnfinishedItem{}
	for _, item := range unfinished {
		if slices.Contains(keys, item.Key) {
			finished = append(finished, item)
		} else {
			remaining = append(remaining, item)
		}
	}
	for _, key := range keys {
		if !slices.ContainsFunc(finished, func(item CrewUnfinishedItem) bool { return item.Key == key }) {
			return "", nil, fmt.Errorf("%w: unfinished items changed", ErrWrongState)
		}
	}
	encoded, err := json.Marshal(remaining)
	if err != nil {
		return "", nil, fmt.Errorf("encode unfinished crew work: %w", err)
	}
	now := s.timestamp()
	if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET done_unfinished = ? WHERE id = ?`, string(encoded), id); err != nil {
		return "", nil, fmt.Errorf("update unfinished crew work: %w", err)
	}
	if err := touchCase(ctx, tx, caseID, now); err != nil {
		return "", nil, err
	}
	since := *doneAt
	for _, later := range []*string{lastReport, reworkDoneAt} {
		if later != nil && *later > since {
			since = *later
		}
	}
	return since, finished, nil
}

func keepLeftoverPhotos(ctx context.Context, tx *Tx, id int64, since string, photoIDs []int64) error {
	rows, err := tx.QueryContext(ctx, `SELECT id FROM photos WHERE crew_assignment_id = ? AND created_at > ?`, id, since)
	if err != nil {
		return fmt.Errorf("list leftover photos: %w", err)
	}
	uploaded, err := collectIDs(rows)
	if err != nil {
		return err
	}
	for _, photoID := range photoIDs {
		if !slices.Contains(uploaded, photoID) {
			return fmt.Errorf("%w: photo %d does not belong to this case", ErrInvalid, photoID)
		}
	}
	for _, photoID := range uploaded {
		if slices.Contains(photoIDs, photoID) {
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE photos SET crew_assignment_id = NULL WHERE id = ?`, photoID); err != nil {
			return fmt.Errorf("detach crew photo: %w", err)
		}
	}
	return nil
}
