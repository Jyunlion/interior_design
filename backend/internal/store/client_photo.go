package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

const maxClientPhotoChoices = 60

type ClientPhotoSource string

const (
	ClientPhotoScheme   ClientPhotoSource = "scheme"
	ClientPhotoFinished ClientPhotoSource = "finished"
	ClientPhotoDrawing  ClientPhotoSource = "drawing"
	ClientPhotoUpload   ClientPhotoSource = "upload"
	ClientPhotoSite     ClientPhotoSource = "site"
)

type ClientPhoto struct {
	ID      int64             `json:"id"`
	Source  ClientPhotoSource `json:"source"`
	Label   string            `json:"label"`
	Caption string            `json:"caption,omitempty"`
}

type ClientPhotoDrawingChoice struct {
	DocumentID int64  `json:"documentId"`
	Title      string `json:"title"`
	Preview    string `json:"preview"`
}

type ClientPhotoChoices struct {
	Mode       CaseCoverMode              `json:"mode"`
	Shown      *ClientPhoto               `json:"shown"`
	Photos     []ClientPhoto              `json:"photos"`
	Drawings   []ClientPhotoDrawingChoice `json:"drawings"`
	Title      string                     `json:"title"`
	Words      string                     `json:"words"`
	CaseName   string                     `json:"caseName"`
	ClientName string                     `json:"clientName"`
}

type ClientPhotoInput struct {
	PhotoID    *int64 `json:"photoId"`
	DocumentID int64  `json:"documentId"`
}

const isClientPhoto = `EXISTS (SELECT 1 FROM cases c WHERE c.id = p.case_id AND c.client_photo_id = p.id)`

const uploadedByDesignerOnly = `p.site_log_id IS NULL AND p.expense_id IS NULL AND p.repair_request_id IS NULL AND p.selection_id IS NULL
	AND p.crew_assignment_id IS NULL AND p.client_request_id IS NULL AND p.client_todo_id IS NULL AND p.client_item_id IS NULL AND p.transfer_milestone_id IS NULL
	AND p.crew_request_assignment_id IS NULL AND p.crew_request_id IS NULL AND p.crew_claim_assignment_id IS NULL AND p.crew_claim_id IS NULL
	AND p.crew_handoff_assignment_id IS NULL AND p.crew_rework_assignment_id IS NULL AND p.crew_issue_assignment_id IS NULL AND p.crew_issue_id IS NULL
	AND p.crew_photo_item_id IS NULL AND p.inspiration_id IS NULL AND p.photo_spot_id IS NULL
	AND NOT p.client_upload AND NOT p.link_upload AND NOT p.is_reference`

const notDefectOrChange = viewablePhoto + ` AND p.punch_item_id IS NULL AND p.punch_fix_item_id IS NULL AND p.change_order_id IS NULL`

const clientPhotoRows = `
	SELECT p.id, '` + string(ClientPhotoScheme) + `' AS source, ` + schemeName + ` AS label, 1 AS source_rank,
	       ROW_NUMBER() OVER (ORDER BY pi.reaction = '` + ProposalDisliked + `', pi.spec <> '', dp.group_id, ps.position, pi.position) AS place
	FROM cases JOIN design_proposals dp ON dp.case_id = cases.id
	JOIN design_proposal_options o ON o.proposal_id = dp.id
	JOIN design_proposal_sections ps ON ps.option_id = o.id
	JOIN design_proposal_items pi ON pi.section_id = ps.id
	JOIN photos p ON p.id = pi.photo_id
	WHERE cases.id = one.id AND ` + viewablePhoto + ` AND ` + decidedOption + ` AND NOT ` + decidedAgain + `
	UNION ALL
	SELECT p.id, '` + string(ClientPhotoFinished) + `', ba.space, 2, ba.position
	FROM before_after_pairs ba JOIN photos p ON p.id = ba.after_photo_id
	WHERE ba.case_id = one.id AND NOT ` + inProposal + ` AND ` + coverWorthy + `
	  AND NOT EXISTS (SELECT 1 FROM site_logs l WHERE l.id = p.site_log_id AND l.concealed_work = 1)
	UNION ALL
	SELECT p.id, '` + string(ClientPhotoDrawing) + `', d.title, 3, -p.id
	FROM photos p JOIN case_documents d ON d.id = p.source_document_id
	WHERE p.case_id = one.id AND d.client_visible AND one.client_photo_id = p.id
	UNION ALL
	SELECT p.id, '` + string(ClientPhotoUpload) + `', '', 4, -p.id
	FROM photos p
	WHERE p.case_id = one.id AND one.client_photo_id = p.id AND p.source_document_id IS NULL AND NOT ` + inProposal + ` AND ` + notDefectOrChange + ` AND ` + uploadedByDesignerOnly + `
	UNION ALL
	SELECT p.id, '` + string(ClientPhotoSite) + `', l.log_date, 5, -p.id
	FROM photos p JOIN site_logs l ON l.id = p.site_log_id
	WHERE p.case_id = one.id AND l.concealed_work = 0 AND NOT l.from_intake AND l.stop_reason = '' AND NOT ` + inProposal + ` AND ` + coverWorthy

const clientCaption = `CASE WHEN %[1]s.source = '` + string(ClientPhotoScheme) + `' THEN '' ELSE (SELECT client_caption FROM photos WHERE id = %[1]s.id) END AS caption`

var shownClientPhoto = `SELECT shown.id, shown.source, shown.label, ` + fmt.Sprintf(clientCaption, "shown") + ` FROM cases one, LATERAL (` + clientPhotoRows + `) shown
	WHERE one.id = ? AND COALESCE(one.client_photo_id, -1) <> 0
	  AND (shown.id = one.client_photo_id OR shown.source IN ('` + string(ClientPhotoScheme) + `', '` + string(ClientPhotoFinished) + `'))
	ORDER BY shown.id = COALESCE(one.client_photo_id, 0) DESC,
	         CASE WHEN one.accepted_at IS NOT NULL AND shown.source = '` + string(ClientPhotoFinished) + `' THEN 0 ELSE shown.source_rank END,
	         shown.place, shown.id
	LIMIT 1`

func scanClientPhoto(row rowScanner) (ClientPhoto, error) {
	var photo ClientPhoto
	err := row.Scan(&photo.ID, &photo.Source, &photo.Label, &photo.Caption)
	return photo, err
}

func (s *Store) ShownClientPhoto(ctx context.Context, caseID int64) (*ClientPhoto, error) {
	photo, err := scanClientPhoto(s.db.QueryRowContext(ctx, shownClientPhoto, caseID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("photo shown to the client: %w", err)
	}
	return &photo, nil
}

func (s *Store) ClientPhotoVisible(ctx context.Context, caseID, photoID int64) bool {
	shown, err := s.ShownClientPhoto(ctx, caseID)
	return err == nil && shown != nil && shown.ID == photoID
}

func (s *Store) ClientPhotoChoices(ctx context.Context, caseID int64) (ClientPhotoChoices, error) {
	var picked sql.NullInt64
	choices := ClientPhotoChoices{Mode: CoverAuto, Photos: []ClientPhoto{}, Drawings: []ClientPhotoDrawingChoice{}}
	if err := s.db.QueryRowContext(ctx, `SELECT client_photo_id, client_title, client_words, name, client_name FROM cases WHERE id = ?`, caseID).
		Scan(&picked, &choices.Title, &choices.Words, &choices.CaseName, &choices.ClientName); err != nil {
		return ClientPhotoChoices{}, notFoundIfNoRows(err)
	}
	if picked.Valid && picked.Int64 == noCover {
		choices.Mode = CoverNone
	}
	var err error
	if choices.Shown, err = s.ShownClientPhoto(ctx, caseID); err != nil {
		return choices, err
	}
	if choices.Shown != nil && picked.Valid && choices.Shown.ID == picked.Int64 {
		choices.Mode = CoverPicked
	}
	listed := map[int64]bool{}
	err = eachRow(ctx, s.db, "photos to show the client",
		`SELECT choice.id, choice.source, choice.label, `+fmt.Sprintf(clientCaption, "choice")+` FROM cases one, LATERAL (`+clientPhotoRows+`) choice
		 WHERE one.id = ? ORDER BY choice.source_rank, choice.place, choice.id`, []any{caseID},
		func(row rowScanner) error {
			photo, err := scanClientPhoto(row)
			if err == nil && !listed[photo.ID] && len(choices.Photos) < maxClientPhotoChoices {
				listed[photo.ID] = true
				choices.Photos = append(choices.Photos, photo)
			}
			return err
		})
	if err != nil {
		return choices, err
	}
	documents, err := s.ListDocuments(ctx, caseID)
	if err != nil {
		return choices, err
	}
	for _, document := range documents {
		if document.Latest && usableAsClientPhoto(document) {
			choices.Drawings = append(choices.Drawings, ClientPhotoDrawingChoice{DocumentID: document.ID, Title: document.Title, Preview: document.Preview})
		}
	}
	return choices, nil
}

func usableAsClientPhoto(document CaseDocument) bool {
	_, picture := allowedPhotoTypes[document.ContentType]
	return picture && document.Category == DocumentDrawing && document.ClientVisible && document.Size <= MaxPhotoBytes
}

func (s *Store) SetClientPhoto(ctx context.Context, caseID int64, input ClientPhotoInput) (ClientPhotoChoices, error) {
	photoID := input.PhotoID
	if input.DocumentID != 0 {
		id, err := s.photoOfDrawing(ctx, caseID, input.DocumentID)
		if err != nil {
			return ClientPhotoChoices{}, err
		}
		photoID = &id
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		var found int64
		if err := tx.QueryRowContext(ctx, `UPDATE cases SET client_photo_id = CAST(? AS BIGINT) WHERE id = ? RETURNING id`, photoID, caseID).Scan(&found); err != nil {
			return notFoundIfNoRows(err)
		}
		if photoID == nil || *photoID == noCover {
			return nil
		}
		shown, err := scanClientPhoto(tx.QueryRowContext(ctx, shownClientPhoto, caseID))
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("check the photo for the client: %w", err)
		}
		if shown.ID != *photoID {
			return fmt.Errorf("%w: this photo cannot be shown to the client", ErrInvalid)
		}
		return nil
	})
	if err != nil {
		return ClientPhotoChoices{}, err
	}
	return s.ClientPhotoChoices(ctx, caseID)
}

func (s *Store) photoOfDrawing(ctx context.Context, caseID, documentID int64) (int64, error) {
	document, err := s.GetDocument(ctx, documentID)
	if err != nil {
		return 0, err
	}
	if document.CaseID != caseID || !usableAsClientPhoto(document) {
		return 0, fmt.Errorf("%w: this drawing cannot be shown as a picture", ErrInvalid)
	}
	var id int64
	err = s.db.QueryRowContext(ctx, `SELECT id FROM photos WHERE case_id = ? AND source_document_id = ? ORDER BY id LIMIT 1`, caseID, documentID).Scan(&id)
	if err == nil {
		return id, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("find the picture of a drawing: %w", err)
	}
	copied, err := s.copyBlob(ctx, photoCopy{sourceID: documentID, fileName: document.fileName, contentType: document.ContentType})
	if err != nil {
		return 0, err
	}
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO photos (case_id, file_name, content_type, created_at, source_document_id) VALUES (?, ?, ?, ?, ?) RETURNING id`,
		caseID, copied.fileName, copied.contentType, formatTime(s.Now()), documentID).Scan(&id)
	if err != nil {
		s.deleteBlobs(ctx, []string{copied.fileName})
		return 0, fmt.Errorf("save the picture of a drawing: %w", err)
	}
	return id, nil
}
