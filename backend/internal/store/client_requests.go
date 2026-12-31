package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ClientRequestStatus string

const (
	ClientRequestReceived  ClientRequestStatus = "received"
	ClientRequestConverted ClientRequestStatus = "converted"
	ClientRequestDeclined  ClientRequestStatus = "declined"
)

const (
	MaxClientRequestPhotos       = 5
	maxOpenClientRequests        = 20
	maxClientRequestText         = 500
	maxClientRequestLocation     = 50
	maxClientRequestReply        = 200
	clientRequestTitleRunes      = 20
	clientRequestChangeOrderNote = "業主 %s 於 %s 從進度連結提出：\n%s"
)

type ClientRequestInput struct {
	Location    string  `json:"location"`
	Description string  `json:"description"`
	Name        string  `json:"name"`
	PhotoIDs    []int64 `json:"photoIds"`

	SelectionID int64 `json:"selectionId,omitempty"`
}

type ClientRequestReplyInput struct {
	Reply string `json:"reply"`
}

type ClientRequest struct {
	ID            int64               `json:"id"`
	CaseID        int64               `json:"caseId"`
	Location      string              `json:"location"`
	Description   string              `json:"description"`
	Requester     string              `json:"requester"`
	Status        ClientRequestStatus `json:"status"`
	Reply         string              `json:"reply"`
	ChangeOrderID *int64              `json:"changeOrderId"`
	CreatedAt     time.Time           `json:"createdAt"`
	ResolvedAt    *time.Time          `json:"resolvedAt"`
	PhotoIDs      []int64             `json:"photoIds"`

	ClientRequestSource
	SourceToken string `json:"sourceToken,omitempty"`
}

type ClientRequestSource struct {
	SourceKind ShareKind `json:"sourceKind,omitempty"`
	SourceID   int64     `json:"sourceId,omitempty"`
	place      string
}

func (source ClientRequestSource) About(place string) ClientRequestSource {
	source.place = shortened(place, maxClientRequestLocation)
	return source
}

func (request ClientRequest) forClient() ClientRequest {
	request.SourceToken = ""
	return request
}

func ClientRequestsForClient(requests []ClientRequest) []ClientRequest {
	shared := make([]ClientRequest, len(requests))
	for i, request := range requests {
		shared[i] = request.forClient()
	}
	return shared
}

func (input ClientRequestInput) normalized() (ClientRequestInput, error) {
	input.Location = strings.TrimSpace(input.Location)
	input.Description = strings.TrimSpace(input.Description)
	if input.Description == "" {
		return input, fmt.Errorf("%w: client request description is required", ErrInvalid)
	}
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	if len([]rune(input.Description)) > maxClientRequestText || len([]rune(input.Location)) > maxClientRequestLocation {
		return input, fmt.Errorf("%w: client request text is too long", ErrInvalid)
	}
	if len(input.PhotoIDs) > MaxClientRequestPhotos {
		return input, fmt.Errorf("%w: too many repair photos", ErrInvalid)
	}
	return input, nil
}

func (c Case) CanRequestChange() bool {
	return !c.CanReportRepair()
}

const askedDrawingToken = `SELECT l.token FROM case_documents asked JOIN case_documents later ON later.group_id = asked.group_id AND later.version >= asked.version
	JOIN share_links l ON l.kind = '` + string(ShareDrawingApproval) + `' AND l.target_id = later.id AND l.revoked_at IS NULL
	WHERE asked.id = client_requests.source_id ORDER BY later.version DESC, l.created_at DESC LIMIT 1`

const sameDrawingUpTo = `SELECT earlier.id FROM case_documents shown JOIN case_documents earlier ON earlier.group_id = shown.group_id AND earlier.version < shown.version WHERE shown.id = ?`

const askedSettlementToken = `SELECT l.token FROM settlements later JOIN share_links l ON l.kind = '` + string(ShareSettlement) + `' AND l.target_id = later.id AND l.revoked_at IS NULL
	WHERE later.case_id = client_requests.case_id ORDER BY later.version DESC, l.created_at DESC LIMIT 1`

const settlementsUpTo = `SELECT earlier.id FROM settlements shown JOIN settlements earlier ON earlier.case_id = shown.case_id AND earlier.version < shown.version WHERE shown.id = ?`

const clientRequestColumns = `id, case_id, location, description, requester, status, reply, change_order_id, created_at, resolved_at, source_kind, source_id,
	COALESCE(CASE WHEN source_kind = '` + string(ShareQuote) + `' THEN (` + answeredQuoteToken + `)
		WHEN source_kind = '` + string(ShareDrawingApproval) + `' THEN (` + askedDrawingToken + `)
		WHEN source_kind = '` + string(ShareSettlement) + `' THEN (` + askedSettlementToken + `)
		ELSE (SELECT token FROM share_links l WHERE l.kind = source_kind AND l.target_id = CASE WHEN source_kind = '` + string(ShareSelections) + `' THEN client_requests.case_id ELSE source_id END AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1) END, '')`

func scanClientRequest(row interface{ Scan(...any) error }) (ClientRequest, error) {
	var request ClientRequest
	var createdAt string
	var resolvedAt sql.NullString
	var changeOrderID sql.NullInt64
	if err := row.Scan(&request.ID, &request.CaseID, &request.Location, &request.Description, &request.Requester, &request.Status,
		&request.Reply, &changeOrderID, &createdAt, &resolvedAt, &request.SourceKind, &request.SourceID, &request.SourceToken); err != nil {
		return ClientRequest{}, err
	}
	request.CreatedAt = mustParseTime(createdAt)
	request.ResolvedAt = parseTime(resolvedAt)
	if changeOrderID.Valid {
		request.ChangeOrderID = &changeOrderID.Int64
	}
	return request, nil
}

func (s *Store) ListClientRequests(ctx context.Context, caseID int64) ([]ClientRequest, error) {
	return listOfCase(ctx, s, caseID, s.listClientRequests)
}

func (s *Store) listClientRequests(ctx context.Context, scope caseScope) (byCase[ClientRequest], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerClientRequest, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+clientRequestColumns+` FROM client_requests WHERE `+where+` ORDER BY CASE WHEN status = ? THEN 0 ELSE 1 END, id DESC`,
		append(args, ClientRequestReceived)...)
	if err != nil {
		return nil, fmt.Errorf("list client requests: %w", err)
	}
	defer func() { _ = rows.Close() }()
	requests := byCase[ClientRequest]{}
	for rows.Next() {
		request, err := scanClientRequest(rows)
		if err != nil {
			return nil, fmt.Errorf("scan client request: %w", err)
		}
		request.PhotoIDs = nonNilIDs(photos[request.ID])
		requests.add(request.CaseID, request)
	}
	return requests, rows.Err()
}

func (s *Store) ListDocumentQuestions(ctx context.Context, caseID int64, source ClientRequestSource) ([]ClientRequest, error) {
	questions := []ClientRequest{}
	err := eachRow(ctx, s.db, "document questions",
		`SELECT `+clientRequestColumns+` FROM client_requests WHERE case_id = ? AND source_kind = ?
		   AND (source_id = ? OR (source_kind = '`+string(ShareQuote)+`' AND source_id IN (SELECT earlier.id FROM quotes q CROSS JOIN LATERAL (`+quotesReplacedBefore("q.version")+`) earlier WHERE q.id = ?))
		     OR (source_kind = '`+string(ShareDrawingApproval)+`' AND source_id IN (`+sameDrawingUpTo+`))
		     OR (source_kind = '`+string(ShareSettlement)+`' AND source_id IN (`+settlementsUpTo+`))) ORDER BY id DESC`,
		[]any{caseID, source.SourceKind, source.SourceID, source.SourceID, source.SourceID, source.SourceID},
		func(row rowScanner) error {
			question, err := scanClientRequest(row)
			question.PhotoIDs = []int64{}
			questions = append(questions, question.forClient())
			return err
		})
	return questions, err
}

func (s *Store) ListSelectionQuestions(ctx context.Context, caseID int64) ([]ClientRequest, error) {
	questions := []ClientRequest{}
	err := eachRow(ctx, s.db, "selection questions", `SELECT `+clientRequestColumns+` FROM client_requests WHERE case_id = ? AND source_kind = ? ORDER BY id DESC`,
		[]any{caseID, ShareSelections}, func(row rowScanner) error {
			question, err := scanClientRequest(row)
			question.PhotoIDs = []int64{}
			questions = append(questions, question.forClient())
			return err
		})
	return questions, err
}

func (s *Store) SelectionQuestionSource(ctx context.Context, caseID, selectionID int64) (ClientRequestSource, error) {
	var location, item string
	err := s.db.QueryRowContext(ctx, `SELECT location, item FROM material_selections WHERE id = ? AND case_id = ? AND status = ?`, selectionID, caseID, SelectionDraft).Scan(&location, &item)
	if err != nil {
		return ClientRequestSource{}, notFoundIfNoRows(err)
	}
	return ClientRequestSource{SourceKind: ShareSelections, SourceID: selectionID}.About(strings.Trim(location+"・"+item, "・")), nil
}

func (s *Store) GetClientRequest(ctx context.Context, id int64) (ClientRequest, error) {
	request, err := scanClientRequest(s.db.QueryRowContext(ctx, `SELECT `+clientRequestColumns+` FROM client_requests WHERE id = ?`, id))
	if err != nil {
		return ClientRequest{}, notFoundIfNoRows(err)
	}
	request.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerClientRequest, id)
	if err != nil {
		return ClientRequest{}, err
	}
	return request, nil
}

func (s *Store) CreateClientRequest(ctx context.Context, caseID int64, input ClientRequestInput, source ClientRequestSource, by Requester, key string) (ClientRequest, error) {
	form := sentForm{kind: formClientRequest, caseID: caseID, targetID: caseID, key: key, content: input}
	input, err := input.normalized()
	if err != nil {
		return ClientRequest{}, err
	}
	if source.SourceKind != "" && len(input.PhotoIDs) > 0 {
		return ClientRequest{}, fmt.Errorf("%w: a question about a document cannot carry photos", ErrInvalid)
	}
	if source.place != "" {
		input.Location = source.place
	}
	id, err := s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		var id int64
		var open int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM client_requests WHERE case_id = ? AND status = ?`, caseID, ClientRequestReceived).Scan(&open); err != nil {
			return 0, fmt.Errorf("count open client requests: %w", err)
		}
		if open >= maxOpenClientRequests {
			return 0, fmt.Errorf("%w: too many open client requests", ErrWrongState)
		}
		now := s.timestamp()
		err := tx.QueryRowContext(ctx,
			`INSERT INTO client_requests (case_id, location, description, requester, status, created_at, requester_ip, requester_user_agent, source_kind, source_id)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Location, input.Description, input.Name, ClientRequestReceived, now, by.IP, by.UserAgent, source.SourceKind, source.SourceID).Scan(&id)
		if err != nil {
			return 0, fmt.Errorf("insert client request: %w", err)
		}
		if err := attachUnclaimedClientPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerClientRequest, id); err != nil {
			return 0, err
		}
		return id, touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ClientRequest{}, err
	}
	return s.GetClientRequest(ctx, id)
}

func attachUnclaimedClientPhotos(ctx context.Context, tx *Tx, caseID int64, photoIDs []int64, owner photoOwner, ownerID int64) error {
	query := `UPDATE photos SET ` + photoOwnerColumns[owner] + ` = ? WHERE id = ? AND case_id = ? AND ` + unclaimedClientPhoto
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx, query, ownerID, photoID, caseID)
		if err != nil {
			return fmt.Errorf("attach client photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: photo %d does not belong to this case", ErrInvalid, photoID)
		}
	}
	return nil
}

func lockOpenClientRequest(ctx context.Context, tx *Tx, id int64) (ClientRequest, error) {
	request, err := scanClientRequest(tx.QueryRowContext(ctx, `SELECT `+clientRequestColumns+` FROM client_requests WHERE id = ? FOR UPDATE`, id))
	if err != nil {
		return ClientRequest{}, notFoundIfNoRows(err)
	}
	if request.Status != ClientRequestReceived {
		return ClientRequest{}, fmt.Errorf("%w: client request is already resolved", ErrWrongState)
	}
	return request, nil
}

func clientRequestChangeOrderInput(request ClientRequest, photoIDs []int64) ChangeOrderInput {
	title := request.Location
	if title == "" {
		title = strings.Join(strings.Fields(request.Description), " ")
		if runes := []rune(title); len(runes) > clientRequestTitleRunes {
			title = string(runes[:clientRequestTitleRunes]) + "…"
		}
	}
	reason := fmt.Sprintf(clientRequestChangeOrderNote, request.Requester, request.CreatedAt.In(domain.Taipei).Format("1/2"), request.Description)
	return ChangeOrderInput{Title: title, Reason: reason, Items: []domain.LineItem{}, PhotoIDs: photoIDs}
}

func (s *Store) ConvertClientRequest(ctx context.Context, id int64) (ClientRequest, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		request, err := lockOpenClientRequest(ctx, tx, id)
		if err != nil {
			return err
		}
		if request.SourceKind != "" {
			return fmt.Errorf("%w: a question before signing cannot become a change order", ErrWrongState)
		}
		photoIDs, err := photoIDsFor(ctx, tx, photoOwnerClientRequest, id)
		if err != nil {
			return err
		}
		input, err := clientRequestChangeOrderInput(request, photoIDs).normalized()
		if err != nil {
			return err
		}
		now := s.timestamp()
		orderID, err := insertChangeOrder(ctx, tx, request.CaseID, input, now)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE client_requests SET status = ?, change_order_id = ?, resolved_at = ? WHERE id = ?`,
			ClientRequestConverted, orderID, now, id)
		if err != nil {
			return fmt.Errorf("convert client request: %w", err)
		}
		return touchCase(ctx, tx, request.CaseID, now)
	})
	if err != nil {
		return ClientRequest{}, err
	}
	return s.GetClientRequest(ctx, id)
}

func (s *Store) DeclineClientRequest(ctx context.Context, id int64, input ClientRequestReplyInput) (ClientRequest, error) {
	reply := strings.TrimSpace(input.Reply)
	if reply == "" {
		return ClientRequest{}, fmt.Errorf("%w: client request reply is required", ErrInvalid)
	}
	if len([]rune(reply)) > maxClientRequestReply {
		return ClientRequest{}, fmt.Errorf("%w: client request reply is too long", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		request, err := lockOpenClientRequest(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.timestamp()
		_, err = tx.ExecContext(ctx, `UPDATE client_requests SET status = ?, reply = ?, resolved_at = ? WHERE id = ?`,
			ClientRequestDeclined, reply, now, id)
		if err != nil {
			return fmt.Errorf("decline client request: %w", err)
		}
		return touchCase(ctx, tx, request.CaseID, now)
	})
	if err != nil {
		return ClientRequest{}, err
	}
	return s.GetClientRequest(ctx, id)
}

func (s *Store) ReopenClientRequest(ctx context.Context, id int64) (ClientRequest, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		request, err := scanClientRequest(tx.QueryRowContext(ctx, `SELECT `+clientRequestColumns+` FROM client_requests WHERE id = ? FOR UPDATE`, id))
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if request.Status != ClientRequestDeclined {
			return fmt.Errorf("%w: only a declined client request can be reopened", ErrWrongState)
		}
		now := s.timestamp()
		_, err = tx.ExecContext(ctx, `UPDATE client_requests SET status = ?, reply = '', resolved_at = NULL WHERE id = ?`,
			ClientRequestReceived, id)
		if err != nil {
			return fmt.Errorf("reopen client request: %w", err)
		}
		return touchCase(ctx, tx, request.CaseID, now)
	})
	if err != nil {
		return ClientRequest{}, err
	}
	return s.GetClientRequest(ctx, id)
}
