package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxPhotosPerCrewPhotoItem = 10
	maxMissingPhotosReason    = 100
	photosPromisedLater       = "改天補拍"
)

type CrewPhotoItem struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	Waived   bool    `json:"waived"`
	PhotoIDs []int64 `json:"photoIds"`

	Answer     string `json:"answer,omitempty"`
	AskedAgain bool   `json:"askedAgain,omitempty"`
}

func (item CrewPhotoItem) missing() bool {
	return !item.Waived && len(item.PhotoIDs) == 0
}

func (item CrewPhotoItem) owedByCrew() bool {
	return item.missing() && item.Answer == ""
}

type CaseCrewPhotoItem struct {
	CrewPhotoItem
	CrewAssignmentID *int64 `json:"crewAssignmentId"`
	Trade            string `json:"trade"`
	CrewName         string `json:"crewName"`
}

type ConcealedPhotoSource string

const (
	ConcealedFromCrew    ConcealedPhotoSource = "crew"
	ConcealedFromSiteLog ConcealedPhotoSource = "site_log"
)

type ConcealedPhotoGroup struct {
	Source   ConcealedPhotoSource `json:"source"`
	ID       int64                `json:"id"`
	Trade    string               `json:"trade"`
	CrewName string               `json:"crewName"`
	Name     string               `json:"name"`
	TakenOn  string               `json:"takenOn"`
	PhotoIDs []int64              `json:"photoIds"`
}

const crewPhotoItemPhotoIDs = `COALESCE((SELECT json_agg(ip.id ORDER BY ip.id) FROM photos ip WHERE ip.crew_photo_item_id = i.id), CAST('[]' AS JSON))`

const crewPhotoItemUnphotographed = `(i.waived_at IS NULL AND (SELECT ip.id FROM photos ip WHERE ip.crew_photo_item_id = i.id LIMIT 1) IS NULL)`

const crewPhotoItemAnswer = `CASE WHEN ` + crewPhotoItemUnphotographed + ` AND i.missing_asked_at IS NULL AND i.missing_answer <> '` + photosPromisedLater + `' THEN i.missing_answer ELSE '' END`

const crewPhotoItemAskedAgain = `(i.missing_asked_at IS NOT NULL AND ` + crewPhotoItemUnphotographed + `)`

const crewPhotoItemsColumn = `
	COALESCE((SELECT CAST(json_agg(json_build_object('id', i.id, 'name', i.name, 'waived', i.waived_at IS NOT NULL, 'photoIds', ` + crewPhotoItemPhotoIDs + `,
		'answer', ` + crewPhotoItemAnswer + `, 'askedAgain', ` + crewPhotoItemAskedAgain + `)
		ORDER BY i.position, i.id) AS TEXT) FROM crew_photo_items i WHERE i.crew_assignment_id = a.id), '[]')`

func photosWaitingOf(caseID string) string {
	return `
		(SELECT json_agg(json_build_object('assignmentId', pa.id, 'trade', pa.trade, 'startsOn', ` + crewEntryDayOf("pa") + `, 'endsOn', pa.ends_on, 'done', pa.done_at IS NOT NULL, 'names', missing.names, 'reason', missing.reason) ORDER BY pa.starts_on, pa.id)
			FROM crew_assignments pa JOIN (
				SELECT i.crew_assignment_id, json_agg(i.name ORDER BY i.position, i.id) AS names,
					CASE WHEN bool_and(COALESCE(` + crewPhotoItemAnswer + `, '') <> '') THEN MAX(i.missing_answer) ELSE '' END AS reason FROM crew_photo_items i
				WHERE i.case_id = ` + caseID + ` AND ` + crewPhotoItemUnphotographed + `
				GROUP BY i.crew_assignment_id) missing ON missing.crew_assignment_id = pa.id)`
}

func decodeCrewPhotoItems(raw string) ([]CrewPhotoItem, error) {
	items := []CrewPhotoItem{}
	if err := json.Unmarshal([]byte(raw), &items); err != nil {
		return nil, fmt.Errorf("decode crew photo items: %w", err)
	}
	return items, nil
}

func (s *Store) listCrewPhotoItems(ctx context.Context, scope caseScope) (byCase[CaseCrewPhotoItem], error) {
	where, args := scope.filter("i.case_id")
	items := byCase[CaseCrewPhotoItem]{}
	err := eachRow(ctx, s.db, "crew photo items",
		`SELECT i.case_id, i.id, i.name, i.waived_at IS NOT NULL, CAST(`+crewPhotoItemPhotoIDs+` AS TEXT), i.crew_assignment_id, COALESCE(a.trade, i.kept_trade), COALESCE(a.crew_name, i.kept_crew)
		 FROM crew_photo_items i LEFT JOIN crew_assignments a ON a.id = i.crew_assignment_id
		 WHERE `+where+` ORDER BY i.case_id, a.starts_on NULLS LAST, i.crew_assignment_id, i.position, i.id`, args,
		func(row rowScanner) error {
			var caseID int64
			var item CaseCrewPhotoItem
			var photoIDs string
			var assignmentID sql.NullInt64
			if err := row.Scan(&caseID, &item.ID, &item.Name, &item.Waived, &photoIDs, &assignmentID, &item.Trade, &item.CrewName); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(photoIDs), &item.PhotoIDs); err != nil {
				return fmt.Errorf("decode crew photo item photos: %w", err)
			}
			item.CrewAssignmentID = nullableID(assignmentID)
			items.add(caseID, item)
			return nil
		})
	return items, err
}

func (s *Store) ListConcealedPhotos(ctx context.Context, caseID int64) ([]ConcealedPhotoGroup, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	groups := []ConcealedPhotoGroup{}
	err := eachRow(ctx, s.db, "concealed photos",
		`SELECT CAST(? AS TEXT), i.id, COALESCE(a.trade, i.kept_trade), COALESCE(a.crew_name, i.kept_crew), i.name, MIN(p.created_at), CAST(json_agg(p.id ORDER BY p.id) AS TEXT),
		        0 AS source_order, COALESCE(a.starts_on, '9999') AS starts_on, COALESCE(a.id, 0) AS assignment_id, i.position
		 FROM crew_photo_items i JOIN photos p ON p.crew_photo_item_id = i.id LEFT JOIN crew_assignments a ON a.id = i.crew_assignment_id
		 WHERE i.case_id = ? GROUP BY i.id, a.id
		 UNION ALL
		 SELECT CAST(? AS TEXT), l.id, '', '', l.summary, l.log_date, CAST(json_agg(p.id ORDER BY p.log_position, p.id) AS TEXT), 1, l.log_date, 0, 0
		 FROM site_logs l JOIN photos p ON p.site_log_id = l.id AND p.crew_photo_item_id IS NULL
		 WHERE l.case_id = ? AND l.concealed_work = 1 GROUP BY l.id
		 ORDER BY source_order, starts_on, assignment_id, position, id`,
		[]any{ConcealedFromCrew, caseID, ConcealedFromSiteLog, caseID},
		func(row rowScanner) error {
			var group ConcealedPhotoGroup
			var photoIDs, startsOn string
			var sourceOrder, assignmentID, position int64
			if err := row.Scan(&group.Source, &group.ID, &group.Trade, &group.CrewName, &group.Name, &group.TakenOn, &photoIDs, &sourceOrder, &startsOn, &assignmentID, &position); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(photoIDs), &group.PhotoIDs); err != nil {
				return fmt.Errorf("decode concealed photos: %w", err)
			}
			if group.Source == ConcealedFromCrew {
				group.TakenOn = mustParseTime(group.TakenOn).In(domain.Taipei).Format(time.DateOnly)
			}
			groups = append(groups, group)
			return nil
		})
	return groups, err
}

func (s *Store) saveCrewPhotoItems(ctx context.Context, tx *Tx, caseID, assignmentID int64, names []string) error {
	if names == nil {
		return nil
	}
	existing := map[string]int64{}
	err := eachRow(ctx, tx, "crew photo items to keep", `SELECT id, name FROM crew_photo_items WHERE crew_assignment_id = ? FOR UPDATE`, []any{assignmentID},
		func(row rowScanner) error {
			var id int64
			var name string
			if err := row.Scan(&id, &name); err != nil {
				return err
			}
			existing[name] = id
			return nil
		})
	if err != nil {
		return err
	}
	for name, id := range existing {
		if slices.Contains(names, name) {
			continue
		}
		if _, err := tx.ExecContext(ctx,
			`DELETE FROM crew_photo_items WHERE id = ? AND NOT EXISTS (SELECT 1 FROM photos WHERE crew_photo_item_id = crew_photo_items.id)`, id); err != nil {
			return fmt.Errorf("delete crew photo item: %w", err)
		}
	}
	for position, name := range names {
		if id, ok := existing[name]; ok {
			if _, err := tx.ExecContext(ctx, `UPDATE crew_photo_items SET position = ? WHERE id = ?`, position, id); err != nil {
				return fmt.Errorf("order crew photo item: %w", err)
			}
			continue
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO crew_photo_items (case_id, crew_assignment_id, position, name, missing_answer, created_at) VALUES (?, ?, ?, ?, '', ?)`,
			caseID, assignmentID, position, name, s.timestamp()); err != nil {
			return fmt.Errorf("insert crew photo item: %w", err)
		}
	}
	return nil
}

func keepPhotographedItems(ctx context.Context, tx *Tx, assignmentID int64) error {
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM crew_photo_items i WHERE i.crew_assignment_id = ? AND NOT EXISTS (SELECT 1 FROM photos p WHERE p.crew_photo_item_id = i.id)`, assignmentID); err != nil {
		return fmt.Errorf("delete crew photo items without photos: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_photo_items i SET kept_trade = a.trade, kept_crew = a.crew_name FROM crew_assignments a WHERE a.id = i.crew_assignment_id AND a.id = ?`, assignmentID); err != nil {
		return fmt.Errorf("keep crew photo item trade: %w", err)
	}
	return nil
}

type lockedCrewPhotoItem struct {
	caseID       int64
	assignmentID sql.NullInt64
}

func lockCrewPhotoItem(ctx context.Context, tx *Tx, id int64) (lockedCrewPhotoItem, error) {
	var item lockedCrewPhotoItem
	err := tx.QueryRowContext(ctx, `SELECT case_id, crew_assignment_id FROM crew_photo_items WHERE id = ? FOR UPDATE`, id).Scan(&item.caseID, &item.assignmentID)
	return item, notFoundIfNoRows(err)
}

func (s *Store) addPhotosToItem(ctx context.Context, tx *Tx, caseID, itemID int64, photoIDs []int64) error {
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM photos WHERE crew_photo_item_id = ?`, itemID).Scan(&count); err != nil {
		return fmt.Errorf("count crew photo item photos: %w", err)
	}
	if count+len(photoIDs) > MaxPhotosPerCrewPhotoItem {
		return fmt.Errorf("%w: too many photos on a photo item", ErrWrongState)
	}
	if err := attachPhotos(ctx, tx, caseID, photoIDs, photoOwnerCrewPhotoItem, itemID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE crew_photo_items SET missing_answer = '', missing_asked_at = NULL WHERE id = ?`, itemID); err != nil {
		return fmt.Errorf("clear missing photo answer: %w", err)
	}
	return touchCase(ctx, tx, caseID, s.timestamp())
}

func (s *Store) getCrewPhotoItem(ctx context.Context, id int64) (CrewPhotoItem, error) {
	item := CrewPhotoItem{ID: id}
	var photoIDs string
	err := s.db.QueryRowContext(ctx, `SELECT i.name, i.waived_at IS NOT NULL, CAST(`+crewPhotoItemPhotoIDs+` AS TEXT), COALESCE(`+crewPhotoItemAnswer+`, ''), `+crewPhotoItemAskedAgain+` FROM crew_photo_items i WHERE i.id = ?`, id).
		Scan(&item.Name, &item.Waived, &photoIDs, &item.Answer, &item.AskedAgain)
	if err != nil {
		return CrewPhotoItem{}, notFoundIfNoRows(err)
	}
	if err := json.Unmarshal([]byte(photoIDs), &item.PhotoIDs); err != nil {
		return CrewPhotoItem{}, fmt.Errorf("decode crew photo item photos: %w", err)
	}
	return item, nil
}

type CrewPhotoItemPhotosInput struct {
	PhotoIDs []int64 `json:"photoIds"`
}

func (s *Store) AddCrewPhotoItemPhotos(ctx context.Context, id int64, input CrewPhotoItemPhotosInput) (CrewPhotoItem, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		item, err := lockCrewPhotoItem(ctx, tx, id)
		if err != nil {
			return err
		}
		return s.addPhotosToItem(ctx, tx, item.caseID, id, input.PhotoIDs)
	})
	if err != nil {
		return CrewPhotoItem{}, err
	}
	return s.getCrewPhotoItem(ctx, id)
}

func (s *Store) RemoveCrewPhotoItemPhoto(ctx context.Context, id, photoID int64) (CrewPhotoItem, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		item, err := lockCrewPhotoItem(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := detachPhoto(ctx, tx, `crew_photo_item_id = NULL`, `id = ? AND crew_photo_item_id = ?`, photoID, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, item.caseID, s.timestamp())
	})
	if err != nil {
		return CrewPhotoItem{}, err
	}
	return s.getCrewPhotoItem(ctx, id)
}

func detachPhoto(ctx context.Context, tx *Tx, detach, where string, args ...any) error {
	result, err := tx.ExecContext(ctx, `UPDATE photos SET `+detach+` WHERE `+where, args...)
	if err != nil {
		return fmt.Errorf("detach crew photo: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

type CrewPhotoItemWaivedInput struct {
	Waived bool `json:"waived"`
}

func (s *Store) SetCrewPhotoItemWaived(ctx context.Context, id int64, input CrewPhotoItemWaivedInput) (CrewPhotoItem, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		item, err := lockCrewPhotoItem(ctx, tx, id)
		if err != nil {
			return err
		}
		var waivedAt any
		if input.Waived {
			waivedAt = s.timestamp()
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_photo_items SET waived_at = ? WHERE id = ?`, waivedAt, id); err != nil {
			return fmt.Errorf("waive crew photo item: %w", err)
		}
		return touchCase(ctx, tx, item.caseID, s.timestamp())
	})
	if err != nil {
		return CrewPhotoItem{}, err
	}
	return s.getCrewPhotoItem(ctx, id)
}

func ownCrewPhotoItem(assignment CrewAssignment, itemID int64) (CrewPhotoItem, error) {
	for _, item := range assignment.PhotoItems {
		if item.ID == itemID && !item.Waived {
			return item, nil
		}
	}
	return CrewPhotoItem{}, ErrNotFound
}

func (s *Store) SaveCrewPhotoItemPhoto(ctx context.Context, assignment CrewAssignment, itemID int64, contentType string, data io.Reader) (Photo, error) {
	item, err := ownCrewPhotoItem(assignment, itemID)
	if err != nil {
		return Photo{}, err
	}
	if len(item.PhotoIDs) >= MaxPhotosPerCrewPhotoItem {
		return Photo{}, fmt.Errorf("%w: too many photos on a photo item", ErrWrongState)
	}
	photo, err := s.savePhoto(ctx, assignment.CaseID, contentType, data, photoOrigin{link: true})
	if err != nil {
		return Photo{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := lockCrewPhotoItem(ctx, tx, itemID); err != nil {
			return err
		}
		return s.addPhotosToItem(ctx, tx, assignment.CaseID, itemID, []int64{photo.ID})
	})
	return photo, err
}

const photoTheCrewCanUndo = `link_upload AND site_log_id IS NULL AND photo_spot_id IS NULL
	AND NOT EXISTS (SELECT 1 FROM before_after_pairs b WHERE b.before_photo_id = photos.id OR b.after_photo_id = photos.id)
	AND NOT EXISTS (SELECT 1 FROM cases uc WHERE uc.id = photos.case_id AND uc.accepted_at >= photos.created_at)
	AND NOT EXISTS (SELECT 1 FROM crew_assignments ua WHERE ua.done_confirmed_at >= photos.created_at AND ua.id IN (photos.crew_assignment_id, photos.crew_handoff_assignment_id,
		(SELECT ci.crew_assignment_id FROM crew_photo_items ci WHERE ci.id = photos.crew_photo_item_id)))`

func (a *CrewAssignment) DonePhotoIDs() []int64 {
	if a.Handoff == nil {
		return slices.Clone(a.PhotoIDs)
	}
	return slices.Concat(a.PhotoIDs, a.Handoff.PhotoIDs)
}

func (s *Store) PhotosTheCrewCanUndo(ctx context.Context, assignment CrewAssignment) ([]int64, error) {
	taken := assignment.DonePhotoIDs()
	for _, item := range assignment.PhotoItems {
		taken = append(taken, item.PhotoIDs...)
	}
	undoable := []int64{}
	if len(taken) == 0 {
		return undoable, nil
	}
	err := eachRow(ctx, s.db, "photos the crew can undo", `SELECT id FROM photos WHERE id = ANY(?) AND `+photoTheCrewCanUndo+` ORDER BY id`, []any{taken},
		func(row rowScanner) error {
			var id int64
			if err := row.Scan(&id); err != nil {
				return err
			}
			undoable = append(undoable, id)
			return nil
		})
	return undoable, err
}

func whyPhotoStays(ctx context.Context, tx *Tx, refusal error, where string, args ...any) error {
	if !errors.Is(refusal, ErrNotFound) {
		return refusal
	}
	var kept bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM photos WHERE `+where+`)`, args...).Scan(&kept); err != nil {
		return fmt.Errorf("find crew photo: %w", err)
	}
	if !kept {
		return refusal
	}
	return fmt.Errorf("%w: the designer already relies on this photo", ErrWrongState)
}

func (s *Store) RemoveOwnCrewPhotoItemPhoto(ctx context.Context, assignment CrewAssignment, itemID, photoID int64) error {
	if _, err := ownCrewPhotoItem(assignment, itemID); err != nil {
		return err
	}
	return s.undoCrewPhoto(ctx, assignment.CaseID, photoID, `crew_photo_item_id = NULL`, `id = ? AND crew_photo_item_id = ?`, photoID, itemID)
}

func (s *Store) RemoveOwnCrewDonePhoto(ctx context.Context, assignment CrewAssignment, photoID int64) error {
	return s.undoCrewPhoto(ctx, assignment.CaseID, photoID, `crew_assignment_id = NULL, crew_handoff_assignment_id = NULL`,
		`id = ? AND (crew_assignment_id = ? OR crew_handoff_assignment_id = ?)`, photoID, assignment.ID, assignment.ID)
}

func (s *Store) undoCrewPhoto(ctx context.Context, caseID, photoID int64, detach, own string, args ...any) error {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := detachPhoto(ctx, tx, detach, own+` AND `+photoTheCrewCanUndo, args...); err != nil {
			return whyPhotoStays(ctx, tx, err, own, args...)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return err
	}
	_, err = s.pruneShareUpload(ctx, shareUploadKind{table: "photos", where: unattachedLinkPhoto}, formatTime(s.Now().Add(time.Minute)), photoID)
	return err
}

func (s *Store) AskCrewForPhotosAgain(ctx context.Context, assignmentID int64) (CrewAssignment, error) {
	current, err := s.GetCrewAssignment(ctx, assignmentID)
	if err != nil {
		return CrewAssignment{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx,
			`UPDATE crew_photo_items i SET missing_asked_at = ? WHERE i.crew_assignment_id = ? AND `+crewPhotoItemUnphotographed, s.timestamp(), assignmentID); err != nil {
			return fmt.Errorf("ask crew for photos again: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, s.timestamp())
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, assignmentID)
}

func rememberMissingAnswers(ctx context.Context, tx *Tx, assignmentID int64, reason string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_photo_items i SET missing_answer = CASE WHEN `+crewPhotoItemUnphotographed+` THEN CAST(? AS TEXT) ELSE '' END, missing_asked_at = NULL WHERE i.crew_assignment_id = ?`, reason, assignmentID); err != nil {
		return fmt.Errorf("remember missing photo answers: %w", err)
	}
	return nil
}

func missingPhotosReason(ctx context.Context, tx *Tx, assignmentID int64, reason string) (string, error) {
	reason = strings.TrimSpace(reason)
	if utf8.RuneCountInString(reason) > maxMissingPhotosReason {
		return "", fmt.Errorf("%w: missing photos reason is too long", ErrInvalid)
	}
	var missing int
	if err := tx.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM crew_photo_items i WHERE i.crew_assignment_id = ? AND i.waived_at IS NULL AND NOT EXISTS (SELECT 1 FROM photos p WHERE p.crew_photo_item_id = i.id)`,
		assignmentID).Scan(&missing); err != nil {
		return "", fmt.Errorf("count missing crew photos: %w", err)
	}
	switch {
	case missing == 0:
		return "", nil
	case reason == "":
		return "", fmt.Errorf("%w: concealed work photos are missing", ErrWrongState)
	default:
		return reason, nil
	}
}
