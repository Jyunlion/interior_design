package store

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"golang.org/x/sync/errgroup"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const (
	SampleNamePrefix = "範例"

	realCases           = `(SELECT * FROM cases WHERE NOT is_sample)`
	siteVisits          = `(SELECT * FROM crew_assignments WHERE called_off_at IS NULL)`
	sampleCaseID        = `(SELECT id FROM cases WHERE is_sample)`
	sampleUploadsAtOnce = 6
)

const keptSampleName = `CASE WHEN is_sample AND NOT starts_with(CAST(? AS TEXT), '` + SampleNamePrefix + `') THEN '` + SampleNamePrefix + `・' ELSE '' END || CAST(? AS TEXT)`

func notOfSample(caseID string) string {
	return caseID + ` IS DISTINCT FROM ` + sampleCaseID
}

type SampleCase struct {
	*Store
	CaseID int64
	clock  time.Time
}

func (sample *SampleCase) At(moment time.Time) {
	sample.clock = moment
}

func (s *Store) SampleCaseID(ctx context.Context) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx, `SELECT id FROM cases WHERE is_sample`).Scan(&id)
	return id, notFoundIfNoRows(err)
}

type SampleLinks struct {
	Client string `json:"client"`
	Crew   string `json:"crew"`
}

func (s *Store) SampleLinks(ctx context.Context) (SampleLinks, error) {
	var links SampleLinks
	err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE((SELECT l.token FROM share_links l WHERE l.kind = ? AND l.target_id = c.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), ''),
		       COALESCE((SELECT l.token FROM crew_assignments a JOIN share_links l ON l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL
		                 WHERE a.case_id = c.id ORDER BY a.done_at IS NOT NULL, a.starts_on, l.created_at DESC LIMIT 1), '')
		FROM cases c WHERE c.is_sample`, ShareProgress, ShareCrew).Scan(&links.Client, &links.Crew)
	return links, notFoundIfNoRows(err)
}

func (s *Store) CreateSampleCase(ctx context.Context, input CaseInput, openedAt time.Time, fill func(context.Context, *SampleCase) error) (int64, error) {
	input, err := input.normalized()
	if err != nil {
		return 0, err
	}
	if existing, err := s.SampleCaseID(ctx); !errors.Is(err, ErrNotFound) {
		return existing, err
	}
	uploads := uploadingTo(s.photos)
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if id, err = insertSampleCase(ctx, tx, input, formatTime(openedAt)); err != nil {
			return err
		}
		sample := &SampleCase{CaseID: id, clock: openedAt}
		sampleTx := &Tx{Tx: tx.Tx, forSample: true}
		sample.Store = &Store{db: sampleConn{Tx: sampleTx}, now: func() time.Time { return sample.clock }, photos: uploads, writesOnly: true}
		if err := fill(ctx, sample); err != nil {
			return err
		}
		if err := sampleTx.flush(ctx); err != nil {
			return err
		}
		if err := touchCase(ctx, tx, id, s.timestamp()); err != nil {
			return err
		}
		return uploads.group.Wait()
	})
	if errors.Is(err, errSampleExists) {
		return s.SampleCaseID(ctx)
	}
	if err != nil {
		uploads.discard(context.WithoutCancel(ctx))
		return 0, fmt.Errorf("create sample case: %w", err)
	}
	return id, nil
}

var errSampleExists = errors.New("the sample case already exists")

func insertSampleCase(ctx context.Context, tx *Tx, input CaseInput, now string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx, `INSERT INTO cases (name, is_sample, move_in_plan, created_at, updated_at) VALUES (?, TRUE, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`, input.Name, shownMoveInPlan, now, now).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, errSampleExists
	}
	if err != nil {
		return 0, fmt.Errorf("insert sample case: %w", err)
	}
	return id, updateCaseRow(ctx, tx, id, input, now)
}

func (s *Store) DeleteSampleCase(ctx context.Context) error {
	var id int64
	var fileNames []string
	err := s.inTx(ctx, func(tx *Tx) error {
		err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE is_sample FOR UPDATE`).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("lock sample case: %w", err)
		}
		fileNames, err = deleteCaseRows(ctx, tx, id)
		return err
	})
	if err != nil {
		return err
	}
	s.deleteCaseFiles(ctx, id, fileNames)
	return nil
}

func isSampleCase(ctx context.Context, tx *Tx, caseID int64) (bool, error) {
	var sample bool
	if err := tx.QueryRowContext(ctx, `SELECT is_sample FROM cases WHERE id = ?`, caseID).Scan(&sample); err != nil {
		return false, fmt.Errorf("check for the sample case: %w", err)
	}
	return sample, nil
}

func (sample *SampleCase) DesignStepIDs(ctx context.Context) ([]int64, error) {
	rows, err := sample.db.QueryContext(ctx, `SELECT id FROM design_steps WHERE case_id = ? ORDER BY id`, sample.CaseID)
	if err != nil {
		return nil, fmt.Errorf("list sample design steps: %w", err)
	}
	return collectIDs(rows)
}

type SamplePhoto struct {
	TakenAt     time.Time
	ContentType string
	Data        []byte
}

func (sample *SampleCase) AddPhotos(ctx context.Context, photos []SamplePhoto) ([]int64, error) {
	names, types, times := make([]string, len(photos)), make([]string, len(photos)), make([]string, len(photos))
	for i, photo := range photos {
		name, err := sample.putPhotoFile(ctx, photo.ContentType, bytes.NewReader(photo.Data))
		if err != nil {
			return nil, err
		}
		names[i], types[i], times[i] = name, photo.ContentType, formatTime(photo.TakenAt)
	}
	rows, err := sample.db.QueryContext(ctx,
		`INSERT INTO photos (case_id, file_name, content_type, created_at)
		 SELECT ?, name, type, at FROM unnest(CAST(? AS TEXT[]), CAST(? AS TEXT[]), CAST(? AS TEXT[])) WITH ORDINALITY photo(name, type, at, position) ORDER BY position RETURNING id`,
		sample.CaseID, names, types, times)
	if err != nil {
		return nil, fmt.Errorf("insert sample photos: %w", err)
	}
	return collectIDs(rows)
}

type uploadingBlobs struct {
	blob.Store
	group    *errgroup.Group
	uploaded []string
}

func uploadingTo(photos blob.Store) *uploadingBlobs {
	group := &errgroup.Group{}
	group.SetLimit(sampleUploadsAtOnce)
	return &uploadingBlobs{Store: photos, group: group}
}

func (u *uploadingBlobs) Put(ctx context.Context, name, contentType string, data []byte) error {
	u.uploaded = append(u.uploaded, name)
	u.group.Go(func() error { return u.Store.Put(ctx, name, contentType, data) })
	return nil
}

func (u *uploadingBlobs) discard(ctx context.Context) {
	_ = u.group.Wait()
	for _, name := range u.uploaded {
		_ = u.Delete(ctx, name)
	}
}
