package store

import (
	"context"
	"fmt"
)

func IntakePhotoLogSummary(count int) string {
	return fmt.Sprintf("新客需求調查附的現況照片（%d 張）", count)
}

func (s *Store) RecordClientIntakeOpen(ctx context.Context, token string) (bool, error) {
	if token == "" {
		return false, nil
	}
	now := s.Now()
	result, err := s.db.ExecContext(ctx,
		`UPDATE client_intakes SET open_count = open_count + 1, last_opened_at = ?
		 WHERE token = ? AND disabled_at IS NULL AND (last_opened_at IS NULL OR last_opened_at <= ?)`,
		formatTime(now), token, formatTime(now.Add(-LinkVisitWindow)))
	if err != nil {
		return false, fmt.Errorf("record client intake open: %w", err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("record client intake open: %w", err)
	}
	return affected > 0, nil
}

func (s *Store) copyIntakePhotos(ctx context.Context, intakeID int64) ([]photoCopy, error) {
	sources, err := photoSources(ctx, s.db,
		`SELECT p.id, p.file_name, p.content_type FROM client_intake_photos p JOIN client_intakes i ON i.id = p.intake_id
		 WHERE p.intake_id = ? AND p.kept AND i.submitted_at IS NOT NULL AND i.converted_at IS NULL ORDER BY p.id`, intakeID)
	if err != nil {
		return nil, err
	}
	return s.copyPhotoFiles(ctx, sources)
}

func (s *Store) attachIntakePhotoCopies(ctx context.Context, tx *Tx, intakeID, caseID int64, copies []photoCopy, now string) ([]string, error) {
	if len(copies) == 0 {
		return nil, nil
	}
	kept, err := s.keptIntakePhotosTx(ctx, tx, intakeID)
	if err != nil {
		return nil, err
	}
	var wanted []photoCopy
	var unused []string
	for _, copied := range copies {
		if kept[copied.sourceID] {
			wanted = append(wanted, copied)
		} else {
			unused = append(unused, copied.fileName)
		}
	}
	photoIDs, err := insertCasePhotoCopies(ctx, tx, caseID, wanted, now)
	if err != nil {
		return nil, err
	}
	if len(photoIDs) == 0 {
		return unused, nil
	}
	_, err = s.insertSiteLog(ctx, tx, caseID, SiteLogInput{LogDate: s.today(), Summary: IntakePhotoLogSummary(len(photoIDs)), PhotoIDs: photoIDs})
	return unused, err
}

func (s *Store) keptIntakePhotosTx(ctx context.Context, tx *Tx, intakeID int64) (map[int64]bool, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id FROM client_intake_photos WHERE intake_id = ? AND kept`, intakeID)
	if err != nil {
		return nil, fmt.Errorf("list kept intake photos: %w", err)
	}
	ids, err := collectIDs(rows)
	if err != nil {
		return nil, fmt.Errorf("list kept intake photos: %w", err)
	}
	kept := map[int64]bool{}
	for _, id := range ids {
		kept[id] = true
	}
	return kept, nil
}
