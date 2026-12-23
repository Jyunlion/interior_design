package store

import (
	"context"
	"fmt"
)

func IntakePhotoLogSummary(count int) string {
	return fmt.Sprintf("新客需求調查附的現況照片（%d 張）", count)
}

func IntakeReferenceLogSummary(count int) string {
	return fmt.Sprintf("新客需求調查附的喜歡風格參考照片（%d 張）", count)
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
	referenceByID, err := s.keptIntakePhotosTx(ctx, tx, intakeID)
	if err != nil {
		return nil, err
	}
	var wantedReference, wantedCondition []photoCopy
	var unused []string
	for _, copied := range copies {
		isReference, kept := referenceByID[copied.sourceID]
		copied.isReference = isReference
		switch {
		case !kept:
			unused = append(unused, copied.fileName)
		case isReference:
			wantedReference = append(wantedReference, copied)
		default:
			wantedCondition = append(wantedCondition, copied)
		}
	}
	condition, err := insertCasePhotoCopies(ctx, tx, caseID, wantedCondition, now)
	if err != nil {
		return nil, err
	}
	reference, err := insertCasePhotoCopies(ctx, tx, caseID, wantedReference, now)
	if err != nil {
		return nil, err
	}
	if err := s.insertIntakePhotoLog(ctx, tx, caseID, condition, IntakePhotoLogSummary(len(condition))); err != nil {
		return nil, err
	}
	return unused, s.insertIntakePhotoLog(ctx, tx, caseID, reference, IntakeReferenceLogSummary(len(reference)))
}

func (s *Store) insertIntakePhotoLog(ctx context.Context, tx *Tx, caseID int64, photoIDs []int64, summary string) error {
	if len(photoIDs) == 0 {
		return nil
	}
	_, err := s.insertSiteLog(ctx, tx, caseID, SiteLogInput{LogDate: s.today(), Summary: summary, PhotoIDs: photoIDs, fromIntake: true})
	return err
}

func (s *Store) keptIntakePhotosTx(ctx context.Context, tx *Tx, intakeID int64) (map[int64]bool, error) {
	referenceByID := map[int64]bool{}
	err := eachRow(ctx, tx, "kept intake photos", `SELECT id, is_reference FROM client_intake_photos WHERE intake_id = ? AND kept`, []any{intakeID},
		func(row rowScanner) error {
			var id int64
			var reference bool
			if err := row.Scan(&id, &reference); err != nil {
				return err
			}
			referenceByID[id] = reference
			return nil
		})
	return referenceByID, err
}
