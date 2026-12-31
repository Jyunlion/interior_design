package store

import (
	"context"
	"errors"
)

func (s *Store) PendingSchema(ctx context.Context) ([]string, error) {
	db, ok := s.db.(*DB)
	if !ok {
		return nil, errors.New("not a database pool")
	}
	catalog, err := readSchemaCatalog(ctx, db)
	return catalog.pending(splitStatements(schema)), err
}

type WrittenLater struct {
	Query string
	Args  []any
}

func (s *Store) WriteLater(ctx context.Context, then string, writes ...WrittenLater) error {
	return s.inTx(ctx, func(tx *Tx) error {
		for _, write := range writes {
			tx.later(write.Query, write.Args...)
		}
		if then == "" {
			return nil
		}
		var read int
		return tx.QueryRowContext(ctx, then).Scan(&read)
	})
}

func PhotoReferenceColumns() []string {
	columns := make([]string, len(photoReferences))
	for i, reference := range photoReferences {
		columns[i] = reference.table + "." + reference.column
	}
	return columns
}

func UnattachedPhotoCondition() string {
	return unattachedPhoto
}
