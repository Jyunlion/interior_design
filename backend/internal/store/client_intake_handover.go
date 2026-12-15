package store

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

type intakePhotoCopy struct {
	sourceID    int64
	fileName    string
	contentType string
}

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

func (s *Store) copyIntakePhotos(ctx context.Context, intakeID int64) ([]intakePhotoCopy, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.id, p.file_name, p.content_type FROM client_intake_photos p JOIN client_intakes i ON i.id = p.intake_id
		 WHERE p.intake_id = ? AND p.kept AND i.submitted_at IS NOT NULL AND i.converted_at IS NULL ORDER BY p.id`, intakeID)
	if err != nil {
		return nil, fmt.Errorf("list intake photos to copy: %w", err)
	}
	var sources []intakePhotoCopy
	for rows.Next() {
		var source intakePhotoCopy
		if err := rows.Scan(&source.sourceID, &source.fileName, &source.contentType); err != nil {
			_ = rows.Close()
			return nil, fmt.Errorf("scan intake photo to copy: %w", err)
		}
		sources = append(sources, source)
	}
	if err := rows.Close(); err != nil {
		return nil, fmt.Errorf("list intake photos to copy: %w", err)
	}
	var copies []intakePhotoCopy
	for _, source := range sources {
		copied, err := s.copyBlob(ctx, source)
		if errors.Is(err, blob.ErrNotFound) {
			slog.Warn("intake photo file missing", "photo", source.sourceID)
			continue
		}
		if err != nil {
			s.deleteBlobs(ctx, copiedFileNames(copies))
			return nil, err
		}
		copies = append(copies, copied)
	}
	return copies, nil
}

func (s *Store) copyBlob(ctx context.Context, source intakePhotoCopy) (intakePhotoCopy, error) {
	reader, _, err := s.openServableBlob(ctx, source.fileName)
	if err != nil {
		return intakePhotoCopy{}, err
	}
	content, err := io.ReadAll(io.LimitReader(reader, MaxPhotoBytes+1))
	_ = reader.Close()
	if err != nil {
		return intakePhotoCopy{}, fmt.Errorf("read intake photo: %w", err)
	}
	name, err := randomToken()
	if err != nil {
		return intakePhotoCopy{}, err
	}
	copied := intakePhotoCopy{sourceID: source.sourceID, fileName: name + allowedPhotoTypes[source.contentType], contentType: source.contentType}
	if err := s.photos.Put(ctx, copied.fileName, copied.contentType, content); err != nil {
		return intakePhotoCopy{}, fmt.Errorf("copy intake photo: %w", err)
	}
	return copied, nil
}

func (s *Store) attachIntakePhotoCopies(ctx context.Context, tx *Tx, intakeID, caseID int64, copies []intakePhotoCopy, now string) ([]string, error) {
	if len(copies) == 0 {
		return nil, nil
	}
	kept, err := s.keptIntakePhotosTx(ctx, tx, intakeID)
	if err != nil {
		return nil, err
	}
	var photoIDs []int64
	var unused []string
	for _, copied := range copies {
		if !kept[copied.sourceID] {
			unused = append(unused, copied.fileName)
			continue
		}
		var id int64
		err := tx.QueryRowContext(ctx,
			`INSERT INTO photos (case_id, file_name, content_type, created_at) VALUES (?, ?, ?, ?) RETURNING id`,
			caseID, copied.fileName, copied.contentType, now).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert intake photo copy: %w", err)
		}
		photoIDs = append(photoIDs, id)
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

func copiedFileNames(copies []intakePhotoCopy) []string {
	names := make([]string, 0, len(copies))
	for _, copied := range copies {
		names = append(names, copied.fileName)
	}
	return names
}
