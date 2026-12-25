package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const MaxDocumentBytes = 20 << 20

type DocumentCategory string

const (
	DocumentDrawing  DocumentCategory = "drawing"
	DocumentContract DocumentCategory = "contract"
	DocumentOther    DocumentCategory = "other"
)

var validDocumentCategories = map[DocumentCategory]bool{DocumentDrawing: true, DocumentContract: true, DocumentOther: true}

var allowedDocumentTypes = map[string]string{
	"application/pdf": ".pdf",
	"image/jpeg":      ".jpg",
	"image/png":       ".png",
	"image/webp":      ".webp",
}

type DocumentInput struct {
	Title         string
	Category      DocumentCategory
	Note          string
	GroupID       int64
	ClientVisible bool
	ContentType   string
	Trades        []string

	RevisionTrades []string
	AffectsCrews   bool
}

type CaseDocument struct {
	ID            int64             `json:"id"`
	CaseID        int64             `json:"caseId"`
	GroupID       int64             `json:"groupId"`
	Title         string            `json:"title"`
	Category      DocumentCategory  `json:"category"`
	Version       int64             `json:"version"`
	ContentType   string            `json:"contentType"`
	Size          int64             `json:"size"`
	Note          string            `json:"note"`
	ClientVisible bool              `json:"clientVisible"`
	CreatedAt     time.Time         `json:"createdAt"`
	Latest        bool              `json:"latest"`
	Approval      *DocumentApproval `json:"approval"`
	Trades        []string          `json:"trades,omitempty"`

	NeedsCrewCheck   bool              `json:"needsCrewCheck,omitempty"`
	RevisionTrades   []string          `json:"revisionTrades,omitempty"`
	PreviousApproval *PreviousApproval `json:"previousApproval,omitempty"`
	Preview          string            `json:"preview,omitempty"`
	Page             int               `json:"page,omitempty"`
	Pages            int               `json:"pages,omitempty"`

	fileName      string
	planFile      string
	pinsUnchecked bool
}

func (d CaseDocument) FileName() string {
	return d.fileName
}

func DocumentExtension(contentType string) string {
	return allowedDocumentTypes[contentType]
}

func (input DocumentInput) normalized() (DocumentInput, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.Note = strings.TrimSpace(input.Note)
	if input.Category == "" {
		input.Category = DocumentDrawing
	}
	if !validDocumentCategories[input.Category] {
		return input, fmt.Errorf("%w: unknown document category", ErrInvalid)
	}
	if _, ok := allowedDocumentTypes[input.ContentType]; !ok {
		return input, fmt.Errorf("%w: unsupported document type", ErrInvalid)
	}
	if input.GroupID == 0 && input.Title == "" {
		return input, fmt.Errorf("%w: document title is required", ErrInvalid)
	}
	if len([]rune(input.Title)) > 100 || len([]rune(input.Note)) > 500 {
		return input, fmt.Errorf("%w: document text is too long", ErrInvalid)
	}
	input.Trades = normalizedTrades(input.Trades)
	input.RevisionTrades = normalizedTrades(input.RevisionTrades)
	if err := checkTradeLimits(input.RevisionTrades); err != nil {
		return input, err
	}
	return input, checkDocumentTrades(input.Category, input.Trades)
}

var documentColumns = `id, case_id, group_id, title, category, version, file_name, content_type, size_bytes, note, client_visible, created_at, trades, needs_crew_check, revision_trades, plan_file, plan_page, plan_pages, pins_unchecked,
	version = (SELECT MAX(version) FROM case_documents latest WHERE latest.group_id = case_documents.group_id),
	document_approvals.requested_at, document_approvals.confirmed_at, COALESCE(document_approvals.confirmed_by, ''),
	document_approvals.last_reminded_at, COALESCE(document_approvals.remind_count, 0), ` + signedExpr(SignDrawing, "case_documents") + `,
	COALESCE((SELECT l.token FROM share_links l WHERE l.kind = '` + string(ShareDrawingApproval) + `' AND l.target_id = case_documents.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), ''),
	(SELECT l.sent_at FROM share_links l WHERE l.kind = '` + string(ShareDrawingApproval) + `' AND l.target_id = case_documents.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1)`

const documentFrom = ` FROM case_documents LEFT JOIN document_approvals ON document_approvals.document_id = case_documents.id`

func scanDocument(row interface{ Scan(...any) error }) (CaseDocument, error) {
	var document CaseDocument
	var createdAt, trades, revisionTrades string
	var requestedAt, confirmedAt, remindedAt, sentAt sql.NullString
	var approval DocumentApproval
	err := row.Scan(&document.ID, &document.CaseID, &document.GroupID, &document.Title, &document.Category, &document.Version,
		&document.fileName, &document.ContentType, &document.Size, &document.Note, &document.ClientVisible, &createdAt, &trades, &document.NeedsCrewCheck, &revisionTrades, &document.planFile, &document.Page, &document.Pages, &document.pinsUnchecked, &document.Latest,
		&requestedAt, &confirmedAt, &approval.ConfirmedBy, &remindedAt, &approval.RemindCount, &approval.Signed, &approval.ShareToken, &sentAt)
	if err != nil {
		return CaseDocument{}, err
	}
	document.CreatedAt = mustParseTime(createdAt)
	document.Preview = document.planImage()
	document.Trades = splitLines(trades)
	document.RevisionTrades = splitLines(revisionTrades)
	if requestedAt.Valid {
		approval.RequestedAt = mustParseTime(requestedAt.String)
		approval.ConfirmedAt = parseTime(confirmedAt)
		approval.LastRemindedAt = parseTime(remindedAt)
		approval.SentAt = parseTime(sentAt)
		document.Approval = &approval
	}
	return document, nil
}

func (s *Store) queryDocuments(ctx context.Context, where string, args ...any) ([]CaseDocument, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+documentColumns+documentFrom+` WHERE `+where+` ORDER BY category, title, group_id, version DESC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list documents: %w", err)
	}
	defer func() { _ = rows.Close() }()
	documents := []CaseDocument{}
	for rows.Next() {
		document, err := scanDocument(rows)
		if err != nil {
			return nil, fmt.Errorf("scan document: %w", err)
		}
		documents = append(documents, document)
	}
	return documents, rows.Err()
}

func (s *Store) ListDocuments(ctx context.Context, caseID int64) ([]CaseDocument, error) {
	return listOfCase(ctx, s, caseID, s.listDocuments)
}

func (s *Store) listDocuments(ctx context.Context, scope caseScope) (byCase[CaseDocument], error) {
	where, args := scope.filter("case_id")
	documents, err := s.queryDocuments(ctx, where, args...)
	return groupByCase(documents, func(document CaseDocument) int64 { return document.CaseID }), err
}

func (s *Store) ListClientDocuments(ctx context.Context, caseID int64) ([]CaseDocument, error) {
	documents, err := s.queryDocuments(ctx, `case_id = ?`, caseID)
	if err != nil {
		return nil, err
	}
	visible := []CaseDocument{}
	for _, document := range documents {
		if document.Latest && document.ClientVisible {
			shown := document.ForClient()
			shown.PreviousApproval = previousApproval(documents, document)
			if shown.PreviousApproval != nil {
				shown.PreviousApproval.ShareToken = ""
			}
			visible = append(visible, shown)
		}
	}
	return visible, nil
}

func (s *Store) ListLatestDrawings(ctx context.Context, caseID int64) ([]CaseDocument, error) {
	documents, err := s.queryDocuments(ctx, `case_id = ? AND category = ?`, caseID, DocumentDrawing)
	if err != nil {
		return nil, err
	}
	latest := []CaseDocument{}
	for _, document := range documents {
		if document.Latest {
			latest = append(latest, document.forCrew())
		}
	}
	return latest, nil
}

func (s *Store) GetDocument(ctx context.Context, id int64) (CaseDocument, error) {
	document, err := scanDocument(s.db.QueryRowContext(ctx, `SELECT `+documentColumns+documentFrom+` WHERE id = ?`, id))
	if err != nil {
		return CaseDocument{}, notFoundIfNoRows(err)
	}
	return document, nil
}

func (s *Store) LatestDocument(ctx context.Context, groupID int64) (CaseDocument, error) {
	document, err := scanDocument(s.db.QueryRowContext(ctx,
		`SELECT `+documentColumns+documentFrom+` WHERE group_id = ? ORDER BY version DESC LIMIT 1`, groupID))
	if err != nil {
		return CaseDocument{}, notFoundIfNoRows(err)
	}
	return document, nil
}

func (s *Store) SaveDocument(ctx context.Context, caseID int64, input DocumentInput, data io.Reader) (CaseDocument, error) {
	input, err := input.normalized()
	if err != nil {
		return CaseDocument{}, err
	}
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return CaseDocument{}, err
	}
	content, err := io.ReadAll(io.LimitReader(data, MaxDocumentBytes+1))
	if err != nil {
		return CaseDocument{}, fmt.Errorf("read document: %w", err)
	}
	if len(content) > MaxDocumentBytes {
		return CaseDocument{}, fmt.Errorf("%w: document is larger than 20 MB", ErrInvalid)
	}
	if err := checkDocumentContent(input.ContentType, content); err != nil {
		return CaseDocument{}, err
	}
	token, err := randomToken()
	if err != nil {
		return CaseDocument{}, err
	}
	fileName := "doc-" + token + allowedDocumentTypes[input.ContentType]
	if err := s.photos.Put(ctx, fileName, input.ContentType, content); err != nil {
		return CaseDocument{}, fmt.Errorf("store document: %w", err)
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		groupID, title, category, version := input.GroupID, input.Title, input.Category, int64(1)
		trades := strings.Join(input.Trades, crewListSeparator)
		needsCheck, revisionTrades := false, ""
		if groupID != 0 {
			err := tx.QueryRowContext(ctx,
				`SELECT title, category, trades, version + 1 FROM case_documents WHERE group_id = ? AND case_id = ? ORDER BY version DESC LIMIT 1 FOR UPDATE`,
				groupID, caseID).Scan(&title, &category, &trades, &version)
			if errors.Is(err, sql.ErrNoRows) {
				return fmt.Errorf("%w: document group does not belong to this case", ErrInvalid)
			}
			if err != nil {
				return fmt.Errorf("find document group: %w", err)
			}
			if category == DocumentDrawing {
				if err := holdCrewPins(ctx, tx, caseID, groupID); err != nil {
					return err
				}
				if err := keepPinsOfVersion(ctx, tx, planDrawing{caseID: caseID, groupID: groupID}, version-1); err != nil {
					return err
				}
			}
			if category == DocumentDrawing && input.AffectsCrews {
				needsCheck, revisionTrades = true, strings.Join(input.RevisionTrades, crewListSeparator)
				if trades, err = tagsWithRevision(trades, input.RevisionTrades); err != nil {
					return err
				}
				if _, err := tx.ExecContext(ctx, `UPDATE case_documents SET trades = ? WHERE group_id = ?`, trades, groupID); err != nil {
					return fmt.Errorf("add revision trades to document: %w", err)
				}
			}
		}
		now := s.timestamp()
		err := tx.QueryRowContext(ctx,
			`INSERT INTO case_documents (case_id, group_id, title, category, version, file_name, content_type, size_bytes, note, client_visible, created_at, trades, needs_crew_check, revision_trades, pins_unchecked)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, EXISTS (SELECT 1 FROM plan_pins WHERE drawing_group_id = ?)) RETURNING id`,
			caseID, groupID, title, category, version, fileName, input.ContentType, len(content), input.Note, input.ClientVisible, now, trades, needsCheck, revisionTrades, groupID).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert document: %w", err)
		}
		if groupID == 0 {
			if _, err := tx.ExecContext(ctx, `UPDATE case_documents SET group_id = id WHERE id = ?`, id); err != nil {
				return fmt.Errorf("set document group: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		_ = s.photos.Delete(ctx, fileName)
		return CaseDocument{}, err
	}
	return s.GetDocument(ctx, id)
}

func (s *Store) OpenDocument(ctx context.Context, document CaseDocument) (io.ReadCloser, int64, error) {
	reader, size, err := s.openServableBlob(ctx, document.fileName)
	if errors.Is(err, blob.ErrNotFound) {
		return nil, 0, ErrNotFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("open document: %w", err)
	}
	return reader, size, nil
}

func (s *Store) DeleteDocument(ctx context.Context, id int64) error {
	var fileName, planFile string
	err := s.inTx(ctx, func(tx *Tx) error {
		var groupID int64
		var confirmed, viewed bool
		err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM document_approvals WHERE document_id = case_documents.id AND confirmed_at IS NOT NULL),
			   EXISTS (SELECT 1 FROM crew_drawing_views WHERE document_id = case_documents.id)
			 FROM case_documents WHERE id = ? FOR UPDATE`, id).
			Scan(&confirmed, &viewed)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if confirmed {
			return fmt.Errorf("%w: a client-confirmed document version cannot be deleted", ErrWrongState)
		}
		if viewed {
			return fmt.Errorf("%w: a crew has confirmed this drawing version", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM document_approvals WHERE document_id = ?`, id); err != nil {
			return fmt.Errorf("delete document approval: %w", err)
		}
		if err := revokeShareLinks(ctx, tx, ShareDrawingApproval, id, s.timestamp()); err != nil {
			return err
		}
		if err := tx.QueryRowContext(ctx, `DELETE FROM case_documents WHERE id = ? RETURNING file_name, plan_file, group_id`, id).Scan(&fileName, &planFile, &groupID); err != nil {
			return fmt.Errorf("delete document: %w", err)
		}
		return deletePinsOfRemovedDrawing(ctx, tx, groupID)
	})
	if err != nil {
		return err
	}
	files := withThumbs([]string{fileName})
	if planFile != "" {
		files = append(files, planFile)
	}
	for _, file := range files {
		if err := s.photos.Delete(ctx, file); err != nil {
			return fmt.Errorf("delete document file: %w", err)
		}
	}
	return nil
}
