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

type CrewRequestStatus string

const (
	CrewRequestOpen    CrewRequestStatus = "open"
	CrewRequestHandled CrewRequestStatus = "handled"
)

const (
	MaxCrewRequestPhotos         = 1
	maxCrewRequestUploads        = 30
	maxPendingCrewRequestUploads = 5
	maxOpenCrewRequests          = 20
	maxCrewRequestItemRunes      = 100
	maxCrewRequestQuantityRunes  = 30
	maxCrewRequestReplyRunes     = 200
)

type CrewRequestInput struct {
	Name     string  `json:"name"`
	Item     string  `json:"item"`
	Quantity string  `json:"quantity"`
	NeededOn string  `json:"neededOn"`
	PhotoIDs []int64 `json:"photoIds"`
}

type CrewRequestHandleInput struct {
	Reply string `json:"reply"`
}

type CrewRequest struct {
	ID               int64             `json:"id"`
	CaseID           int64             `json:"caseId"`
	CrewAssignmentID int64             `json:"crewAssignmentId"`
	Trade            string            `json:"trade"`
	CrewName         string            `json:"crewName"`
	Item             string            `json:"item"`
	Quantity         string            `json:"quantity"`
	NeededOn         string            `json:"neededOn"`
	Requester        string            `json:"requester"`
	Status           CrewRequestStatus `json:"status"`
	Reply            string            `json:"reply"`
	CreatedAt        time.Time         `json:"createdAt"`
	HandledAt        *time.Time        `json:"handledAt"`
	LineSentAt       *time.Time        `json:"lineSentAt"`
	PhotoIDs         []int64           `json:"photoIds"`
}

const crewRequestColumns = `r.id, r.case_id, r.crew_assignment_id, a.trade, a.crew_name, r.item, r.quantity, r.needed_on, r.requester, r.status, r.reply, r.created_at, r.handled_at, r.line_sent_at`

const crewRequestFrom = ` FROM crew_requests r JOIN crew_assignments a ON a.id = r.crew_assignment_id`

func (s *Store) normalizedCrewRequest(input CrewRequestInput) (CrewRequestInput, error) {
	input.Name = truncateRunes(strings.TrimSpace(input.Name), maxCrewNameRunes)
	input.Item = strings.Join(strings.Fields(input.Item), " ")
	input.Quantity = strings.TrimSpace(input.Quantity)
	input.NeededOn = strings.TrimSpace(input.NeededOn)
	if input.Name == "" {
		return input, fmt.Errorf("%w: name is required", ErrInvalid)
	}
	if input.Item == "" {
		return input, fmt.Errorf("%w: item is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Item) > maxCrewRequestItemRunes || utf8.RuneCountInString(input.Quantity) > maxCrewRequestQuantityRunes {
		return input, fmt.Errorf("%w: crew request text is too long", ErrInvalid)
	}
	if input.NeededOn != "" {
		if _, err := time.Parse(time.DateOnly, input.NeededOn); err != nil {
			return input, fmt.Errorf("%w: needed-by date must be YYYY-MM-DD", ErrInvalid)
		}
		if input.NeededOn < s.Now().In(domain.Taipei).Format(time.DateOnly) {
			return input, fmt.Errorf("%w: needed-by date is in the past", ErrInvalid)
		}
	}
	if len(input.PhotoIDs) > MaxCrewRequestPhotos {
		return input, fmt.Errorf("%w: at most %d photo", ErrInvalid, MaxCrewRequestPhotos)
	}
	return input, nil
}

func scanCrewRequest(row interface{ Scan(...any) error }) (CrewRequest, error) {
	var request CrewRequest
	var createdAt string
	var handledAt, lineSentAt sql.NullString
	if err := row.Scan(&request.ID, &request.CaseID, &request.CrewAssignmentID, &request.Trade, &request.CrewName, &request.Item, &request.Quantity,
		&request.NeededOn, &request.Requester, &request.Status, &request.Reply, &createdAt, &handledAt, &lineSentAt); err != nil {
		return CrewRequest{}, err
	}
	request.CreatedAt = mustParseTime(createdAt)
	request.HandledAt = parseTime(handledAt)
	request.LineSentAt = parseTime(lineSentAt)
	return request, nil
}

func (s *Store) ListCrewRequests(ctx context.Context, caseID int64) ([]CrewRequest, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	requests, err := s.listCrewRequests(ctx, oneCase(caseID))
	return requests.of(caseID), err
}

func (s *Store) ListAssignmentCrewRequests(ctx context.Context, assignment CrewAssignment) ([]CrewRequest, error) {
	requests, err := s.ListCrewRequests(ctx, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	own := []CrewRequest{}
	for _, request := range requests {
		if request.CrewAssignmentID == assignment.ID {
			own = append(own, request)
		}
	}
	return own, nil
}

func (s *Store) listCrewRequests(ctx context.Context, scope caseScope) (byCase[CrewRequest], error) {
	where, args := scope.filter("r.case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerCrewRequest, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+crewRequestColumns+crewRequestFrom+` WHERE `+where+` ORDER BY CASE WHEN r.status = ? THEN 0 ELSE 1 END, r.id DESC`,
		append(args, CrewRequestOpen)...)
	if err != nil {
		return nil, fmt.Errorf("list crew requests: %w", err)
	}
	defer func() { _ = rows.Close() }()
	requests := byCase[CrewRequest]{}
	for rows.Next() {
		request, err := scanCrewRequest(rows)
		if err != nil {
			return nil, fmt.Errorf("scan crew request: %w", err)
		}
		request.PhotoIDs = nonNilIDs(photos[request.ID])
		requests.add(request.CaseID, request)
	}
	return requests, rows.Err()
}

func (s *Store) GetCrewRequest(ctx context.Context, id int64) (CrewRequest, error) {
	request, err := scanCrewRequest(s.db.QueryRowContext(ctx, `SELECT `+crewRequestColumns+crewRequestFrom+` WHERE r.id = ?`, id))
	if err != nil {
		return CrewRequest{}, notFoundIfNoRows(err)
	}
	request.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerCrewRequest, id)
	if err != nil {
		return CrewRequest{}, err
	}
	return request, nil
}

func (s *Store) SaveCrewRequestPhoto(ctx context.Context, assignment CrewAssignment, contentType string, data io.Reader) (Photo, error) {
	since := formatTime(s.Now().Add(-pendingClientWindow))
	var total, pending int
	err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*), COUNT(*) FILTER (WHERE crew_request_id IS NULL AND created_at > ?) FROM photos WHERE crew_request_assignment_id = ?`,
		since, assignment.ID).Scan(&total, &pending)
	if err != nil {
		return Photo{}, fmt.Errorf("count crew request photos: %w", err)
	}
	if total >= maxCrewRequestUploads || pending >= maxPendingCrewRequestUploads {
		return Photo{}, fmt.Errorf("%w: too many crew request photos", ErrWrongState)
	}
	photo, err := s.savePhoto(ctx, assignment.CaseID, contentType, data, photoOrigin{link: true})
	if err != nil {
		return Photo{}, err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE photos SET crew_request_assignment_id = ? WHERE id = ?`, assignment.ID, photo.ID); err != nil {
		return Photo{}, fmt.Errorf("tag crew request photo: %w", err)
	}
	photo.CrewRequestAssignmentID = &assignment.ID
	return photo, nil
}

func (s *Store) CreateCrewRequest(ctx context.Context, assignment CrewAssignment, input CrewRequestInput) (CrewRequest, error) {
	input, err := s.normalizedCrewRequest(input)
	if err != nil {
		return CrewRequest{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var open int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM crew_requests WHERE crew_assignment_id = ? AND status = ?`, assignment.ID, CrewRequestOpen).Scan(&open); err != nil {
			return fmt.Errorf("count open crew requests: %w", err)
		}
		if open >= maxOpenCrewRequests {
			return fmt.Errorf("%w: too many open crew requests", ErrWrongState)
		}
		now := s.timestamp()
		err := tx.QueryRowContext(ctx,
			`INSERT INTO crew_requests (case_id, crew_assignment_id, item, quantity, needed_on, requester, status, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			assignment.CaseID, assignment.ID, input.Item, input.Quantity, input.NeededOn, input.Name, CrewRequestOpen, now).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert crew request: %w", err)
		}
		if err := claimCrewRequestPhotos(ctx, tx, assignment.ID, input.PhotoIDs, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, assignment.CaseID, now)
	})
	if err != nil {
		return CrewRequest{}, err
	}
	return s.GetCrewRequest(ctx, id)
}

func claimCrewRequestPhotos(ctx context.Context, tx *Tx, assignmentID int64, photoIDs []int64, requestID int64) error {
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx,
			`UPDATE photos SET crew_request_id = ? WHERE id = ? AND crew_request_assignment_id = ? AND crew_request_id IS NULL`,
			requestID, photoID, assignmentID)
		if err != nil {
			return fmt.Errorf("attach crew request photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: photo %d does not belong to this link", ErrInvalid, photoID)
		}
	}
	return nil
}

func (s *Store) HandleCrewRequest(ctx context.Context, id int64, input CrewRequestHandleInput) (CrewRequest, error) {
	reply := strings.TrimSpace(input.Reply)
	if utf8.RuneCountInString(reply) > maxCrewRequestReplyRunes {
		return CrewRequest{}, fmt.Errorf("%w: crew request reply is too long", ErrInvalid)
	}
	return s.setCrewRequestStatus(ctx, id, CrewRequestOpen, func(tx *Tx, now string) error {
		_, err := tx.ExecContext(ctx, `UPDATE crew_requests SET status = ?, reply = ?, handled_at = ?, line_sent_at = NULL WHERE id = ?`, CrewRequestHandled, reply, now, id)
		return err
	})
}

func (s *Store) ReopenCrewRequest(ctx context.Context, id int64) (CrewRequest, error) {
	return s.setCrewRequestStatus(ctx, id, CrewRequestHandled, func(tx *Tx, _ string) error {
		_, err := tx.ExecContext(ctx, `UPDATE crew_requests SET status = ?, reply = '', handled_at = NULL, line_sent_at = NULL WHERE id = ?`, CrewRequestOpen, id)
		return err
	})
}

func (s *Store) setCrewRequestStatus(ctx context.Context, id int64, from CrewRequestStatus, update func(tx *Tx, now string) error) (CrewRequest, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var status CrewRequestStatus
		if err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM crew_requests WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status); err != nil {
			return notFoundIfNoRows(err)
		}
		if status != from {
			return fmt.Errorf("%w: crew request is %s", ErrWrongState, status)
		}
		now := s.timestamp()
		if err := update(tx, now); err != nil {
			return fmt.Errorf("update crew request: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return CrewRequest{}, err
	}
	return s.GetCrewRequest(ctx, id)
}

func (s *Store) RecordCrewRequestLineSent(ctx context.Context, id int64) (CrewRequest, error) {
	result, err := s.db.ExecContext(ctx, `UPDATE crew_requests SET line_sent_at = ? WHERE id = ?`, s.timestamp(), id)
	if err != nil {
		return CrewRequest{}, fmt.Errorf("record crew request LINE send: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewRequest{}, ErrNotFound
	}
	return s.GetCrewRequest(ctx, id)
}
