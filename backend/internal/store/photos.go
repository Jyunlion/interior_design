package store

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

const MaxPhotoBytes = 15 << 20

var allowedPhotoTypes = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
	"image/heic": ".heic",
}

type Photo struct {
	ID            int64  `json:"id"`
	CaseID        int64  `json:"caseId"`
	ContentType   string `json:"contentType"`
	SiteLogID     *int64 `json:"siteLogId"`
	ChangeOrderID *int64 `json:"changeOrderId"`
	fileName      string
}

type photoOwner int

const (
	photoOwnerSiteLog photoOwner = iota
	photoOwnerChangeOrder
)

func AllowedPhotoType(contentType string) bool {
	_, ok := allowedPhotoTypes[contentType]
	return ok
}

func (s *Store) SavePhoto(ctx context.Context, caseID int64, contentType string, data io.Reader) (Photo, error) {
	extension, ok := allowedPhotoTypes[contentType]
	if !ok {
		return Photo{}, fmt.Errorf("%w: unsupported photo type", ErrInvalid)
	}
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return Photo{}, err
	}
	token, err := randomToken()
	if err != nil {
		return Photo{}, err
	}
	fileName := token + extension
	if err := s.writePhotoFile(fileName, data); err != nil {
		return Photo{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`INSERT INTO photos (case_id, file_name, content_type, created_at) VALUES (?, ?, ?, ?)`,
		caseID, fileName, contentType, s.timestamp())
	if err != nil {
		_ = os.Remove(filepath.Join(s.uploadsDir, fileName))
		return Photo{}, fmt.Errorf("insert photo: %w", err)
	}
	id, err := result.LastInsertId()
	if err != nil {
		return Photo{}, fmt.Errorf("photo id: %w", err)
	}
	return s.GetPhoto(ctx, id)
}

func (s *Store) writePhotoFile(fileName string, data io.Reader) error {
	root, err := os.OpenRoot(s.uploadsDir)
	if err != nil {
		return fmt.Errorf("open uploads dir: %w", err)
	}
	defer func() { _ = root.Close() }()
	file, err := root.OpenFile(fileName, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("create photo file: %w", err)
	}
	written, copyErr := io.Copy(file, io.LimitReader(data, MaxPhotoBytes+1))
	closeErr := file.Close()
	if copyErr == nil && written > MaxPhotoBytes {
		copyErr = fmt.Errorf("%w: photo is larger than 15 MB", ErrInvalid)
	}
	if copyErr != nil || closeErr != nil {
		_ = root.Remove(fileName)
		if copyErr != nil {
			return copyErr
		}
		return fmt.Errorf("close photo file: %w", closeErr)
	}
	return nil
}

func (s *Store) GetPhoto(ctx context.Context, id int64) (Photo, error) {
	var photo Photo
	var siteLogID, changeOrderID sql.NullInt64
	err := s.db.QueryRowContext(ctx,
		`SELECT id, case_id, file_name, content_type, site_log_id, change_order_id FROM photos WHERE id = ?`, id).
		Scan(&photo.ID, &photo.CaseID, &photo.fileName, &photo.ContentType, &siteLogID, &changeOrderID)
	if err != nil {
		return Photo{}, notFoundIfNoRows(err)
	}
	if siteLogID.Valid {
		photo.SiteLogID = &siteLogID.Int64
	}
	if changeOrderID.Valid {
		photo.ChangeOrderID = &changeOrderID.Int64
	}
	return photo, nil
}

func (s *Store) OpenPhotoFile(photo Photo) (*os.File, error) {
	root, err := os.OpenRoot(s.uploadsDir)
	if err != nil {
		return nil, fmt.Errorf("open uploads dir: %w", err)
	}
	defer func() { _ = root.Close() }()
	file, err := root.Open(photo.fileName)
	if err != nil {
		return nil, fmt.Errorf("open photo file: %w", err)
	}
	return file, nil
}

func attachPhotos(ctx context.Context, tx *sql.Tx, caseID int64, photoIDs []int64, owner photoOwner, ownerID int64) error {
	query := `UPDATE photos SET site_log_id = ? WHERE id = ? AND case_id = ?`
	if owner == photoOwnerChangeOrder {
		query = `UPDATE photos SET change_order_id = ? WHERE id = ? AND case_id = ?`
	}
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx, query, ownerID, photoID, caseID)
		if err != nil {
			return fmt.Errorf("attach photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: photo %d does not belong to this case", ErrInvalid, photoID)
		}
	}
	return nil
}

func photoIDsFor(ctx context.Context, q queryer, owner photoOwner, ownerID int64) ([]int64, error) {
	query := `SELECT id FROM photos WHERE site_log_id = ? ORDER BY id`
	if owner == photoOwnerChangeOrder {
		query = `SELECT id FROM photos WHERE change_order_id = ? ORDER BY id`
	}
	rows, err := q.QueryContext(ctx, query, ownerID)
	if err != nil {
		return nil, fmt.Errorf("photo ids: %w", err)
	}
	ids, err := collectIDs(rows)
	return nonNilIDs(ids), err
}
