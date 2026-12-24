package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxPhotoSpots       = 30
	MaxPhotosPerSpot    = 200
	stageBeforeWork     = "施工前"
	stageUnderWork      = "施工中"
	stageFinished       = "完工後"
	maxTradesInOneStage = 2
)

type PhotoSpotInput struct {
	Name    string `json:"name"`
	PhotoID int64  `json:"photoId"`
}

type PhotoSpotNameInput struct {
	Name string `json:"name"`
}

type PhotoSpotPhotoInput struct {
	PhotoID int64 `json:"photoId"`
}

type SpotPhotoInput struct {
	SpotID  int64  `json:"spotId"`
	Name    string `json:"name"`
	PhotoID int64  `json:"photoId"`
	TakenOn string `json:"takenOn"`
}

type SpotPhoto struct {
	ID      int64  `json:"id"`
	TakenOn string `json:"takenOn"`
	Stage   string `json:"stage,omitempty"`
}

type SpotPair struct {
	ID            int64 `json:"id"`
	BeforePhotoID int64 `json:"beforePhotoId"`
	AfterPhotoID  int64 `json:"afterPhotoId"`
}

type PhotoSpot struct {
	ID     int64       `json:"id"`
	CaseID int64       `json:"caseId"`
	Name   string      `json:"name"`
	Photos []SpotPhoto `json:"photos"`
	Pair   *SpotPair   `json:"pair"`
}

func spotName(name string) (string, error) {
	name, err := beforeAfterSpace(name)
	if err != nil {
		return name, fmt.Errorf("%w: a photo spot needs a short name", ErrInvalid)
	}
	return name, nil
}

func (s *Store) queryPhotoSpots(ctx context.Context, q queryer, where string, args ...any) ([]PhotoSpot, error) {
	spots := []PhotoSpot{}
	err := eachRow(ctx, q, "photo spots",
		`SELECT s.id, s.case_id, s.name, b.id, b.before_photo_id, b.after_photo_id, p.id, COALESCE(p.spot_taken_on, '')
		 FROM photo_spots s
		 LEFT JOIN LATERAL (SELECT * FROM before_after_pairs ba WHERE ba.photo_spot_id = s.id ORDER BY ba.id LIMIT 1) b ON TRUE
		 LEFT JOIN photos p ON p.photo_spot_id = s.id
		 WHERE `+where+` ORDER BY s.case_id, s.id, p.spot_taken_on, p.id`, args,
		func(row rowScanner) error {
			var spot PhotoSpot
			var photo SpotPhoto
			var pairID, beforeID, afterID, photoID sql.NullInt64
			if err := row.Scan(&spot.ID, &spot.CaseID, &spot.Name, &pairID, &beforeID, &afterID, &photoID, &photo.TakenOn); err != nil {
				return err
			}
			if last := len(spots) - 1; last < 0 || spots[last].ID != spot.ID {
				spot.Photos = []SpotPhoto{}
				if pairID.Valid {
					spot.Pair = &SpotPair{ID: pairID.Int64, BeforePhotoID: beforeID.Int64, AfterPhotoID: afterID.Int64}
				}
				spots = append(spots, spot)
			}
			if photoID.Valid {
				photo.ID = photoID.Int64
				current := &spots[len(spots)-1]
				current.Photos = append(current.Photos, photo)
			}
			return nil
		})
	return spots, err
}

func (s *Store) listPhotoSpots(ctx context.Context, scope caseScope) (byCase[PhotoSpot], error) {
	where, args := scope.filter("s.case_id")
	spots, err := s.queryPhotoSpots(ctx, s.db, where, args...)
	return groupByCase(spots, func(spot PhotoSpot) int64 { return spot.CaseID }), err
}

type stageVisit struct {
	trade    string
	startsOn string
	endsOn   string
}

type photoStages struct {
	visits     []stageVisit
	finishedOn string
}

func (stages photoStages) on(day string) string {
	if stages.finishedOn != "" && day >= stages.finishedOn {
		return stageFinished
	}
	if len(stages.visits) == 0 {
		return ""
	}
	trades := []string{}
	started := false
	for _, visit := range stages.visits {
		started = started || visit.startsOn <= day
		if visit.startsOn <= day && day <= visit.endsOn && !slices.Contains(trades, visit.trade) && len(trades) < maxTradesInOneStage {
			trades = append(trades, visit.trade)
		}
	}
	switch {
	case len(trades) > 0:
		return strings.Join(trades, "、")
	case started:
		return stageUnderWork
	default:
		return stageBeforeWork
	}
}

func (s *Store) photoStagesOf(ctx context.Context, caseID int64) (photoStages, error) {
	var stages photoStages
	var finishedAt, acceptedAt sql.NullString
	if err := s.db.QueryRowContext(ctx, `SELECT construction_finished_at, accepted_at FROM cases WHERE id = ?`, caseID).Scan(&finishedAt, &acceptedAt); err != nil {
		return stages, notFoundIfNoRows(err)
	}
	if !finishedAt.Valid {
		finishedAt = acceptedAt
	}
	stages.finishedOn = taipeiDayOf(finishedAt)
	err := eachRow(ctx, s.db, "trades on site", `SELECT trade, starts_on, ends_on, done_at FROM crew_assignments WHERE case_id = ? ORDER BY starts_on, id`, []any{caseID},
		func(row rowScanner) error {
			var visit stageVisit
			var doneAt sql.NullString
			if err := row.Scan(&visit.trade, &visit.startsOn, &visit.endsOn, &doneAt); err != nil {
				return err
			}
			if doneOn := taipeiDayOf(doneAt); doneOn != "" && doneOn < visit.endsOn {
				visit.endsOn = doneOn
			}
			stages.visits = append(stages.visits, visit)
			return nil
		})
	return stages, err
}

func taipeiDayOf(stamp sql.NullString) string {
	at := parseTime(stamp)
	if at == nil {
		return ""
	}
	return at.In(domain.Taipei).Format(time.DateOnly)
}

func (s *Store) CasePhotoSpots(ctx context.Context, caseID int64) ([]PhotoSpot, error) {
	stages, err := s.photoStagesOf(ctx, caseID)
	if err != nil {
		return nil, err
	}
	spots, err := s.queryPhotoSpots(ctx, s.db, `s.case_id = ?`, caseID)
	return withStages(spots, stages), err
}

func withStages(spots []PhotoSpot, stages photoStages) []PhotoSpot {
	for _, spot := range spots {
		for i := range spot.Photos {
			spot.Photos[i].Stage = stages.on(spot.Photos[i].TakenOn)
		}
	}
	return spots
}

func (s *Store) photoSpot(ctx context.Context, id int64) (PhotoSpot, error) {
	spots, err := s.queryPhotoSpots(ctx, s.db, `s.id = ?`, id)
	if err != nil {
		return PhotoSpot{}, err
	}
	if len(spots) == 0 {
		return PhotoSpot{}, ErrNotFound
	}
	stages, err := s.photoStagesOf(ctx, spots[0].CaseID)
	return withStages(spots, stages)[0], err
}

func (s *Store) CreatePhotoSpot(ctx context.Context, caseID int64, input PhotoSpotInput) (PhotoSpot, error) {
	name, err := spotName(input.Name)
	if err != nil {
		return PhotoSpot{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if id, err = s.insertPhotoSpot(ctx, tx, caseID, name); err != nil {
			return err
		}
		return s.addSpotPhoto(ctx, tx, caseID, id, input.PhotoID, "")
	})
	if err != nil {
		return PhotoSpot{}, err
	}
	return s.photoSpot(ctx, id)
}

func (s *Store) insertPhotoSpot(ctx context.Context, tx *Tx, caseID int64, name string) (int64, error) {
	var locked int64
	if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR NO KEY UPDATE`, caseID).Scan(&locked); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM photo_spots WHERE case_id = ?`, caseID).Scan(&count); err != nil {
		return 0, fmt.Errorf("count photo spots: %w", err)
	}
	if count >= MaxPhotoSpots {
		return 0, fmt.Errorf("%w: a case can have at most %d photo spots", ErrWrongState, MaxPhotoSpots)
	}
	var id int64
	now := s.timestamp()
	if err := tx.QueryRowContext(ctx, `INSERT INTO photo_spots (case_id, name, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id`, caseID, name, now, now).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert photo spot: %w", err)
	}
	return id, nil
}

func (s *Store) addSpotPhoto(ctx context.Context, tx *Tx, caseID, spotID, photoID int64, takenOn string) error {
	var createdAt, takenBefore, logDate string
	var current sql.NullInt64
	err := tx.QueryRowContext(ctx,
		`SELECT p.created_at, COALESCE(p.spot_taken_on, ''), COALESCE((SELECT l.log_date FROM site_logs l WHERE l.id = p.site_log_id), ''), p.photo_spot_id
		 FROM photos p WHERE p.id = ? AND p.case_id = ? AND `+scenePhotoFilter+` FOR UPDATE`, photoID, caseID).
		Scan(&createdAt, &takenBefore, &logDate, &current)
	if errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("%w: photo %d cannot be used at a photo spot", ErrInvalid, photoID)
	}
	if err != nil {
		return fmt.Errorf("find spot photo: %w", err)
	}
	if current.Valid && current.Int64 != spotID {
		return fmt.Errorf("%w: this photo already belongs to another photo spot", ErrWrongState)
	}
	for _, day := range []string{takenBefore, logDate, mustParseTime(createdAt).In(domain.Taipei).Format(time.DateOnly)} {
		if takenOn == "" {
			takenOn = day
		}
	}
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM photos WHERE photo_spot_id = ? AND id <> ?`, spotID, photoID).Scan(&count); err != nil {
		return fmt.Errorf("count spot photos: %w", err)
	}
	if count >= MaxPhotosPerSpot {
		return fmt.Errorf("%w: a photo spot can have at most %d photos", ErrWrongState, MaxPhotosPerSpot)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET photo_spot_id = ?, spot_taken_on = ? WHERE id = ?`, spotID, takenOn, photoID); err != nil {
		return fmt.Errorf("add spot photo: %w", err)
	}
	return touchCase(ctx, tx, caseID, s.timestamp())
}

func lockPhotoSpot(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var caseID int64
	err := tx.QueryRowContext(ctx, `SELECT case_id FROM photo_spots WHERE id = ? FOR UPDATE`, id).Scan(&caseID)
	return caseID, notFoundIfNoRows(err)
}

func (s *Store) changePhotoSpot(ctx context.Context, id int64, change func(tx *Tx, caseID int64) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := lockPhotoSpot(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := change(tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) RenamePhotoSpot(ctx context.Context, id int64, input PhotoSpotNameInput) (PhotoSpot, error) {
	name, err := spotName(input.Name)
	if err != nil {
		return PhotoSpot{}, err
	}
	err = s.changePhotoSpot(ctx, id, func(tx *Tx, _ int64) error {
		if _, err := tx.ExecContext(ctx, `UPDATE photo_spots SET name = ?, updated_at = ? WHERE id = ?`, name, s.timestamp(), id); err != nil {
			return fmt.Errorf("rename photo spot: %w", err)
		}
		return nil
	})
	if err != nil {
		return PhotoSpot{}, err
	}
	return s.photoSpot(ctx, id)
}

func (s *Store) DeletePhotoSpot(ctx context.Context, id int64) error {
	return s.changePhotoSpot(ctx, id, func(tx *Tx, _ int64) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM photo_spots WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete photo spot: %w", err)
		}
		return nil
	})
}

func (s *Store) AddPhotoSpotPhoto(ctx context.Context, id int64, input PhotoSpotPhotoInput) (PhotoSpot, error) {
	err := s.changePhotoSpot(ctx, id, func(tx *Tx, caseID int64) error {
		return s.addSpotPhoto(ctx, tx, caseID, id, input.PhotoID, "")
	})
	if err != nil {
		return PhotoSpot{}, err
	}
	return s.photoSpot(ctx, id)
}

func (s *Store) RemovePhotoSpotPhoto(ctx context.Context, id, photoID int64) (PhotoSpot, error) {
	err := s.changePhotoSpot(ctx, id, func(tx *Tx, _ int64) error {
		return detachPhoto(ctx, tx, `photo_spot_id = NULL`, `id = ? AND photo_spot_id = ?`, photoID, id)
	})
	if err != nil {
		return PhotoSpot{}, err
	}
	return s.photoSpot(ctx, id)
}

func (s *Store) PairPhotoSpot(ctx context.Context, id int64) (PhotoSpot, error) {
	err := s.changePhotoSpot(ctx, id, func(tx *Tx, caseID int64) error {
		spots, err := s.queryPhotoSpots(ctx, tx, `s.id = ?`, id)
		if err != nil {
			return err
		}
		spot := spots[0]
		if len(spot.Photos) < 2 {
			return fmt.Errorf("%w: a before-after pair needs two photos of the spot", ErrWrongState)
		}
		input := BeforeAfterPairInput{Space: spot.Name, BeforePhotoID: spot.Photos[0].ID, AfterPhotoID: spot.Photos[len(spot.Photos)-1].ID}
		if spot.Pair != nil {
			return s.changePairPhotos(ctx, tx, spot.Pair.ID, input)
		}
		_, err = s.insertBeforeAfterPair(ctx, tx, caseID, input, sql.NullInt64{Int64: id, Valid: true})
		return err
	})
	if err != nil {
		return PhotoSpot{}, err
	}
	return s.photoSpot(ctx, id)
}

func (s *Store) quickSpotPhoto(input SpotPhotoInput) (quickInsert, error) {
	name, err := spotName(input.Name)
	if err != nil {
		return nil, err
	}
	if _, err := time.Parse(time.DateOnly, input.TakenOn); err != nil {
		return nil, fmt.Errorf("%w: the day a spot photo was taken must be YYYY-MM-DD", ErrInvalid)
	}
	return recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
		spotID := input.SpotID
		owner, err := lockPhotoSpot(ctx, tx, spotID)
		if errors.Is(err, ErrNotFound) || (err == nil && owner != caseID) {
			spotID, err = s.insertPhotoSpot(ctx, tx, caseID, name)
		}
		if err != nil {
			return 0, err
		}
		return spotID, s.addSpotPhoto(ctx, tx, caseID, spotID, input.PhotoID, input.TakenOn)
	}), nil
}
