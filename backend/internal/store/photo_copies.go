package store

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

type photoCopy struct {
	sourceID    int64
	fileName    string
	contentType string
	isReference bool
}

func photoSources(ctx context.Context, q queryer, query string, args ...any) ([]photoCopy, error) {
	sources := []photoCopy{}
	err := eachRow(ctx, q, "photos to copy", query, args, func(row rowScanner) error {
		var source photoCopy
		if err := row.Scan(&source.sourceID, &source.fileName, &source.contentType); err != nil {
			return err
		}
		sources = append(sources, source)
		return nil
	})
	return sources, err
}

func (s *Store) copyPhotoFiles(ctx context.Context, sources []photoCopy) ([]photoCopy, error) {
	var copies []photoCopy
	for _, source := range sources {
		copied, err := s.copyBlob(ctx, source)
		if errors.Is(err, blob.ErrNotFound) {
			slog.Warn("photo file to copy is missing", "photo", source.sourceID)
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

func (s *Store) copyBlob(ctx context.Context, source photoCopy) (photoCopy, error) {
	reader, _, err := s.openServableBlob(ctx, source.fileName)
	if err != nil {
		return photoCopy{}, err
	}
	content, err := io.ReadAll(io.LimitReader(reader, MaxPhotoBytes+1))
	_ = reader.Close()
	if err != nil {
		return photoCopy{}, fmt.Errorf("read photo to copy: %w", err)
	}
	name, err := randomToken()
	if err != nil {
		return photoCopy{}, err
	}
	copied := photoCopy{sourceID: source.sourceID, fileName: name + allowedPhotoTypes[source.contentType], contentType: source.contentType}
	if err := s.photos.Put(ctx, copied.fileName, copied.contentType, content); err != nil {
		return photoCopy{}, fmt.Errorf("copy photo: %w", err)
	}
	return copied, nil
}

func insertCasePhotoCopies(ctx context.Context, tx *Tx, caseID int64, copies []photoCopy, now string) ([]int64, error) {
	ids := make([]int64, 0, len(copies))
	for _, copied := range copies {
		var id int64
		err := tx.QueryRowContext(ctx,
			`INSERT INTO photos (case_id, file_name, content_type, created_at, is_reference) VALUES (?, ?, ?, ?, ?) RETURNING id`,
			caseID, copied.fileName, copied.contentType, now, copied.isReference).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert photo copy: %w", err)
		}
		ids = append(ids, id)
	}
	return ids, nil
}

func copiedFileNames(copies []photoCopy) []string {
	names := make([]string, 0, len(copies))
	for _, copied := range copies {
		names = append(names, copied.fileName)
	}
	return names
}
