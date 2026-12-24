package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

type hashedPhoto struct {
	photoCopy
	hash string
}

func (s *Store) putHashedPhoto(ctx context.Context, contentType string, data io.Reader) (hashedPhoto, error) {
	hasher := sha256.New()
	fileName, err := s.putPhotoFile(ctx, contentType, io.TeeReader(data, hasher))
	if err != nil {
		return hashedPhoto{}, err
	}
	return hashedPhoto{photoCopy: photoCopy{fileName: fileName, contentType: contentType}, hash: hex.EncodeToString(hasher.Sum(nil))}, nil
}

func checkInspirationLimit(ctx context.Context, q scopeQueryer, adding int) error {
	var saved int
	if err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM inspirations WHERE saved_at IS NOT NULL`).Scan(&saved); err != nil {
		return fmt.Errorf("count inspirations: %w", err)
	}
	if saved+adding > MaxInspirations {
		return fmt.Errorf("%w: the inspiration library is full", ErrWrongState)
	}
	return nil
}

func (s *Store) checkUnsavedInspirations(ctx context.Context) error {
	var unsaved int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM inspirations WHERE saved_at IS NULL`).Scan(&unsaved); err != nil {
		return fmt.Errorf("count unsaved inspirations: %w", err)
	}
	if unsaved >= maxUnsavedInspirationPhotos {
		return fmt.Errorf("%w: too many unsaved inspiration photos", ErrWrongState)
	}
	return nil
}

func insertInspiration(ctx context.Context, q scopeQueryer, photo hashedPhoto, room string, caseID sql.NullInt64, savedAt sql.NullString, now string) (int64, error) {
	var id int64
	err := q.QueryRowContext(ctx,
		`INSERT INTO inspirations (file_name, content_type, content_hash, room, source_case_id, created_at, updated_at, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		photo.fileName, photo.contentType, photo.hash, room, caseID, now, now, savedAt).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert inspiration: %w", err)
	}
	return id, nil
}

func (s *Store) SaveInspirationPhoto(ctx context.Context, contentType string, data io.Reader) (int64, error) {
	if err := checkInspirationLimit(ctx, s.db, 1); err != nil {
		return 0, err
	}
	if err := s.checkUnsavedInspirations(ctx); err != nil {
		return 0, err
	}
	photo, err := s.putHashedPhoto(ctx, contentType, data)
	if err != nil {
		return 0, err
	}
	id, err := insertInspiration(ctx, s.db, photo, "", sql.NullInt64{}, sql.NullString{}, s.timestamp())
	if err != nil {
		_ = s.photos.Delete(ctx, photo.fileName)
	}
	return id, err
}

func (s *Store) GetInspirationPhoto(ctx context.Context, id int64) (Photo, error) {
	photo := Photo{ID: id}
	err := s.db.QueryRowContext(ctx, `SELECT file_name, content_type FROM inspirations WHERE id = ?`, id).Scan(&photo.fileName, &photo.ContentType)
	return photo, notFoundIfNoRows(err)
}

func lockInspirations(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, `LOCK TABLE inspirations IN SHARE ROW EXCLUSIVE MODE`); err != nil {
		return fmt.Errorf("lock inspirations: %w", err)
	}
	return nil
}

func savedInspirationsByHash(ctx context.Context, tx *Tx, hashes []string) (map[string]int64, error) {
	saved := map[string]int64{}
	err := eachRow(ctx, tx, "inspirations with the same content",
		`SELECT content_hash, id FROM inspirations WHERE saved_at IS NOT NULL AND content_hash = ANY(?)`, []any{hashes},
		func(row rowScanner) error {
			var hash string
			var id int64
			if err := row.Scan(&hash, &id); err != nil {
				return err
			}
			saved[hash] = id
			return nil
		})
	return saved, err
}

type inspirationBatch struct {
	added    []int64
	repeated []int64
	existing []int64
}

func sortInspirationBatch(ctx context.Context, tx *Tx, photoIDs []int64) (inspirationBatch, error) {
	type upload struct {
		id    int64
		hash  string
		saved bool
	}
	uploads := []upload{}
	hashes := []string{}
	err := eachRow(ctx, tx, "uploaded inspirations", `SELECT id, content_hash, saved_at IS NOT NULL FROM inspirations WHERE id = ANY(?) ORDER BY id`, []any{photoIDs},
		func(row rowScanner) error {
			var one upload
			err := row.Scan(&one.id, &one.hash, &one.saved)
			uploads = append(uploads, one)
			hashes = append(hashes, one.hash)
			return err
		})
	if err != nil {
		return inspirationBatch{}, err
	}
	if len(uploads) == 0 {
		return inspirationBatch{}, fmt.Errorf("%w: inspiration photo is missing", ErrInvalid)
	}
	known, err := savedInspirationsByHash(ctx, tx, hashes)
	if err != nil {
		return inspirationBatch{}, err
	}
	var batch inspirationBatch
	for _, one := range uploads {
		if one.saved {
			batch.existing = append(batch.existing, one.id)
			continue
		}
		if existing, found := known[one.hash]; found {
			batch.repeated = append(batch.repeated, one.id)
			batch.existing = append(batch.existing, existing)
			continue
		}
		known[one.hash] = one.id
		batch.added = append(batch.added, one.id)
	}
	return batch, nil
}

func (s *Store) CreateInspirations(ctx context.Context, input InspirationBatchInput) (InspirationBatchResult, error) {
	tags, err := InspirationInput{Room: input.Room, Styles: input.Styles, Note: input.Note, Source: input.Source}.normalized()
	if err != nil {
		return InspirationBatchResult{}, err
	}
	if len(input.PhotoIDs) == 0 || len(input.PhotoIDs) > MaxInspirationBatch {
		return InspirationBatchResult{}, fmt.Errorf("%w: add 1 to 60 inspiration photos", ErrInvalid)
	}
	styles, err := json.Marshal(tags.Styles)
	if err != nil {
		return InspirationBatchResult{}, fmt.Errorf("encode inspiration styles: %w", err)
	}
	var batch inspirationBatch
	var dropped []string
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockInspirations(ctx, tx); err != nil {
			return err
		}
		if batch, err = sortInspirationBatch(ctx, tx, input.PhotoIDs); err != nil {
			return err
		}
		if err := checkInspirationLimit(ctx, tx, len(batch.added)); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `UPDATE inspirations SET room = ?, styles = ?, note = ?, source = ?, updated_at = ?, saved_at = ? WHERE id = ANY(?)`,
			tags.Room, string(styles), tags.Note, tags.Source, now, now, nonNilIDs(batch.added)); err != nil {
			return fmt.Errorf("save inspirations: %w", err)
		}
		if _, err := addInspirationTags(ctx, tx, batch.existing, tags.Room, tags.Styles, true, now); err != nil {
			return err
		}
		dropped, err = dropRepeatedInspirations(ctx, tx, batch.repeated)
		return err
	})
	if err != nil {
		return InspirationBatchResult{}, err
	}
	s.deleteBlobs(ctx, withThumbs(dropped))
	return InspirationBatchResult{Added: len(batch.added), Duplicate: len(batch.repeated)}, nil
}

func dropRepeatedInspirations(ctx context.Context, tx *Tx, ids []int64) ([]string, error) {
	var names []string
	err := eachRow(ctx, tx, "repeated inspirations", `DELETE FROM inspirations WHERE id = ANY(?) AND saved_at IS NULL RETURNING file_name`, []any{nonNilIDs(ids)},
		func(row rowScanner) error {
			var name string
			err := row.Scan(&name)
			names = append(names, name)
			return err
		})
	return names, err
}

type casePhotoSource struct {
	photoCopy
	caseID        int64
	inspirationID sql.NullInt64
}

func (s *Store) casePhotoForInspiration(ctx context.Context, photoID int64) (casePhotoSource, error) {
	source := casePhotoSource{photoCopy: photoCopy{sourceID: photoID}}
	err := s.db.QueryRowContext(ctx,
		`SELECT case_id, file_name, content_type, inspiration_id FROM photos
		 WHERE id = ? AND expense_id IS NULL AND transfer_milestone_id IS NULL AND crew_claim_id IS NULL AND crew_claim_assignment_id IS NULL`, photoID).
		Scan(&source.caseID, &source.fileName, &source.contentType, &source.inspirationID)
	return source, notFoundIfNoRows(err)
}

func (s *Store) SaveCasePhotoAsInspiration(ctx context.Context, photoID int64, input InspirationFromPhotoInput) (SavedInspiration, error) {
	if _, err := checkedInspirationTags(input.Room, nil); err != nil {
		return SavedInspiration{}, err
	}
	source, err := s.casePhotoForInspiration(ctx, photoID)
	if err != nil {
		return SavedInspiration{}, err
	}
	if source.inspirationID.Valid {
		return SavedInspiration{ID: source.inspirationID.Int64}, nil
	}
	reader, _, err := s.openServableBlob(ctx, source.fileName)
	if errors.Is(err, blob.ErrNotFound) {
		return SavedInspiration{}, ErrNotFound
	}
	if err != nil {
		return SavedInspiration{}, fmt.Errorf("open photo to save as inspiration: %w", err)
	}
	photo, err := s.putHashedPhoto(ctx, source.contentType, reader)
	_ = reader.Close()
	if err != nil {
		return SavedInspiration{}, err
	}
	saved, err := s.linkCasePhotoAsInspiration(ctx, source, photo, input.Room)
	if err != nil || !saved.Created {
		s.deleteBlobs(ctx, []string{photo.fileName})
	}
	return saved, err
}

func (s *Store) linkCasePhotoAsInspiration(ctx context.Context, source casePhotoSource, photo hashedPhoto, room string) (SavedInspiration, error) {
	var saved SavedInspiration
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockInspirations(ctx, tx); err != nil {
			return err
		}
		known, err := savedInspirationsByHash(ctx, tx, []string{photo.hash})
		if err != nil {
			return err
		}
		if saved.ID = known[photo.hash]; saved.ID == 0 {
			if err := checkInspirationLimit(ctx, tx, 1); err != nil {
				return err
			}
			now := s.timestamp()
			saved.Created = true
			saved.ID, err = insertInspiration(ctx, tx, photo, room, sql.NullInt64{Int64: source.caseID, Valid: true}, sql.NullString{String: now, Valid: true}, now)
			if err != nil {
				return err
			}
		}
		return linkInspirationPhoto(ctx, tx, source.sourceID, saved.ID)
	})
	return saved, err
}
