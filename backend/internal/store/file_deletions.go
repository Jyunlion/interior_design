package store

import (
	"context"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"golang.org/x/sync/errgroup"
)

const (
	fileDeletionTime         = 20 * time.Second
	forgetDeletionTime       = 5 * time.Second
	filesDeletedAtOnce       = 8
	failuresBeforeGivingUp   = 5
	maxFileDeletionsPerSweep = 3000
)

type FileDeletions struct {
	Deleted int `json:"deleted"`
	Waiting int `json:"waiting"`
}

func (t *Tx) discardFiles(names []string) {
	t.discarded = append(t.discarded, names...)
}

func (t *Tx) queueDiscardedFiles(ctx context.Context, now string) ([]string, error) {
	names := t.discarded
	t.discarded = nil
	if len(names) == 0 {
		return nil, nil
	}
	return names, queueFileDeletions(ctx, t, names, now)
}

func queueFileDeletions(ctx context.Context, q execer, names []string, now string) error {
	_, err := q.ExecContext(ctx,
		`INSERT INTO pending_file_deletions (file_name, created_at) SELECT DISTINCT name, ? FROM unnest(CAST(? AS TEXT[])) given(name) ON CONFLICT DO NOTHING`, now, names)
	if err != nil {
		return fmt.Errorf("queue file deletions: %w", err)
	}
	return nil
}

func (s *Store) deleteQueuedFiles(ctx context.Context, names []string) {
	if len(names) == 0 {
		return
	}
	deleted, _ := s.deleteFiles(ctx, names)
	if err := s.forgetDeletedFiles(ctx, deleted); err != nil {
		slog.Warn("forget deleted files", "files", len(deleted), "error", err)
	}
}

func (s *Store) deleteBlobs(ctx context.Context, names []string) {
	_, left := s.deleteFiles(ctx, names)
	if len(left) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), forgetDeletionTime)
	defer cancel()
	if err := queueFileDeletions(ctx, s.db, left, s.timestamp()); err != nil {
		slog.Error("files left behind", "files", left, "error", err)
	}
}

func (s *Store) deleteFiles(ctx context.Context, names []string) (deleted, left []string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), fileDeletionTime)
	defer cancel()
	return s.deleteFilesUntil(ctx, names)
}

func (s *Store) deleteFilesUntil(ctx context.Context, names []string) (deleted, left []string) {
	var lock sync.Mutex
	var failures int
	var lastFailure error
	group := errgroup.Group{}
	group.SetLimit(filesDeletedAtOnce)
	for _, name := range names {
		group.Go(func() error {
			lock.Lock()
			givenUp := failures >= failuresBeforeGivingUp || ctx.Err() != nil
			lock.Unlock()
			var err error
			if !givenUp {
				err = s.photos.Delete(ctx, name)
			}
			lock.Lock()
			defer lock.Unlock()
			if err != nil {
				failures++
				lastFailure = err
			}
			if givenUp || err != nil {
				left = append(left, name)
			} else {
				deleted = append(deleted, name)
			}
			return nil
		})
	}
	_ = group.Wait()
	if len(left) > 0 {
		slog.Warn("files not deleted yet", "event", "file_deletion_postponed", "files", len(left), "error", lastFailure)
	}
	return deleted, left
}

func (s *Store) forgetDeletedFiles(ctx context.Context, names []string) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), forgetDeletionTime)
	defer cancel()
	if _, err := s.db.ExecContext(ctx, `DELETE FROM pending_file_deletions WHERE file_name = ANY(?)`, nonNilStrings(names)); err != nil {
		return fmt.Errorf("forget deleted files: %w", err)
	}
	return nil
}

func (s *Store) RetryFileDeletions(ctx context.Context) (FileDeletions, error) {
	names := []string{}
	err := eachRow(ctx, s.db, "waiting file deletions",
		`UPDATE pending_file_deletions SET attempted_at = ? WHERE file_name IN
		 (SELECT file_name FROM pending_file_deletions ORDER BY attempted_at, created_at, file_name LIMIT ?) RETURNING file_name`, []any{s.timestamp(), maxFileDeletionsPerSweep},
		func(row rowScanner) error {
			var name string
			err := row.Scan(&name)
			names = append(names, name)
			return err
		})
	if err != nil {
		return FileDeletions{}, err
	}
	result := FileDeletions{}
	if len(names) > 0 {
		deleted, _ := s.deleteFilesUntil(ctx, names)
		if err := s.forgetDeletedFiles(ctx, deleted); err != nil {
			return FileDeletions{}, err
		}
		result.Deleted = len(deleted)
	}
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM pending_file_deletions`).Scan(&result.Waiting); err != nil {
		return result, fmt.Errorf("count waiting file deletions: %w", err)
	}
	return result, nil
}
