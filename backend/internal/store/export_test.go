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
