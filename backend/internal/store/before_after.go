package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxBeforeAfterPairs     = 30
	maxBeforeAfterSpaceRune = 20
)

type BeforeAfterPairInput struct {
	Space         string `json:"space"`
	BeforePhotoID int64  `json:"beforePhotoId"`
	AfterPhotoID  int64  `json:"afterPhotoId"`
}

type BeforeAfterOrderInput struct {
	PairIDs []int64 `json:"pairIds"`
}

type BeforeAfterPair struct {
	ID            int64  `json:"id"`
	CaseID        int64  `json:"caseId"`
	Space         string `json:"space"`
	BeforePhotoID int64  `json:"beforePhotoId"`
	AfterPhotoID  int64  `json:"afterPhotoId"`
	Position      int    `json:"position"`
}

type PairablePhoto struct {
	ID      int64  `json:"id"`
	Source  string `json:"source"`
	Label   string `json:"label"`
	TakenOn string `json:"takenOn"`
}

const scenePhotoFilter = `NOT p.is_reference AND p.expense_id IS NULL AND p.transfer_milestone_id IS NULL
	AND p.crew_request_assignment_id IS NULL AND p.crew_claim_assignment_id IS NULL AND p.crew_issue_assignment_id IS NULL`

const outsideOwnLogs = `NOT EXISTS (SELECT 1 FROM site_logs own WHERE own.id = p.site_log_id AND own.only_me)`

const pairablePhotoFilter = scenePhotoFilter + ` AND ` + outsideOwnLogs + `
	AND (p.site_log_id IS NOT NULL OR p.change_order_id IS NOT NULL OR p.punch_item_id IS NOT NULL
	     OR p.punch_fix_item_id IS NOT NULL OR p.selection_id IS NOT NULL OR p.crew_assignment_id IS NOT NULL
	     OR p.photo_spot_id IS NOT NULL)`

const pairOutsideOwnLogs = `NOT EXISTS (SELECT 1 FROM photos p JOIN site_logs own ON own.id = p.site_log_id
	WHERE p.id IN (before_after_pairs.before_photo_id, before_after_pairs.after_photo_id) AND own.only_me)`

func beforeAfterSpace(space string) (string, error) {
	space = strings.TrimSpace(space)
	if space == "" {
		return space, fmt.Errorf("%w: space is required", ErrInvalid)
	}
	if utf8.RuneCountInString(space) > maxBeforeAfterSpaceRune {
		return space, fmt.Errorf("%w: space is too long", ErrInvalid)
	}
	return space, nil
}

func (input BeforeAfterPairInput) normalized() (BeforeAfterPairInput, error) {
	var err error
	if input.Space, err = beforeAfterSpace(input.Space); err != nil {
		return input, err
	}
	if input.BeforePhotoID <= 0 || input.AfterPhotoID <= 0 {
		return input, fmt.Errorf("%w: pick a before and an after photo", ErrInvalid)
	}
	if input.BeforePhotoID == input.AfterPhotoID {
		return input, fmt.Errorf("%w: before and after must be different photos", ErrInvalid)
	}
	return input, nil
}

const beforeAfterColumns = `id, case_id, space, before_photo_id, after_photo_id, position`

func scanBeforeAfterPair(row rowScanner) (BeforeAfterPair, error) {
	var pair BeforeAfterPair
	err := row.Scan(&pair.ID, &pair.CaseID, &pair.Space, &pair.BeforePhotoID, &pair.AfterPhotoID, &pair.Position)
	return pair, err
}

func (s *Store) queryBeforeAfterPairs(ctx context.Context, q queryer, where string, args ...any) ([]BeforeAfterPair, error) {
	pairs := []BeforeAfterPair{}
	err := eachRow(ctx, q, "before-after pairs", `SELECT `+beforeAfterColumns+` FROM before_after_pairs WHERE `+where+` ORDER BY case_id, position, id`, args,
		func(row rowScanner) error {
			pair, err := scanBeforeAfterPair(row)
			if err == nil {
				pairs = append(pairs, pair)
			}
			return err
		})
	return pairs, err
}

func (s *Store) CaseBeforeAfterPairs(ctx context.Context, caseID int64) ([]BeforeAfterPair, error) {
	return s.queryBeforeAfterPairs(ctx, s.db, `case_id = ?`, caseID)
}

func (s *Store) ListBeforeAfterPairs(ctx context.Context, caseID int64) ([]BeforeAfterPair, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	return s.CaseBeforeAfterPairs(ctx, caseID)
}

func (s *Store) ClientBeforeAfterPairs(ctx context.Context, caseID int64) ([]BeforeAfterPair, error) {
	return s.queryBeforeAfterPairs(ctx, s.db, `case_id = ? AND `+pairOutsideOwnLogs, caseID)
}

func (s *Store) listBeforeAfterPairs(ctx context.Context, scope caseScope) (byCase[BeforeAfterPair], error) {
	where, args := scope.filter("case_id")
	pairs, err := s.queryBeforeAfterPairs(ctx, s.db, where, args...)
	return groupByCase(pairs, func(pair BeforeAfterPair) int64 { return pair.CaseID }), err
}

func (s *Store) PhotoInBeforeAfter(ctx context.Context, caseID, photoID int64) (bool, error) {
	var found bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM before_after_pairs WHERE case_id = ? AND (before_photo_id = ? OR after_photo_id = ?) AND `+pairOutsideOwnLogs+`)`,
		caseID, photoID, photoID).Scan(&found)
	if err != nil {
		return false, fmt.Errorf("check before-after photo: %w", err)
	}
	return found, nil
}

func (s *Store) ListPairablePhotos(ctx context.Context, caseID int64) ([]PairablePhoto, error) {
	photos := []PairablePhoto{}
	err := eachRow(ctx, s.db, "pairable photos",
		`SELECT p.id, p.created_at, COALESCE(l.log_date, ''), COALESCE(o.number, 0), COALESCE(pi.location, fi.location, ''),
		        COALESCE(sel.location, ''), COALESCE(ca.trade, ''), COALESCE(s.name, ''), COALESCE(p.spot_taken_on, ''),
		        CASE WHEN p.site_log_id IS NOT NULL THEN 'site_log'
		             WHEN p.change_order_id IS NOT NULL THEN 'change_order'
		             WHEN p.punch_item_id IS NOT NULL THEN 'punch_item'
		             WHEN p.punch_fix_item_id IS NOT NULL THEN 'punch_fix'
		             WHEN p.selection_id IS NOT NULL THEN 'selection'
		             WHEN p.crew_assignment_id IS NOT NULL THEN 'crew'
		             ELSE 'photo_spot' END
		 FROM photos p
		 LEFT JOIN site_logs l ON l.id = p.site_log_id
		 LEFT JOIN change_orders o ON o.id = p.change_order_id
		 LEFT JOIN punch_items pi ON pi.id = p.punch_item_id
		 LEFT JOIN punch_items fi ON fi.id = p.punch_fix_item_id
		 LEFT JOIN material_selections sel ON sel.id = p.selection_id
		 LEFT JOIN crew_assignments ca ON ca.id = p.crew_assignment_id
		 LEFT JOIN photo_spots s ON s.id = p.photo_spot_id
		 WHERE p.case_id = ? AND `+pairablePhotoFilter+`
		 ORDER BY p.id`, []any{caseID},
		func(row rowScanner) error {
			var photo PairablePhoto
			var createdAt, logDate, location, selectionLocation, trade, spot, spotDay string
			var orderNumber int64
			if err := row.Scan(&photo.ID, &createdAt, &logDate, &orderNumber, &location, &selectionLocation, &trade, &spot, &spotDay, &photo.Source); err != nil {
				return err
			}
			photo.TakenOn = mustParseTime(createdAt).In(domain.Taipei).Format(time.DateOnly)
			switch photo.Source {
			case "site_log":
				photo.TakenOn, photo.Label = logDate, "施工日誌"
			case "change_order":
				photo.Label = fmt.Sprintf("變更單 %d", orderNumber)
			case "punch_item":
				photo.Label = joinLabel("驗收缺失", location)
			case "punch_fix":
				photo.Label = joinLabel("缺失改善", location)
			case "selection":
				photo.Label = joinLabel("選材", selectionLocation)
			case "photo_spot":
				photo.TakenOn, photo.Label = spotDay, joinLabel("同角度", spot)
			default:
				photo.Label = joinLabel("師傅完工", trade)
			}
			photos = append(photos, photo)
			return nil
		})
	return photos, err
}

func joinLabel(kind, detail string) string {
	if detail == "" {
		return kind
	}
	return kind + "・" + detail
}

func checkPairablePhotos(ctx context.Context, tx *Tx, caseID, pairID int64, input BeforeAfterPairInput) error {
	var count int
	err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM photos p WHERE p.case_id = ? AND p.id IN (?, ?) AND ((`+pairablePhotoFilter+`)
		OR EXISTS (SELECT 1 FROM before_after_pairs kept WHERE kept.id = ? AND p.id IN (kept.before_photo_id, kept.after_photo_id)))`,
		caseID, input.BeforePhotoID, input.AfterPhotoID, pairID).Scan(&count)
	if err != nil {
		return fmt.Errorf("check pairable photos: %w", err)
	}
	if count != 2 {
		return fmt.Errorf("%w: photo does not belong to this case or cannot be paired", ErrInvalid)
	}
	return nil
}

func lockCaseRow(ctx context.Context, tx *Tx, caseID int64) error {
	var id int64
	if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&id); err != nil {
		return notFoundIfNoRows(err)
	}
	return nil
}

func (s *Store) getBeforeAfterPair(ctx context.Context, id int64) (BeforeAfterPair, error) {
	pair, err := scanBeforeAfterPair(s.db.QueryRowContext(ctx, `SELECT `+beforeAfterColumns+` FROM before_after_pairs WHERE id = ?`, id))
	if err != nil {
		return BeforeAfterPair{}, notFoundIfNoRows(err)
	}
	return pair, nil
}

func (s *Store) CreateBeforeAfterPair(ctx context.Context, caseID int64, input BeforeAfterPairInput) (BeforeAfterPair, error) {
	input, err := input.normalized()
	if err != nil {
		return BeforeAfterPair{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCaseRow(ctx, tx, caseID); err != nil {
			return err
		}
		if id, err = s.insertBeforeAfterPair(ctx, tx, caseID, input, sql.NullInt64{}); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return BeforeAfterPair{}, err
	}
	return s.getBeforeAfterPair(ctx, id)
}

func (s *Store) insertBeforeAfterPair(ctx context.Context, tx *Tx, caseID int64, input BeforeAfterPairInput, spotID sql.NullInt64) (int64, error) {
	if err := checkPairablePhotos(ctx, tx, caseID, 0, input); err != nil {
		return 0, err
	}
	var count, next int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*), COALESCE(MAX(position), 0) + 1 FROM before_after_pairs WHERE case_id = ?`, caseID).Scan(&count, &next); err != nil {
		return 0, fmt.Errorf("count before-after pairs: %w", err)
	}
	if count >= MaxBeforeAfterPairs {
		return 0, fmt.Errorf("%w: a case can have at most %d before-after pairs", ErrWrongState, MaxBeforeAfterPairs)
	}
	var id int64
	now := s.timestamp()
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO before_after_pairs (case_id, space, before_photo_id, after_photo_id, position, photo_spot_id, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.Space, input.BeforePhotoID, input.AfterPhotoID, next, spotID, now, now).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert before-after pair: %w", err)
	}
	return id, nil
}

func (s *Store) changePairPhotos(ctx context.Context, tx *Tx, id int64, input BeforeAfterPairInput) error {
	if _, err := tx.ExecContext(ctx, `UPDATE before_after_pairs SET before_photo_id = ?, after_photo_id = ?, updated_at = ? WHERE id = ?`,
		input.BeforePhotoID, input.AfterPhotoID, s.timestamp(), id); err != nil {
		return fmt.Errorf("change photos of a before-after pair: %w", err)
	}
	return nil
}

func (s *Store) UpdateBeforeAfterPair(ctx context.Context, id int64, input BeforeAfterPairInput) (BeforeAfterPair, error) {
	input, err := input.normalized()
	if err != nil {
		return BeforeAfterPair{}, err
	}
	current, err := s.getBeforeAfterPair(ctx, id)
	if err != nil {
		return BeforeAfterPair{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := checkPairablePhotos(ctx, tx, current.CaseID, id, input); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE before_after_pairs SET space = ?, before_photo_id = ?, after_photo_id = ?, updated_at = ? WHERE id = ?`,
			input.Space, input.BeforePhotoID, input.AfterPhotoID, now, id); err != nil {
			return fmt.Errorf("update before-after pair: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return BeforeAfterPair{}, err
	}
	return s.getBeforeAfterPair(ctx, id)
}

func (s *Store) DeleteBeforeAfterPair(ctx context.Context, id int64) error {
	current, err := s.getBeforeAfterPair(ctx, id)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM before_after_pairs WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete before-after pair: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, s.timestamp())
	})
}

func (s *Store) ReorderBeforeAfterPairs(ctx context.Context, caseID int64, input BeforeAfterOrderInput) ([]BeforeAfterPair, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCaseRow(ctx, tx, caseID); err != nil {
			return err
		}
		current, err := s.queryBeforeAfterPairs(ctx, tx, `case_id = ?`, caseID)
		if err != nil {
			return err
		}
		if !sameIDSet(current, input.PairIDs) {
			return fmt.Errorf("%w: order must list every pair of this case once", ErrInvalid)
		}
		for index, id := range input.PairIDs {
			if _, err := tx.ExecContext(ctx, `UPDATE before_after_pairs SET position = ? WHERE id = ?`, index+1, id); err != nil {
				return fmt.Errorf("reorder before-after pair: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return nil, err
	}
	return s.CaseBeforeAfterPairs(ctx, caseID)
}

func sameIDSet(pairs []BeforeAfterPair, ids []int64) bool {
	if len(pairs) != len(ids) {
		return false
	}
	wanted := map[int64]bool{}
	for _, pair := range pairs {
		wanted[pair.ID] = true
	}
	for _, id := range ids {
		if !wanted[id] {
			return false
		}
		delete(wanted, id)
	}
	return true
}
