package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const (
	MaxPhotoBytes          = 15 << 20
	MaxPendingClientPhotos = 10
	MaxClientPhotosPerCase = 300
	pendingClientWindow    = 24 * time.Hour
)

var allowedPhotoTypes = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
	"image/heic": ".heic",
}

type Photo struct {
	ID            int64  `json:"id"`
	CaseID        int64  `json:"caseId"`
	ContentType   string `json:"contentType"`
	SiteLogID     *int64 `json:"siteLogId"`
	ChangeOrderID *int64 `json:"changeOrderId"`
	PunchItemID   *int64 `json:"punchItemId"`
	PunchFixID    *int64 `json:"punchFixItemId"`
	SelectionID   *int64 `json:"selectionId"`
	ExpenseID     *int64 `json:"expenseId"`
	RepairID      *int64 `json:"repairId"`
	CrewID        *int64 `json:"crewAssignmentId"`
	ClientUpload  bool   `json:"clientUpload"`

	TransferMilestoneID *int64 `json:"transferMilestoneId,omitempty"`
	CrewRequestID       *int64 `json:"crewRequestId,omitempty"`
	CrewClaimID         *int64 `json:"crewClaimId,omitempty"`

	CrewRequestAssignmentID *int64 `json:"-"`
	CrewClaimAssignmentID   *int64 `json:"-"`
	CrewHandoffID           *int64 `json:"-"`
	CrewReworkID            *int64 `json:"-"`
	CrewIssueAssignmentID   *int64 `json:"-"`
	CrewItemAssignmentID    *int64 `json:"-"`
	FromIntake              bool   `json:"-"`
	InOwnLog                bool   `json:"-"`
	ForDefectReport         bool   `json:"-"`

	fileName string
}

type photoOrigin struct {
	client            bool
	link              bool
	transferMilestone sql.NullInt64
}

const unclaimedClientPhoto = `client_upload AND repair_request_id IS NULL AND client_request_id IS NULL AND client_todo_id IS NULL AND client_item_id IS NULL AND defect_report_id IS NULL AND transfer_milestone_id IS NULL`

type photoOwner int

const (
	photoOwnerSiteLog photoOwner = iota
	photoOwnerChangeOrder
	photoOwnerPunchItem
	photoOwnerSelection
	photoOwnerExpense
	photoOwnerRepair
	photoOwnerCrew
	photoOwnerClientRequest
	photoOwnerPunchFix
	photoOwnerCrewRequest
	photoOwnerCrewClaim
	photoOwnerClientTodo
	photoOwnerCrewHandoff
	photoOwnerCrewRework
	photoOwnerCrewIssue
	photoOwnerCrewPhotoItem
	photoOwnerClientItem
	photoOwnerDefectReport
)

var photoOwnerColumns = map[photoOwner]string{
	photoOwnerSiteLog:       "site_log_id",
	photoOwnerChangeOrder:   "change_order_id",
	photoOwnerPunchItem:     "punch_item_id",
	photoOwnerSelection:     "selection_id",
	photoOwnerExpense:       "expense_id",
	photoOwnerRepair:        "repair_request_id",
	photoOwnerCrew:          "crew_assignment_id",
	photoOwnerClientRequest: "client_request_id",
	photoOwnerPunchFix:      "punch_fix_item_id",
	photoOwnerCrewRequest:   "crew_request_id",
	photoOwnerCrewClaim:     "crew_claim_id",
	photoOwnerClientTodo:    "client_todo_id",
	photoOwnerCrewHandoff:   "crew_handoff_assignment_id",
	photoOwnerCrewRework:    "crew_rework_assignment_id",
	photoOwnerCrewIssue:     "crew_issue_id",
	photoOwnerCrewPhotoItem: "crew_photo_item_id",
	photoOwnerClientItem:    "client_item_id",
	photoOwnerDefectReport:  "defect_report_id",
}

func AllowedPhotoType(contentType string) bool {
	_, ok := allowedPhotoTypes[contentType]
	return ok
}

func (s *Store) SavePhoto(ctx context.Context, caseID int64, contentType string, data io.Reader) (Photo, error) {
	return s.savePhoto(ctx, caseID, contentType, data, photoOrigin{})
}

func (s *Store) SaveClientPhoto(ctx context.Context, caseID int64, contentType string, data io.Reader) (Photo, error) {
	if err := s.checkClientPhotoRoom(ctx, caseID); err != nil {
		return Photo{}, err
	}
	return s.savePhoto(ctx, caseID, contentType, data, photoOrigin{client: true})
}

func (s *Store) checkClientPhotoRoom(ctx context.Context, caseID int64) error {
	since := formatTime(s.Now().Add(-pendingClientWindow))
	var total, pending int
	err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*), COUNT(*) FILTER (WHERE repair_request_id IS NULL AND client_request_id IS NULL AND client_todo_id IS NULL AND client_item_id IS NULL AND defect_report_id IS NULL AND created_at > ?
		   AND NOT EXISTS (SELECT 1 FROM payment_transfer_reports r WHERE r.photo_id = photos.id)) FROM photos WHERE case_id = ? AND client_upload`,
		since, caseID).Scan(&total, &pending)
	if err != nil {
		return fmt.Errorf("count client photos: %w", err)
	}
	if total >= MaxClientPhotosPerCase {
		return fmt.Errorf("%w: too many client photos", ErrWrongState)
	}
	if pending >= MaxPendingClientPhotos {
		return fmt.Errorf("%w: too many pending client photos", ErrWrongState)
	}
	return nil
}

func (s *Store) savePhoto(ctx context.Context, caseID int64, contentType string, data io.Reader, origin photoOrigin) (Photo, error) {
	if !AllowedPhotoType(contentType) {
		return Photo{}, fmt.Errorf("%w: unsupported photo type", ErrInvalid)
	}
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return Photo{}, err
	}
	fileName, err := s.putPhotoFile(ctx, contentType, data)
	if err != nil {
		return Photo{}, err
	}
	var id int64
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO photos (case_id, file_name, content_type, created_at, client_upload, transfer_milestone_id, link_upload) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, fileName, contentType, s.timestamp(), origin.client, origin.transferMilestone, origin.client || origin.link).Scan(&id)
	if err != nil {
		s.deleteBlobs(ctx, []string{fileName})
		return Photo{}, fmt.Errorf("insert photo: %w", err)
	}
	return s.GetPhoto(ctx, id)
}

func (s *Store) putPhotoFile(ctx context.Context, contentType string, data io.Reader) (string, error) {
	extension, ok := allowedPhotoTypes[contentType]
	if !ok {
		return "", fmt.Errorf("%w: unsupported photo type", ErrInvalid)
	}
	content, err := readPhoto(data)
	if err != nil {
		return "", err
	}
	if err := checkPhotoContent(contentType, content); err != nil {
		return "", err
	}
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	fileName := token + extension
	if err := s.photos.Put(ctx, fileName, contentType, content); err != nil {
		return "", fmt.Errorf("store photo: %w", err)
	}
	return fileName, nil
}

func readPhoto(data io.Reader) ([]byte, error) {
	content, err := io.ReadAll(io.LimitReader(data, MaxPhotoBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read photo: %w", err)
	}
	if len(content) > MaxPhotoBytes {
		return nil, fmt.Errorf("%w: photo is larger than 15 MB", ErrInvalid)
	}
	return content, nil
}

func (s *Store) GetPhoto(ctx context.Context, id int64) (Photo, error) {
	var photo Photo
	var siteLogID, changeOrderID, punchItemID, selectionID, expenseID, repairID, crewID, transferMilestoneID, punchFixID, crewRequestID, crewRequestAssignmentID sql.NullInt64
	var crewClaimID, crewClaimAssignmentID, crewHandoffID, crewReworkID, crewIssueAssignmentID, crewItemAssignmentID sql.NullInt64
	err := s.db.QueryRowContext(ctx,
		`SELECT id, case_id, file_name, content_type, site_log_id, change_order_id, punch_item_id, selection_id, expense_id, repair_request_id,
		        crew_assignment_id, client_upload, transfer_milestone_id, punch_fix_item_id,
		        crew_request_id, crew_request_assignment_id, crew_claim_id, crew_claim_assignment_id, crew_handoff_assignment_id, crew_rework_assignment_id, crew_issue_assignment_id,
		        (SELECT i.crew_assignment_id FROM crew_photo_items i WHERE i.id = photos.crew_photo_item_id),
		        COALESCE((SELECT l.from_intake FROM site_logs l WHERE l.id = photos.site_log_id), false),
		        COALESCE((SELECT l.only_me FROM site_logs l WHERE l.id = photos.site_log_id), false),
		        (`+unclaimedClientPhoto+`) OR (client_upload AND defect_report_id IS NOT NULL) FROM photos WHERE id = ?`, id).
		Scan(&photo.ID, &photo.CaseID, &photo.fileName, &photo.ContentType, &siteLogID, &changeOrderID, &punchItemID, &selectionID, &expenseID, &repairID,
			&crewID, &photo.ClientUpload, &transferMilestoneID, &punchFixID, &crewRequestID, &crewRequestAssignmentID, &crewClaimID, &crewClaimAssignmentID, &crewHandoffID, &crewReworkID, &crewIssueAssignmentID, &crewItemAssignmentID, &photo.FromIntake, &photo.InOwnLog, &photo.ForDefectReport)
	if err != nil {
		return Photo{}, notFoundIfNoRows(err)
	}
	if siteLogID.Valid {
		photo.SiteLogID = &siteLogID.Int64
	}
	if changeOrderID.Valid {
		photo.ChangeOrderID = &changeOrderID.Int64
	}
	if punchItemID.Valid {
		photo.PunchItemID = &punchItemID.Int64
	}
	if selectionID.Valid {
		photo.SelectionID = &selectionID.Int64
	}
	if expenseID.Valid {
		photo.ExpenseID = &expenseID.Int64
	}
	if repairID.Valid {
		photo.RepairID = &repairID.Int64
	}
	if crewID.Valid {
		photo.CrewID = &crewID.Int64
	}
	if transferMilestoneID.Valid {
		photo.TransferMilestoneID = &transferMilestoneID.Int64
	}
	if punchFixID.Valid {
		photo.PunchFixID = &punchFixID.Int64
	}
	if crewRequestID.Valid {
		photo.CrewRequestID = &crewRequestID.Int64
	}
	if crewRequestAssignmentID.Valid {
		photo.CrewRequestAssignmentID = &crewRequestAssignmentID.Int64
	}
	if crewClaimID.Valid {
		photo.CrewClaimID = &crewClaimID.Int64
	}
	if crewClaimAssignmentID.Valid {
		photo.CrewClaimAssignmentID = &crewClaimAssignmentID.Int64
	}
	if crewHandoffID.Valid {
		photo.CrewHandoffID = &crewHandoffID.Int64
	}
	if crewReworkID.Valid {
		photo.CrewReworkID = &crewReworkID.Int64
	}
	if crewIssueAssignmentID.Valid {
		photo.CrewIssueAssignmentID = &crewIssueAssignmentID.Int64
	}
	photo.CrewItemAssignmentID = nullableID(crewItemAssignmentID)
	return photo, nil
}

func (s *Store) PhotoInUse(ctx context.Context, id int64) bool {
	var unused bool
	err := s.db.QueryRowContext(ctx,
		`SELECT `+uploadedByDesignerOnly+` AND p.punch_item_id IS NULL AND p.punch_fix_item_id IS NULL AND p.change_order_id IS NULL AND p.defect_report_id IS NULL AND p.source_document_id IS NULL
		        AND NOT `+isCover+` AND NOT `+isClientPhoto+` AND NOT `+inProposal+`
		        AND NOT EXISTS (SELECT 1 FROM before_after_pairs b WHERE p.id IN (b.before_photo_id, b.after_photo_id))
		        AND NOT EXISTS (SELECT 1 FROM weekly_report_photos w WHERE p.id IN (w.photo_id, w.before_photo_id))
		        AND NOT EXISTS (SELECT 1 FROM handover_items h WHERE h.photo_id = p.id)
		        AND NOT EXISTS (SELECT 1 FROM punch_items k WHERE k.case_id = p.case_id AND p.id IN (k.mark_photo_id, k.recheck_photo_id))
		 FROM photos p WHERE p.id = ?`, id).Scan(&unused)
	return err == nil && !unused
}

func (s *Store) OpenPhoto(ctx context.Context, photo Photo) (io.ReadCloser, int64, error) {
	reader, size, err := s.openServableBlob(ctx, photo.fileName)
	if errors.Is(err, blob.ErrNotFound) {
		return nil, 0, ErrNotFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("open photo: %w", err)
	}
	return reader, size, nil
}

func attachPhotos(ctx context.Context, tx *Tx, caseID int64, photoIDs []int64, owner photoOwner, ownerID int64) error {
	return attachPhotosToOwners(ctx, tx, caseID, photoIDs, owner, slices.Repeat([]int64{ownerID}, len(photoIDs)))
}

func attachPhotosToOwners(ctx context.Context, tx *Tx, caseID int64, photoIDs []int64, owner photoOwner, ownerIDs []int64) error {
	return attachEach(ctx, tx, photoIDs, `UPDATE photos SET `+photoOwnerColumns[owner]+` = given.owner_id FROM unnest(CAST(? AS BIGINT[]), CAST(? AS BIGINT[])) given(id, owner_id)
		 WHERE photos.id = given.id AND photos.case_id = ? AND photos.transfer_milestone_id IS NULL RETURNING photos.id`, photoIDs, ownerIDs, caseID)
}

func attachEach(ctx context.Context, tx *Tx, photoIDs []int64, query string, args ...any) error {
	if len(photoIDs) == 0 {
		return nil
	}
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("attach photo: %w", err)
	}
	attached, err := collectIDs(rows)
	if err != nil {
		return fmt.Errorf("attach photo: %w", err)
	}
	return ensureAttached(photoIDs, attached)
}

func ensureAttached(photoIDs, attached []int64) error {
	for _, photoID := range photoIDs {
		if !slices.Contains(attached, photoID) {
			return fmt.Errorf("%w: photo %d does not belong to this case", ErrInvalid, photoID)
		}
	}
	return nil
}

func photoOrder(owner photoOwner) string {
	if owner == photoOwnerSiteLog {
		return logPhotosInOrder
	}
	return "id"
}

func photoIDsByOwner(ctx context.Context, q queryer, owner photoOwner, scope caseScope) (map[int64][]int64, error) {
	if reads, ok := caseReadsFor(ctx, scope); ok {
		return reads.photoIDsOf(ctx, q, owner)
	}
	column := photoOwnerColumns[owner]
	where, args := scope.filter("case_id")
	rows, err := q.QueryContext(ctx,
		`SELECT id, `+column+` FROM photos WHERE `+where+` AND `+column+` IS NOT NULL ORDER BY `+photoOrder(owner), args...)
	if err != nil {
		return nil, fmt.Errorf("photo ids by owner: %w", err)
	}
	defer func() { _ = rows.Close() }()
	byOwner := map[int64][]int64{}
	for rows.Next() {
		var id, ownerID int64
		if err := rows.Scan(&id, &ownerID); err != nil {
			return nil, fmt.Errorf("scan photo id: %w", err)
		}
		byOwner[ownerID] = append(byOwner[ownerID], id)
	}
	return byOwner, rows.Err()
}

func photoIDsFor(ctx context.Context, q queryer, owner photoOwner, ownerID int64) ([]int64, error) {
	query := `SELECT id FROM photos WHERE ` + photoOwnerColumns[owner] + ` = ? ORDER BY ` + photoOrder(owner)
	rows, err := q.QueryContext(ctx, query, ownerID)
	if err != nil {
		return nil, fmt.Errorf("photo ids: %w", err)
	}
	ids, err := collectIDs(rows)
	return nonNilIDs(ids), err
}
