package store

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"image"
	"io"

	_ "golang.org/x/image/webp"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const (
	MaxPortfolioPhotos        = 30
	maxUnsavedPortfolioPhotos = 60
)

var portfolioSize = PhotoSize{maxEdge: 1920, quality: 82}

var errUnreadablePhoto = fmt.Errorf("%w: a portfolio photo cannot be read", ErrInvalid)

func withoutMetadata(source io.Reader) ([]byte, error) {
	data, err := readPhoto(source)
	if err != nil {
		return nil, err
	}
	if err := checkDecodedSize(data); err != nil {
		return nil, errUnreadablePhoto
	}
	thumbnailing.Lock()
	defer thumbnailing.Unlock()
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, errUnreadablePhoto
	}
	return encodeFitted(img, data, portfolioSize)
}

func (s *Store) putPortfolioFile(ctx context.Context, source io.Reader) (string, error) {
	content, err := withoutMetadata(source)
	if err != nil {
		return "", err
	}
	name, err := randomToken()
	if err != nil {
		return "", err
	}
	fileName := name + allowedPhotoTypes[ThumbContentType]
	if err := s.photos.Put(ctx, fileName, ThumbContentType, content); err != nil {
		return "", fmt.Errorf("store portfolio photo: %w", err)
	}
	return fileName, nil
}

func (s *Store) SavePortfolioPhoto(ctx context.Context, contentType string, data io.Reader) (int64, error) {
	if !AllowedPhotoType(contentType) {
		return 0, fmt.Errorf("%w: unsupported photo type", ErrInvalid)
	}
	var unsaved int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM portfolio_photos WHERE work_id IS NULL`).Scan(&unsaved); err != nil {
		return 0, fmt.Errorf("count unsaved portfolio photos: %w", err)
	}
	if unsaved >= maxUnsavedPortfolioPhotos {
		return 0, fmt.Errorf("%w: too many unsaved portfolio photos", ErrWrongState)
	}
	fileName, err := s.putPortfolioFile(ctx, data)
	if err != nil {
		return 0, err
	}
	var id int64
	err = s.db.QueryRowContext(ctx, `INSERT INTO portfolio_photos (file_name, content_type, created_at) VALUES (?, ?, ?) RETURNING id`,
		fileName, ThumbContentType, s.timestamp()).Scan(&id)
	if err != nil {
		s.deleteBlobs(ctx, []string{fileName})
		return 0, fmt.Errorf("insert portfolio photo: %w", err)
	}
	return id, nil
}

func (s *Store) GetPortfolioPhoto(ctx context.Context, id int64) (Photo, error) {
	photo := Photo{ID: id}
	err := s.db.QueryRowContext(ctx, `SELECT file_name, content_type FROM portfolio_photos WHERE id = ?`, id).Scan(&photo.fileName, &photo.ContentType)
	return photo, notFoundIfNoRows(err)
}

type PortfolioPhotoRef struct {
	ID            int64 `json:"id"`
	CasePhotoID   int64 `json:"casePhotoId"`
	InspirationID int64 `json:"inspirationId"`
}

func (ref PortfolioPhotoRef) valid() bool {
	picked := 0
	for _, id := range []int64{ref.ID, ref.CasePhotoID, ref.InspirationID} {
		if id < 0 {
			return false
		}
		if id > 0 {
			picked++
		}
	}
	return picked == 1
}

type portfolioFiles map[PortfolioPhotoRef]string

func (files portfolioFiles) names() []string {
	names := make([]string, 0, len(files))
	for _, name := range files {
		names = append(names, name)
	}
	return names
}

func (s *Store) copyIntoPortfolio(ctx context.Context, caseID int64, refs []PortfolioPhotoRef) (portfolioFiles, error) {
	var casePhotoIDs, inspirationIDs []int64
	for _, ref := range refs {
		if ref.CasePhotoID > 0 {
			casePhotoIDs = append(casePhotoIDs, ref.CasePhotoID)
		}
		if ref.InspirationID > 0 {
			inspirationIDs = append(inspirationIDs, ref.InspirationID)
		}
	}
	casePhotos, err := photoSources(ctx, s.db,
		`SELECT p.id, p.file_name, p.content_type FROM photos p WHERE p.id = ANY(?) AND p.case_id = ? AND `+viewablePhoto+` AND `+pairablePhotoFilter,
		nonNilIDs(casePhotoIDs), caseID)
	if err != nil {
		return nil, err
	}
	inspirations, err := photoSources(ctx, s.db,
		`SELECT id, file_name, content_type FROM inspirations
		 WHERE id = ANY(?) AND saved_at IS NOT NULL AND (source_case_id = ? OR (source_case_id IS NULL AND source = ''))`,
		nonNilIDs(inspirationIDs), caseID)
	if err != nil {
		return nil, err
	}
	sources := map[PortfolioPhotoRef]photoCopy{}
	for _, photo := range casePhotos {
		sources[PortfolioPhotoRef{CasePhotoID: photo.sourceID}] = photo
	}
	for _, photo := range inspirations {
		sources[PortfolioPhotoRef{InspirationID: photo.sourceID}] = photo
	}
	files := portfolioFiles{}
	for _, ref := range refs {
		if ref.ID > 0 || files[ref] != "" {
			continue
		}
		source, found := sources[ref]
		if !found {
			s.deleteBlobs(ctx, files.names())
			return nil, fmt.Errorf("%w: a portfolio photo is not from this case", ErrInvalid)
		}
		name, err := s.copyPortfolioFile(ctx, source)
		if err != nil {
			s.deleteBlobs(ctx, files.names())
			return nil, err
		}
		files[ref] = name
	}
	return files, nil
}

func (s *Store) copyPortfolioFile(ctx context.Context, source photoCopy) (string, error) {
	reader, _, err := s.openServableBlob(ctx, source.fileName)
	if errors.Is(err, blob.ErrNotFound) {
		return "", errUnreadablePhoto
	}
	if err != nil {
		return "", fmt.Errorf("open photo for the portfolio: %w", err)
	}
	defer func() { _ = reader.Close() }()
	return s.putPortfolioFile(ctx, reader)
}

type portfolioPlace struct {
	ref      PortfolioPhotoRef
	space    string
	position int
	before   bool
	cover    bool
}

func placePortfolioPhoto(ctx context.Context, tx *Tx, workID int64, place portfolioPlace, files portfolioFiles, now string) error {
	if place.ref.ID > 0 {
		result, err := tx.ExecContext(ctx,
			`UPDATE portfolio_photos SET work_id = ?, space = ?, position = ?, is_before = ?, is_cover = ? WHERE id = ? AND (work_id = ? OR work_id IS NULL)`,
			workID, place.space, place.position, place.before, place.cover, place.ref.ID, workID)
		if err != nil {
			return fmt.Errorf("place portfolio photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: a portfolio photo is missing", ErrInvalid)
		}
		return nil
	}
	_, err := tx.ExecContext(ctx,
		`INSERT INTO portfolio_photos (work_id, file_name, content_type, space, position, is_before, is_cover, source_photo_id, source_inspiration_id, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		workID, files[place.ref], ThumbContentType, place.space, place.position, place.before, place.cover, idOrNull(place.ref.CasePhotoID), idOrNull(place.ref.InspirationID), now)
	if err != nil {
		return fmt.Errorf("insert portfolio photo: %w", err)
	}
	return nil
}

func idOrNull(id int64) sql.NullInt64 {
	return sql.NullInt64{Int64: id, Valid: id > 0}
}
