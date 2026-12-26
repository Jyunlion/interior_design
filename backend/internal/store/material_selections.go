package store

import (
	"context"
	"database/sql"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func (s *Store) SelectionFromMaterial(ctx context.Context, caseID, materialID int64) (SelectionInput, error) {
	material, err := s.GetMaterial(ctx, materialID)
	if err != nil {
		return SelectionInput{}, err
	}
	photos, err := photoSources(ctx, s.db, `SELECT id, file_name, content_type FROM material_photos WHERE material_id = ? ORDER BY id`, materialID)
	if err != nil {
		return SelectionInput{}, err
	}
	return s.prefillSelection(ctx, caseID, SelectionInput{Item: material.Name, Spec: material.Spec, Trade: material.Trade}, photos)
}

func (s *Store) prefillSelection(ctx context.Context, caseID int64, selection SelectionInput, photos []photoCopy) (SelectionInput, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return SelectionInput{}, err
	}
	copies, err := s.copyPhotoFiles(ctx, photos)
	if err != nil {
		return SelectionInput{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		selection.PhotoIDs, err = insertCasePhotoCopies(ctx, tx, caseID, copies, s.timestamp())
		return err
	})
	if err != nil {
		s.deleteBlobs(ctx, copiedFileNames(copies))
		return SelectionInput{}, err
	}
	return selection, nil
}

func (s *Store) SaveSelectionAsMaterial(ctx context.Context, selectionID int64) (SavedMaterial, error) {
	selection, err := s.GetSelection(ctx, selectionID)
	if err != nil {
		return SavedMaterial{}, err
	}
	spec := selection.Spec
	if spec == sameAsProposalPhoto || spec == specOnTag {
		spec = ""
	}
	input := MaterialInput{Trade: selection.Trade, Name: selection.Item, Spec: spec}
	if selection.Seen != nil {
		input.Vendor, input.Price, input.Unit = selection.Seen.Vendor, selection.Seen.Price, selection.Seen.Unit
	}
	return s.saveCasePhotosAsMaterial(ctx, input,
		`SELECT id, file_name, content_type FROM photos WHERE selection_id = ? ORDER BY id LIMIT ?`, selectionID, MaxMaterialPhotos)
}

func (s *Store) saveCasePhotosAsMaterial(ctx context.Context, input MaterialInput, photoQuery string, args ...any) (SavedMaterial, error) {
	input, err := input.normalized()
	if err != nil {
		return SavedMaterial{}, err
	}
	if id, err := findMaterial(ctx, s.db, input.Name, input.Spec); err != nil || id != 0 {
		return s.savedMaterial(ctx, id, false, err)
	}
	photos, err := photoSources(ctx, s.db, photoQuery, args...)
	if err != nil {
		return SavedMaterial{}, err
	}
	copies, err := s.copyPhotoFiles(ctx, photos)
	if err != nil {
		return SavedMaterial{}, err
	}
	var id int64
	created := false
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockMaterials(ctx, tx); err != nil {
			return err
		}
		if id, err = findMaterial(ctx, tx, input.Name, input.Spec); err != nil || id != 0 {
			return err
		}
		created = true
		now := s.timestamp()
		if id, err = insertMaterial(ctx, tx, input, now); err != nil {
			return err
		}
		for _, copied := range copies {
			if _, err := insertMaterialPhoto(ctx, tx, sql.NullInt64{Int64: id, Valid: true}, copied, now); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil || !created {
		s.deleteBlobs(ctx, copiedFileNames(copies))
	}
	return s.savedMaterial(ctx, id, created, err)
}

func (s *Store) savedMaterial(ctx context.Context, id int64, created bool, err error) (SavedMaterial, error) {
	if err != nil {
		return SavedMaterial{}, err
	}
	material, err := s.GetMaterial(ctx, id)
	return SavedMaterial{Material: material, Created: created}, err
}

func findMaterial(ctx context.Context, q queryer, name, spec string) (int64, error) {
	materials, err := queryMaterials(ctx, q, `TRUE`)
	if err != nil {
		return 0, err
	}
	key := domain.MaterialKey(name, spec)
	for _, material := range materials {
		if domain.MaterialKey(material.Name, material.Spec) == key {
			return material.ID, nil
		}
	}
	return 0, nil
}
