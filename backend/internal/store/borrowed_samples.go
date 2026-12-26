package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxBorrowedAtOnce          = 20
	maxBorrowedAnswers         = 200
	maxBorrowedNameRunes       = 60
	borrowedReturnNoticeDays   = 2
	maxBorrowedVendorsToChoose = 60
)

type BorrowedPlaceInput struct {
	Vendor      string `json:"vendor"`
	ReturnOn    string `json:"returnOn"`
	CaseID      int64  `json:"caseId"`
	SelectionID int64  `json:"selectionId"`
	MaterialID  int64  `json:"materialId"`
}

type BorrowedPieceInput struct {
	Name    string `json:"name"`
	PhotoID int64  `json:"photoId"`
}

type BorrowedSamplesInput struct {
	BorrowedPlaceInput
	Samples []BorrowedPieceInput `json:"samples"`
}

type BorrowedSampleInput struct {
	BorrowedPlaceInput
	BorrowedPieceInput
}

type BorrowedReturnInput struct {
	IDs      []int64 `json:"ids"`
	Returned bool    `json:"returned"`
}

type BorrowedExtendInput struct {
	IDs      []int64 `json:"ids"`
	ReturnOn string  `json:"returnOn"`
}

type BorrowedSample struct {
	ID int64 `json:"id"`
	BorrowedSampleInput
	BorrowedOn    string     `json:"borrowedOn"`
	CaseName      string     `json:"caseName"`
	SelectionName string     `json:"selectionName"`
	MaterialName  string     `json:"materialName"`
	ReturnedAt    *time.Time `json:"returnedAt"`
}

type BorrowedSamples struct {
	Samples []BorrowedSample `json:"samples"`
	Vendors []string         `json:"vendors"`
}

type BorrowedDue struct {
	Vendor   string `json:"vendor"`
	Count    int    `json:"count"`
	ReturnOn string `json:"returnOn"`
}

func (input BorrowedPlaceInput) normalized() (BorrowedPlaceInput, error) {
	input.Vendor = strings.TrimSpace(input.Vendor)
	switch {
	case input.Vendor == "":
		return input, fmt.Errorf("%w: a borrowed sample needs a vendor", ErrInvalid)
	case tooLong(input.Vendor, maxMaterialVendorRunes):
		return input, fmt.Errorf("%w: borrowed sample text is too long", ErrInvalid)
	case input.SelectionID != 0 && input.CaseID == 0:
		return input, fmt.Errorf("%w: the borrowed sample's selection is not in this case", ErrInvalid)
	}
	return input, borrowedDay(input.ReturnOn)
}

func borrowedDay(day string) error {
	if validDate(day) != nil {
		return fmt.Errorf("%w: a borrowed sample needs a return day", ErrInvalid)
	}
	return nil
}

func (input BorrowedPieceInput) normalized() (BorrowedPieceInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	if tooLong(input.Name, maxBorrowedNameRunes) {
		return input, fmt.Errorf("%w: borrowed sample text is too long", ErrInvalid)
	}
	if input.Name == "" && input.PhotoID == 0 {
		return input, fmt.Errorf("%w: a borrowed sample needs a photo or a name", ErrInvalid)
	}
	return input, nil
}

func (s *Store) queryBorrowedSamples(ctx context.Context, q queryer, where string, args ...any) ([]BorrowedSample, error) {
	samples := []BorrowedSample{}
	err := eachRow(ctx, q, "borrowed samples",
		`SELECT b.id, b.vendor, b.name, b.borrowed_on, b.return_on, COALESCE(p.id, 0), COALESCE(c.id, 0), COALESCE(c.name, ''),
		   COALESCE(sel.id, 0), COALESCE(concat_ws(' ', NULLIF(sel.item, ''), NULLIF(sel.spec, '')), ''),
		   COALESCE(m.id, 0), COALESCE(concat_ws(' ', m.name, NULLIF(m.spec, '')), ''), b.returned_at
		 FROM borrowed_samples b LEFT JOIN borrowed_sample_photos p ON p.sample_id = b.id
		 LEFT JOIN cases c ON c.id = b.case_id LEFT JOIN material_selections sel ON sel.id = b.selection_id LEFT JOIN materials m ON m.id = b.material_id
		 WHERE `+where+` ORDER BY b.returned_at DESC NULLS FIRST, b.return_on, b.id`, args,
		func(row rowScanner) error {
			var sample BorrowedSample
			var returnedAt sql.NullString
			err := row.Scan(&sample.ID, &sample.Vendor, &sample.Name, &sample.BorrowedOn, &sample.ReturnOn, &sample.PhotoID, &sample.CaseID, &sample.CaseName,
				&sample.SelectionID, &sample.SelectionName, &sample.MaterialID, &sample.MaterialName, &returnedAt)
			sample.ReturnedAt = parseTime(returnedAt)
			samples = append(samples, sample)
			return err
		})
	return samples, err
}

func (s *Store) ListBorrowedSamples(ctx context.Context) (BorrowedSamples, error) {
	list := BorrowedSamples{}
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			list.Samples, err = s.queryBorrowedSamples(ctx, s.db, `c.id IS NULL OR NOT c.is_sample`)
			return err
		},
		func(ctx context.Context) (err error) {
			list.Vendors, err = s.vendorsToBorrowFrom(ctx)
			return err
		})
	return list, err
}

func (s *Store) vendorsToBorrowFrom(ctx context.Context) ([]string, error) {
	vendors := []string{}
	err := eachRow(ctx, s.db, "vendors to borrow from",
		`SELECT name FROM (
		   SELECT vendor AS name, 1 AS place, MAX(id) AS latest, COUNT(*) AS times FROM borrowed_samples GROUP BY vendor
		   UNION ALL SELECT vendor, 2, 0, COUNT(*) FROM (
		     SELECT TRIM(vendor) AS vendor FROM materials
		     UNION ALL SELECT TRIM(mo.vendor) FROM material_orders mo JOIN cases c ON c.id = mo.case_id WHERE NOT c.is_sample) bought WHERE vendor <> '' GROUP BY vendor
		   UNION ALL SELECT name, 3, 0, 0 FROM crew_contacts) known
		 ORDER BY place, latest DESC, times DESC, name`, nil,
		func(row rowScanner) error {
			var name string
			if err := row.Scan(&name); err != nil {
				return err
			}
			if len(vendors) < maxBorrowedVendorsToChoose && knownVendor(vendors, name) == "" {
				vendors = append(vendors, name)
			}
			return nil
		})
	return vendors, err
}

func knownVendor(vendors []string, name string) string {
	for _, vendor := range vendors {
		if domain.SameVendor(vendor, name) {
			return vendor
		}
	}
	return ""
}

func (s *Store) ListBorrowedDue(ctx context.Context) ([]BorrowedDue, error) {
	soon := s.snoozeToday().AddDate(0, 0, borrowedReturnNoticeDays).Format(time.DateOnly)
	due := []BorrowedDue{}
	err := eachRow(ctx, s.db, "borrowed samples to return",
		`SELECT b.vendor, COUNT(*), MIN(b.return_on) FROM borrowed_samples b LEFT JOIN cases c ON c.id = b.case_id
		 WHERE b.returned_at IS NULL AND b.return_on <= ? AND (c.id IS NULL OR NOT c.is_sample) GROUP BY b.vendor ORDER BY MIN(b.return_on), b.vendor`, []any{soon},
		func(row rowScanner) error {
			var vendor BorrowedDue
			err := row.Scan(&vendor.Vendor, &vendor.Count, &vendor.ReturnOn)
			due = append(due, vendor)
			return err
		})
	return due, err
}

func (s *Store) readBorrowedForCase(ctx context.Context, caseID int64, samples *[]BorrowedSample) (err error) {
	*samples, err = s.queryBorrowedSamples(ctx, s.db, `b.case_id = ? AND b.returned_at IS NULL`, caseID)
	return err
}

func vendorAsWritten(ctx context.Context, tx *Tx, name string) (string, error) {
	var earlier []string
	err := eachRow(ctx, tx, "vendors borrowed from", `SELECT vendor FROM borrowed_samples GROUP BY vendor ORDER BY MAX(id) DESC`, nil, func(row rowScanner) error {
		var vendor string
		err := row.Scan(&vendor)
		earlier = append(earlier, vendor)
		return err
	})
	if known := knownVendor(earlier, name); known != "" {
		return known, err
	}
	return name, err
}

func checkBorrowedPlace(ctx context.Context, tx *Tx, place BorrowedPlaceInput) error {
	var inCase, inSelection, inLibrary bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM cases WHERE id = ? AND NOT is_sample), EXISTS (SELECT 1 FROM material_selections WHERE id = ? AND case_id = ?), EXISTS (SELECT 1 FROM materials WHERE id = ?)`,
		place.CaseID, place.SelectionID, place.CaseID, place.MaterialID).Scan(&inCase, &inSelection, &inLibrary)
	switch {
	case err != nil:
		return fmt.Errorf("check where a borrowed sample is: %w", err)
	case place.CaseID != 0 && !inCase:
		return fmt.Errorf("%w: the borrowed sample's case is missing", ErrInvalid)
	case place.SelectionID != 0 && !inSelection:
		return fmt.Errorf("%w: the borrowed sample's selection is not in this case", ErrInvalid)
	case place.MaterialID != 0 && !inLibrary:
		return fmt.Errorf("%w: the borrowed sample's material is missing", ErrInvalid)
	}
	return nil
}

func nullWhenZero(id int64) sql.NullInt64 {
	return sql.NullInt64{Int64: id, Valid: id != 0}
}

func attachBorrowedPhoto(ctx context.Context, tx *Tx, sampleID, photoID int64) error {
	if photoID == 0 {
		return nil
	}
	result, err := tx.ExecContext(ctx, `UPDATE borrowed_sample_photos SET sample_id = ? WHERE id = ? AND (sample_id IS NULL OR sample_id = ?)`, sampleID, photoID, sampleID)
	if err != nil {
		return fmt.Errorf("attach borrowed sample photo: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return fmt.Errorf("%w: borrowed sample photo is missing", ErrInvalid)
	}
	return nil
}

func dropBorrowedPhoto(ctx context.Context, tx *Tx, sampleID, keep int64) ([]string, error) {
	var name string
	err := tx.QueryRowContext(ctx, `DELETE FROM borrowed_sample_photos WHERE sample_id = ? AND id <> ? RETURNING file_name`, sampleID, keep).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("drop borrowed sample photo: %w", err)
	}
	return []string{name}, nil
}

func (s *Store) BorrowSamples(ctx context.Context, input BorrowedSamplesInput) ([]BorrowedSample, error) {
	place, err := input.normalized()
	if err != nil {
		return nil, err
	}
	if len(input.Samples) == 0 || len(input.Samples) > MaxBorrowedAtOnce {
		return nil, fmt.Errorf("%w: borrow 1 to 20 samples at once", ErrInvalid)
	}
	var ids []int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := checkBorrowedPlace(ctx, tx, place); err != nil {
			return err
		}
		if place.Vendor, err = vendorAsWritten(ctx, tx, place.Vendor); err != nil {
			return err
		}
		now := s.timestamp()
		for _, piece := range input.Samples {
			piece, err := piece.normalized()
			if err != nil {
				return err
			}
			var id int64
			err = tx.QueryRowContext(ctx,
				`INSERT INTO borrowed_samples (vendor, name, borrowed_on, return_on, case_id, selection_id, material_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
				place.Vendor, piece.Name, s.today(), place.ReturnOn, nullWhenZero(place.CaseID), nullWhenZero(place.SelectionID), nullWhenZero(place.MaterialID), now, now).Scan(&id)
			if err != nil {
				return fmt.Errorf("insert borrowed sample: %w", err)
			}
			if err := attachBorrowedPhoto(ctx, tx, id, piece.PhotoID); err != nil {
				return err
			}
			ids = append(ids, id)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.queryBorrowedSamples(ctx, s.db, `b.id = ANY(?)`, ids)
}

func (s *Store) UpdateBorrowedSample(ctx context.Context, id int64, input BorrowedSampleInput) (BorrowedSample, error) {
	place, err := input.BorrowedPlaceInput.normalized()
	if err != nil {
		return BorrowedSample{}, err
	}
	piece, err := input.BorrowedPieceInput.normalized()
	if err != nil {
		return BorrowedSample{}, err
	}
	var dropped []string
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := checkBorrowedPlace(ctx, tx, place); err != nil {
			return err
		}
		if place.Vendor, err = vendorAsWritten(ctx, tx, place.Vendor); err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx,
			`UPDATE borrowed_samples SET vendor = ?, name = ?, return_on = ?, case_id = ?, selection_id = ?, material_id = ?, updated_at = ? WHERE id = ?`,
			place.Vendor, piece.Name, place.ReturnOn, nullWhenZero(place.CaseID), nullWhenZero(place.SelectionID), nullWhenZero(place.MaterialID), s.timestamp(), id)
		if err != nil {
			return fmt.Errorf("update borrowed sample: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		if dropped, err = dropBorrowedPhoto(ctx, tx, id, piece.PhotoID); err != nil {
			return err
		}
		return attachBorrowedPhoto(ctx, tx, id, piece.PhotoID)
	})
	if err != nil {
		return BorrowedSample{}, err
	}
	s.deleteBlobs(ctx, withThumbs(dropped))
	samples, err := s.queryBorrowedSamples(ctx, s.db, `b.id = ?`, id)
	if err != nil {
		return BorrowedSample{}, err
	}
	if len(samples) == 0 {
		return BorrowedSample{}, ErrNotFound
	}
	return samples[0], nil
}

func (s *Store) DeleteBorrowedSample(ctx context.Context, id int64) error {
	var dropped []string
	err := s.inTx(ctx, func(tx *Tx) (err error) {
		if dropped, err = dropBorrowedPhoto(ctx, tx, id, 0); err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx, `DELETE FROM borrowed_samples WHERE id = ?`, id)
		if err != nil {
			return fmt.Errorf("delete borrowed sample: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return nil
	})
	if err != nil {
		return err
	}
	s.deleteBlobs(ctx, withThumbs(dropped))
	return nil
}

func (s *Store) ReturnBorrowedSamples(ctx context.Context, input BorrowedReturnInput) ([]BorrowedSample, error) {
	if !input.Returned {
		return s.changeBorrowed(ctx, input.IDs, `returned_at = NULL`)
	}
	return s.changeBorrowed(ctx, input.IDs, `returned_at = COALESCE(returned_at, ?)`, s.timestamp())
}

func (s *Store) ExtendBorrowedSamples(ctx context.Context, input BorrowedExtendInput) ([]BorrowedSample, error) {
	if err := borrowedDay(input.ReturnOn); err != nil {
		return nil, err
	}
	return s.changeBorrowed(ctx, input.IDs, `return_on = ?`, input.ReturnOn)
}

func (s *Store) changeBorrowed(ctx context.Context, ids []int64, change string, args ...any) ([]BorrowedSample, error) {
	if len(ids) == 0 || len(ids) > maxBorrowedAnswers {
		return nil, fmt.Errorf("%w: choose the borrowed samples", ErrInvalid)
	}
	result, err := s.db.ExecContext(ctx, `UPDATE borrowed_samples SET `+change+`, updated_at = ? WHERE id = ANY(?)`, append(args, s.timestamp(), ids)...)
	if err != nil {
		return nil, fmt.Errorf("change borrowed samples: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return nil, ErrNotFound
	}
	return s.queryBorrowedSamples(ctx, s.db, `b.id = ANY(?)`, ids)
}

func (s *Store) SaveBorrowedPhoto(ctx context.Context, contentType string, data io.Reader) (int64, error) {
	fileName, err := s.putPhotoFile(ctx, contentType, data)
	if err != nil {
		return 0, err
	}
	var id int64
	err = s.db.QueryRowContext(ctx, `INSERT INTO borrowed_sample_photos (file_name, content_type, created_at) VALUES (?, ?, ?) RETURNING id`, fileName, contentType, s.timestamp()).Scan(&id)
	if err != nil {
		_ = s.photos.Delete(ctx, fileName)
		return 0, fmt.Errorf("insert borrowed sample photo: %w", err)
	}
	return id, nil
}

func (s *Store) GetBorrowedPhoto(ctx context.Context, id int64) (Photo, error) {
	photo := Photo{ID: id}
	err := s.db.QueryRowContext(ctx, `SELECT file_name, content_type FROM borrowed_sample_photos WHERE id = ?`, id).Scan(&photo.fileName, &photo.ContentType)
	if err != nil {
		return Photo{}, notFoundIfNoRows(err)
	}
	return photo, nil
}
