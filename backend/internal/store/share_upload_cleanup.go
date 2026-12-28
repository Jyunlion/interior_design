package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"time"
)

const (
	StaleShareUploadAge     = 7 * 24 * time.Hour
	maxShareUploadsPerSweep = 500
)

const unattachedLinkPhoto = `link_upload AND created_at < ?
	AND site_log_id IS NULL AND change_order_id IS NULL AND punch_item_id IS NULL AND punch_fix_item_id IS NULL
	AND selection_id IS NULL AND expense_id IS NULL AND repair_request_id IS NULL AND crew_assignment_id IS NULL
	AND client_request_id IS NULL AND crew_request_id IS NULL AND crew_claim_id IS NULL AND client_todo_id IS NULL AND client_item_id IS NULL AND defect_report_id IS NULL AND crew_handoff_assignment_id IS NULL AND crew_issue_id IS NULL AND crew_photo_item_id IS NULL AND photo_spot_id IS NULL
	AND NOT EXISTS (SELECT 1 FROM payment_transfer_reports r WHERE r.photo_id = photos.id)`

const unkeptIntakePhoto = `NOT kept AND created_at < ?`

const unsavedMaterialPhoto = `material_id IS NULL AND created_at < ?`

const unsavedBorrowedPhoto = `sample_id IS NULL AND created_at < ?`

const unsavedInspiration = `saved_at IS NULL AND created_at < ?`

const unsavedPortfolioPhoto = `work_id IS NULL AND created_at < ?`

var errShareUploadFileKept = errors.New("share upload file delete failed")

type ShareUploadCleanup struct {
	Photos          int `json:"photos"`
	IntakePhotos    int `json:"intakePhotos"`
	MaterialPhotos  int `json:"materialPhotos"`
	Inspirations    int `json:"inspirations"`
	PortfolioPhotos int `json:"portfolioPhotos"`
	BorrowedPhotos  int `json:"borrowedPhotos"`
	FailedFiles     int `json:"failedFiles"`
}

type shareUploadKind struct {
	table string
	where string
}

func (s *Store) PruneStaleShareUploads(ctx context.Context) (ShareUploadCleanup, error) {
	cutoff := formatTime(s.Now().Add(-StaleShareUploadAge))
	var cleanup ShareUploadCleanup
	photos, failed, err := s.pruneShareUploads(ctx, shareUploadKind{table: "photos", where: unattachedLinkPhoto}, cutoff)
	cleanup.Photos, cleanup.FailedFiles = photos, failed
	if err != nil {
		return cleanup, err
	}
	intakePhotos, failed, err := s.pruneShareUploads(ctx, shareUploadKind{table: "client_intake_photos", where: unkeptIntakePhoto}, cutoff)
	cleanup.IntakePhotos = intakePhotos
	cleanup.FailedFiles += failed
	if err != nil {
		return cleanup, err
	}
	materialPhotos, failed, err := s.pruneShareUploads(ctx, shareUploadKind{table: "material_photos", where: unsavedMaterialPhoto}, cutoff)
	cleanup.MaterialPhotos = materialPhotos
	cleanup.FailedFiles += failed
	if err != nil {
		return cleanup, err
	}
	inspirations, failed, err := s.pruneShareUploads(ctx, shareUploadKind{table: "inspirations", where: unsavedInspiration}, cutoff)
	cleanup.Inspirations = inspirations
	cleanup.FailedFiles += failed
	if err != nil {
		return cleanup, err
	}
	portfolioPhotos, failed, err := s.pruneShareUploads(ctx, shareUploadKind{table: "portfolio_photos", where: unsavedPortfolioPhoto}, cutoff)
	cleanup.PortfolioPhotos = portfolioPhotos
	cleanup.FailedFiles += failed
	if err != nil {
		return cleanup, err
	}
	borrowedPhotos, failed, err := s.pruneShareUploads(ctx, shareUploadKind{table: "borrowed_sample_photos", where: unsavedBorrowedPhoto}, cutoff)
	cleanup.BorrowedPhotos = borrowedPhotos
	cleanup.FailedFiles += failed
	return cleanup, err
}

func (s *Store) pruneShareUploads(ctx context.Context, kind shareUploadKind, cutoff string) (int, int, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id FROM `+kind.table+` WHERE `+kind.where+` ORDER BY id LIMIT ?`, cutoff, maxShareUploadsPerSweep)
	if err != nil {
		return 0, 0, fmt.Errorf("list stale %s: %w", kind.table, err)
	}
	ids, err := collectIDs(rows)
	if err != nil {
		return 0, 0, err
	}
	deleted, failed := 0, 0
	for _, id := range ids {
		removed, err := s.pruneShareUpload(ctx, kind, cutoff, id)
		switch {
		case errors.Is(err, errShareUploadFileKept):
			failed++
		case err != nil:
			return deleted, failed, err
		case removed:
			deleted++
		}
	}
	return deleted, failed, nil
}

func (s *Store) pruneShareUpload(ctx context.Context, kind shareUploadKind, cutoff string, id int64) (bool, error) {
	removed := false
	err := s.inTx(ctx, func(tx *Tx) error {
		var fileName string
		err := tx.QueryRowContext(ctx,
			`SELECT file_name FROM `+kind.table+` WHERE id = ? AND `+kind.where+` FOR UPDATE`, id, cutoff).Scan(&fileName)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("lock stale %s: %w", kind.table, err)
		}
		for _, file := range withThumbs([]string{fileName}) {
			if err := s.photos.Delete(ctx, file); err != nil {
				slog.Warn("delete stale share upload file", "table", kind.table, "id", id, "error", err)
				return errShareUploadFileKept
			}
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+kind.table+` WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete stale %s: %w", kind.table, err)
		}
		removed = true
		return nil
	})
	return removed, err
}

func (s *Store) deleteUnattachedUpload(ctx context.Context, photoID int64) error {
	_, err := s.pruneShareUpload(ctx, shareUploadKind{table: "photos", where: unattachedLinkPhoto}, formatTime(s.Now().Add(time.Minute)), photoID)
	return err
}

func (s *Store) deleteUploadsLeftOut(ctx context.Context, photoIDs []int64) {
	for _, photoID := range photoIDs {
		if err := s.deleteUnattachedUpload(ctx, photoID); err != nil {
			slog.Warn("delete upload left out of a report", "photo", photoID, "error", err)
		}
	}
}
