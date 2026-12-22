package store

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxMaterialPhotos       = 10
	maxMaterialTradeRunes   = 30
	maxMaterialNameRunes    = 60
	maxMaterialSpecRunes    = 200
	maxMaterialVendorRunes  = 50
	maxMaterialContactRunes = 100
	maxMaterialUnitRunes    = 10
	maxMaterialNoteRunes    = 500
)

type MaterialInput struct {
	Trade         string  `json:"trade"`
	Name          string  `json:"name"`
	Spec          string  `json:"spec"`
	Vendor        string  `json:"vendor"`
	VendorContact string  `json:"vendorContact"`
	Price         int64   `json:"price"`
	Unit          string  `json:"unit"`
	Note          string  `json:"note"`
	PhotoIDs      []int64 `json:"photoIds"`
	LeadDays      int     `json:"leadDays"`
}

type Material struct {
	ID int64 `json:"id"`
	MaterialInput
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type SavedMaterial struct {
	Material Material `json:"material"`
	Created  bool     `json:"created"`
}

func (input MaterialInput) normalized() (MaterialInput, error) {
	limits := []struct {
		value *string
		max   int
	}{
		{&input.Trade, maxMaterialTradeRunes},
		{&input.Name, maxMaterialNameRunes},
		{&input.Spec, maxMaterialSpecRunes},
		{&input.Vendor, maxMaterialVendorRunes},
		{&input.VendorContact, maxMaterialContactRunes},
		{&input.Unit, maxMaterialUnitRunes},
		{&input.Note, maxMaterialNoteRunes},
	}
	for _, limit := range limits {
		*limit.value = strings.TrimSpace(*limit.value)
		if utf8.RuneCountInString(*limit.value) > limit.max {
			return input, fmt.Errorf("%w: material text is too long", ErrInvalid)
		}
	}
	switch {
	case input.Name == "":
		return input, fmt.Errorf("%w: material name is required", ErrInvalid)
	case input.Price < 0:
		return input, fmt.Errorf("%w: material price must not be negative", ErrInvalid)
	case input.LeadDays < 0 || input.LeadDays > maxMaterialLeadDays:
		return input, fmt.Errorf("%w: material lead days are out of range", ErrInvalid)
	case len(input.PhotoIDs) > MaxMaterialPhotos:
		return input, fmt.Errorf("%w: too many material photos", ErrInvalid)
	}
	return input, nil
}

const materialColumns = `id, trade, name, spec, vendor, vendor_contact, price, unit, note, created_at, updated_at, lead_days`

func scanMaterial(row rowScanner) (Material, error) {
	var material Material
	var createdAt, updatedAt string
	err := row.Scan(&material.ID, &material.Trade, &material.Name, &material.Spec, &material.Vendor, &material.VendorContact,
		&material.Price, &material.Unit, &material.Note, &createdAt, &updatedAt, &material.LeadDays)
	if err != nil {
		return Material{}, err
	}
	material.CreatedAt = mustParseTime(createdAt)
	material.UpdatedAt = mustParseTime(updatedAt)
	material.PhotoIDs = []int64{}
	return material, nil
}

func queryMaterials(ctx context.Context, q queryer, where string, args ...any) ([]Material, error) {
	materials := []Material{}
	err := eachRow(ctx, q, "materials", `SELECT `+materialColumns+` FROM materials WHERE `+where+` ORDER BY updated_at DESC, id DESC`, args,
		func(row rowScanner) error {
			material, err := scanMaterial(row)
			materials = append(materials, material)
			return err
		})
	return materials, err
}

func withMaterialPhotos(ctx context.Context, q queryer, materials []Material) ([]Material, error) {
	ids := make([]int64, len(materials))
	index := map[int64]int{}
	for i, material := range materials {
		ids[i] = material.ID
		index[material.ID] = i
	}
	err := eachRow(ctx, q, "material photos", `SELECT material_id, id FROM material_photos WHERE material_id = ANY(?) ORDER BY id`, []any{ids},
		func(row rowScanner) error {
			var materialID, photoID int64
			if err := row.Scan(&materialID, &photoID); err != nil {
				return err
			}
			material := &materials[index[materialID]]
			material.PhotoIDs = append(material.PhotoIDs, photoID)
			return nil
		})
	return materials, err
}

func (s *Store) ListMaterials(ctx context.Context) ([]Material, error) {
	materials, err := queryMaterials(ctx, s.db, `TRUE`)
	if err != nil {
		return nil, err
	}
	return withMaterialPhotos(ctx, s.db, materials)
}

func (s *Store) GetMaterial(ctx context.Context, id int64) (Material, error) {
	materials, err := queryMaterials(ctx, s.db, `id = ?`, id)
	if err != nil {
		return Material{}, err
	}
	if len(materials) == 0 {
		return Material{}, ErrNotFound
	}
	materials, err = withMaterialPhotos(ctx, s.db, materials)
	if err != nil {
		return Material{}, err
	}
	return materials[0], nil
}

func lockMaterials(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, `LOCK TABLE materials IN SHARE ROW EXCLUSIVE MODE`); err != nil {
		return fmt.Errorf("lock materials: %w", err)
	}
	return nil
}

func rejectSameMaterial(ctx context.Context, tx *Tx, id int64, input MaterialInput) error {
	if input.Spec == "" {
		return nil
	}
	others, err := queryMaterials(ctx, tx, `id <> ?`, id)
	if err != nil {
		return err
	}
	key := domain.MaterialKey(input.Name, input.Spec)
	for _, other := range others {
		if domain.MaterialKey(other.Name, other.Spec) == key && domain.SameVendor(other.Vendor, input.Vendor) {
			return fmt.Errorf("%w: material already exists", ErrInvalid)
		}
	}
	return nil
}

func (s *Store) CreateMaterial(ctx context.Context, input MaterialInput) (Material, error) {
	input, err := input.normalized()
	if err != nil {
		return Material{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockMaterials(ctx, tx); err != nil {
			return err
		}
		if err := rejectSameMaterial(ctx, tx, 0, input); err != nil {
			return err
		}
		id, err = insertMaterial(ctx, tx, input, s.timestamp())
		if err != nil {
			return err
		}
		return attachMaterialPhotos(ctx, tx, id, input.PhotoIDs)
	})
	if err != nil {
		return Material{}, err
	}
	return s.GetMaterial(ctx, id)
}

func insertMaterial(ctx context.Context, tx *Tx, input MaterialInput, now string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO materials (trade, name, spec, vendor, vendor_contact, price, unit, note, lead_days, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		input.Trade, input.Name, input.Spec, input.Vendor, input.VendorContact, input.Price, input.Unit, input.Note, input.LeadDays, now, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert material: %w", err)
	}
	return id, nil
}

func attachMaterialPhotos(ctx context.Context, tx *Tx, materialID int64, photoIDs []int64) error {
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx,
			`UPDATE material_photos SET material_id = ? WHERE id = ? AND (material_id IS NULL OR material_id = ?)`, materialID, photoID, materialID)
		if err != nil {
			return fmt.Errorf("attach material photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: material photo is missing", ErrInvalid)
		}
	}
	return nil
}

func dropMaterialPhotos(ctx context.Context, tx *Tx, materialID int64, keep []int64) ([]string, error) {
	var names []string
	err := eachRow(ctx, tx, "dropped material photos",
		`DELETE FROM material_photos WHERE material_id = ? AND NOT (id = ANY(?)) RETURNING file_name`, []any{materialID, nonNilIDs(keep)},
		func(row rowScanner) error {
			var name string
			if err := row.Scan(&name); err != nil {
				return err
			}
			names = append(names, name)
			return nil
		})
	return names, err
}

func (s *Store) UpdateMaterial(ctx context.Context, id int64, input MaterialInput) (Material, error) {
	input, err := input.normalized()
	if err != nil {
		return Material{}, err
	}
	var dropped []string
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockMaterials(ctx, tx); err != nil {
			return err
		}
		if err := rejectSameMaterial(ctx, tx, id, input); err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx,
			`UPDATE materials SET trade = ?, name = ?, spec = ?, vendor = ?, vendor_contact = ?, price = ?, unit = ?, note = ?, lead_days = ?, updated_at = ? WHERE id = ?`,
			input.Trade, input.Name, input.Spec, input.Vendor, input.VendorContact, input.Price, input.Unit, input.Note, input.LeadDays, s.timestamp(), id)
		if err != nil {
			return fmt.Errorf("update material: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		if dropped, err = dropMaterialPhotos(ctx, tx, id, input.PhotoIDs); err != nil {
			return err
		}
		return attachMaterialPhotos(ctx, tx, id, input.PhotoIDs)
	})
	if err != nil {
		return Material{}, err
	}
	s.deleteBlobs(ctx, withThumbs(dropped))
	return s.GetMaterial(ctx, id)
}

func (s *Store) DeleteMaterial(ctx context.Context, id int64) error {
	var dropped []string
	err := s.inTx(ctx, func(tx *Tx) error {
		err := lockMaterials(ctx, tx)
		if err != nil {
			return err
		}
		if dropped, err = dropMaterialPhotos(ctx, tx, id, nil); err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx, `DELETE FROM materials WHERE id = ?`, id)
		if err != nil {
			return fmt.Errorf("delete material: %w", err)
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

func (s *Store) SaveMaterialPhoto(ctx context.Context, contentType string, data io.Reader) (int64, error) {
	fileName, err := s.putPhotoFile(ctx, contentType, data)
	if err != nil {
		return 0, err
	}
	id, err := insertMaterialPhoto(ctx, s.db, sql.NullInt64{}, photoCopy{fileName: fileName, contentType: contentType}, s.timestamp())
	if err != nil {
		_ = s.photos.Delete(ctx, fileName)
		return 0, err
	}
	return id, nil
}

func insertMaterialPhoto(ctx context.Context, q scopeQueryer, materialID sql.NullInt64, photo photoCopy, now string) (int64, error) {
	var id int64
	err := q.QueryRowContext(ctx,
		`INSERT INTO material_photos (material_id, file_name, content_type, created_at) VALUES (?, ?, ?, ?) RETURNING id`,
		materialID, photo.fileName, photo.contentType, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert material photo: %w", err)
	}
	return id, nil
}

func (s *Store) GetMaterialPhoto(ctx context.Context, id int64) (Photo, error) {
	photo := Photo{ID: id}
	err := s.db.QueryRowContext(ctx, `SELECT file_name, content_type FROM material_photos WHERE id = ?`, id).Scan(&photo.fileName, &photo.ContentType)
	if err != nil {
		return Photo{}, notFoundIfNoRows(err)
	}
	return photo, nil
}
