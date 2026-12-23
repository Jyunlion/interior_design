package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/drawingreview"
)

const (
	maxReviewFocusRunes = 200
	redactedText        = "〇〇"
)

type DrawingReviewInput struct {
	Focus string `json:"focus"`
}

type DrawingReviewTodosInput struct {
	ItemIDs []int64 `json:"itemIds"`
}

type DrawingReview struct {
	DocumentID int64               `json:"documentId"`
	Focus      string              `json:"focus"`
	Summary    string              `json:"summary"`
	CreatedAt  time.Time           `json:"createdAt"`
	Items      []DrawingReviewItem `json:"items"`
}

type DrawingReviewItem struct {
	ID     int64  `json:"id"`
	TodoID *int64 `json:"todoId"`
	drawingreview.Item
}

var reviewTodoPrefix = map[drawingreview.Audience]string{
	drawingreview.AudienceClient: "問業主：",
	drawingreview.AudienceCrew:   "問師傅：",
	drawingreview.AudienceSelf:   "檢查圖面：",
}

var intakeHouseLabels = map[IntakeHouseType]string{
	IntakeHouseNew:    "新成屋",
	IntakeHouseResale: "中古屋",
	IntakeHouseOld:    "老屋",
}

var (
	phonePattern  = regexp.MustCompile(`(?:\+886[-\s]?|0)\d(?:[-\s]?\d){7,9}`)
	budgetPattern = regexp.MustCompile(`(?m)^.*預算.*$\n?`)
)

func (s *Store) DrawingReviewRequest(ctx context.Context, documentID int64, input DrawingReviewInput) (drawingreview.Request, error) {
	focus := strings.TrimSpace(input.Focus)
	if utf8.RuneCountInString(focus) > maxReviewFocusRunes {
		return drawingreview.Request{}, fmt.Errorf("%w: review focus is too long", ErrInvalid)
	}
	document, err := s.GetDocument(ctx, documentID)
	if err != nil {
		return drawingreview.Request{}, err
	}
	if document.Category != DocumentDrawing {
		return drawingreview.Request{}, fmt.Errorf("%w: only drawings can be reviewed", ErrInvalid)
	}
	if !document.Latest {
		return drawingreview.Request{}, fmt.Errorf("%w: only the latest drawing version can be reviewed", ErrWrongState)
	}
	request, err := s.reviewCaseContext(ctx, document, focus)
	if err != nil {
		return drawingreview.Request{}, err
	}
	reader, _, err := s.OpenDocument(ctx, document)
	if err != nil {
		return drawingreview.Request{}, err
	}
	defer func() { _ = reader.Close() }()
	data, err := io.ReadAll(io.LimitReader(reader, MaxDocumentBytes))
	if err != nil {
		return drawingreview.Request{}, fmt.Errorf("read drawing: %w", err)
	}
	request.MediaType, request.Data, err = prepareReviewFile(document.ContentType, data)
	return request, err
}

func (s *Store) reviewCaseContext(ctx context.Context, document CaseDocument, focus string) (drawingreview.Request, error) {
	c, err := s.GetCase(ctx, document.CaseID)
	if err != nil {
		return drawingreview.Request{}, err
	}
	intake, err := s.caseIntake(ctx, c.ID)
	if err != nil {
		return drawingreview.Request{}, err
	}
	quoted, err := s.reviewQuoteItems(ctx, c.ID)
	if err != nil {
		return drawingreview.Request{}, err
	}
	clientItems, err := s.ListClientItems(ctx, c.ID)
	if err != nil {
		return drawingreview.Request{}, err
	}
	measurements, err := s.ListMeasurements(ctx, c.ID)
	if err != nil {
		return drawingreview.Request{}, err
	}
	hide := personalDataFilter(c.ClientName, c.Address, c.ClientPhone, c.Name, intake.ContactName, intake.Address, intake.Phone, intake.Label)
	request := drawingreview.Request{
		Title:     hide(document.Title),
		Note:      hide(document.Note),
		Focus:     hide(focus),
		AreaPing:  c.AreaPing,
		HouseType: intakeHouseLabels[intake.HouseType],
		Needs:     hide(intake.Spaces),
		CaseNotes: hide(budgetPattern.ReplaceAllString(c.Notes, "")),
	}
	for _, item := range quoted {
		item.Name, item.BrandModel, item.Note = hide(item.Name), hide(item.BrandModel), hide(item.Note)
		request.QuoteItems = append(request.QuoteItems, item)
	}
	for _, item := range clientItems {
		request.ClientItems = append(request.ClientItems, hide(strings.Join(strings.Fields(item.Name+" "+item.SpecNote+" "+item.SizeText()), " ")))
	}
	for _, m := range measurements {
		request.Measurements = append(request.Measurements, drawingreview.Measurement{Name: hide(m.Name), LengthCm: m.LengthCm, WidthCm: m.WidthCm, HeightCm: m.HeightCm, Note: hide(m.Note)})
	}
	return request, nil
}

func personalDataFilter(values ...string) func(string) string {
	pairs := []string{}
	for _, value := range values {
		if value = strings.TrimSpace(value); utf8.RuneCountInString(value) >= 2 {
			pairs = append(pairs, value, redactedText)
		}
	}
	replacer := strings.NewReplacer(pairs...)
	return func(text string) string {
		return strings.TrimSpace(phonePattern.ReplaceAllString(replacer.Replace(text), redactedText))
	}
}

func (s *Store) caseIntake(ctx context.Context, caseID int64) (ClientIntake, error) {
	intake, err := scanClientIntake(s.db.QueryRowContext(ctx,
		`SELECT `+clientIntakeColumns+` FROM client_intakes WHERE case_id = ? ORDER BY id DESC LIMIT 1`, caseID))
	if errors.Is(err, sql.ErrNoRows) {
		return ClientIntake{}, nil
	}
	if err != nil {
		return ClientIntake{}, fmt.Errorf("load case intake: %w", err)
	}
	return intake, nil
}

func (s *Store) reviewQuoteItems(ctx context.Context, caseID int64) ([]drawingreview.QuoteItem, error) {
	quotes, err := s.ListQuotes(ctx, caseID)
	if err != nil {
		return nil, err
	}
	var source *Quote
	for i := range quotes {
		if source == nil || (quotes[i].Status == QuoteConfirmed && source.Status != QuoteConfirmed) ||
			(quotes[i].Version > source.Version && (quotes[i].Status == QuoteConfirmed) == (source.Status == QuoteConfirmed)) {
			source = &quotes[i]
		}
	}
	items := []drawingreview.QuoteItem{}
	if source != nil {
		items = appendReviewItems(items, source.Items, "")
	}
	orders, err := s.ListChangeOrders(ctx, caseID)
	if err != nil {
		return nil, err
	}
	for _, order := range orders {
		if order.Status == ChangeOrderApproved {
			items = appendReviewItems(items, order.Items, "變更單")
		}
	}
	return items, nil
}

func appendReviewItems(items []drawingreview.QuoteItem, views []LineItemView, origin string) []drawingreview.QuoteItem {
	for _, view := range views {
		note := view.Note
		if origin != "" {
			note = strings.TrimSpace(origin + " " + note)
			if view.UnitPrice < 0 {
				note = strings.TrimSpace(origin + "減項 " + view.Note)
			}
		}
		items = append(items, drawingreview.QuoteItem{
			Trade:      view.Trade,
			Name:       view.Name,
			Quantity:   strconv.FormatFloat(float64(view.QuantityMilli)/1000, 'f', -1, 64) + " " + view.Unit,
			BrandModel: view.BrandModel,
			Note:       note,
		})
	}
	return items
}

func (s *Store) SaveDrawingReview(ctx context.Context, documentID int64, focus, model string, review drawingreview.Review) (DrawingReview, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		if err := tx.QueryRowContext(ctx, `SELECT case_id FROM case_documents WHERE id = ? FOR UPDATE`, documentID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM drawing_reviews WHERE document_id = ?`, documentID); err != nil {
			return fmt.Errorf("replace drawing review: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO drawing_reviews (document_id, case_id, model, focus, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
			documentID, caseID, model, strings.TrimSpace(focus), review.Summary, s.timestamp()); err != nil {
			return fmt.Errorf("insert drawing review: %w", err)
		}
		for i, item := range review.Items {
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO drawing_review_items (document_id, position, audience, kind, area, title, reason) VALUES (?, ?, ?, ?, ?, ?, ?)`,
				documentID, i, item.Audience, item.Kind, item.Area, item.Title, item.Reason); err != nil {
				return fmt.Errorf("insert drawing review item: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return DrawingReview{}, err
	}
	return s.getDrawingReview(ctx, documentID)
}

func (s *Store) ListDrawingReviews(ctx context.Context, caseID int64) ([]DrawingReview, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	return s.queryDrawingReviews(ctx, `r.case_id = ?`, caseID)
}

func (s *Store) getDrawingReview(ctx context.Context, documentID int64) (DrawingReview, error) {
	reviews, err := s.queryDrawingReviews(ctx, `r.document_id = ?`, documentID)
	if err != nil {
		return DrawingReview{}, err
	}
	if len(reviews) == 0 {
		return DrawingReview{}, ErrNotFound
	}
	return reviews[0], nil
}

func (s *Store) queryDrawingReviews(ctx context.Context, where string, args ...any) ([]DrawingReview, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT r.document_id, r.focus, r.summary, r.created_at, i.id, i.todo_id, i.audience, i.kind, i.area, i.title, i.reason
		 FROM drawing_reviews r LEFT JOIN drawing_review_items i ON i.document_id = r.document_id
		 WHERE `+where+` ORDER BY r.document_id, i.position`, args...)
	if err != nil {
		return nil, fmt.Errorf("list drawing reviews: %w", err)
	}
	defer func() { _ = rows.Close() }()
	reviews := []DrawingReview{}
	for rows.Next() {
		review := DrawingReview{Items: []DrawingReviewItem{}}
		var createdAt string
		var itemID, todoID sql.NullInt64
		var audience, kind, area, title, reason sql.NullString
		if err := rows.Scan(&review.DocumentID, &review.Focus, &review.Summary, &createdAt, &itemID, &todoID, &audience, &kind, &area, &title, &reason); err != nil {
			return nil, fmt.Errorf("scan drawing review: %w", err)
		}
		if len(reviews) == 0 || reviews[len(reviews)-1].DocumentID != review.DocumentID {
			review.CreatedAt = mustParseTime(createdAt)
			reviews = append(reviews, review)
		}
		if !itemID.Valid {
			continue
		}
		item := DrawingReviewItem{ID: itemID.Int64, Item: drawingreview.Item{
			Audience: drawingreview.Audience(audience.String), Kind: drawingreview.Kind(kind.String), Area: area.String, Title: title.String, Reason: reason.String,
		}}
		if todoID.Valid {
			item.TodoID = &todoID.Int64
		}
		current := &reviews[len(reviews)-1]
		current.Items = append(current.Items, item)
	}
	return reviews, rows.Err()
}

func (s *Store) AddDrawingReviewTodos(ctx context.Context, documentID int64, input DrawingReviewTodosInput) (DrawingReview, error) {
	if len(input.ItemIDs) == 0 {
		return DrawingReview{}, fmt.Errorf("%w: choose review items to add", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		if err := tx.QueryRowContext(ctx, `SELECT case_id FROM drawing_reviews WHERE document_id = ? FOR UPDATE`, documentID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		for _, itemID := range input.ItemIDs {
			if err := s.addReviewItemTodo(ctx, tx, caseID, documentID, itemID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return DrawingReview{}, err
	}
	return s.getDrawingReview(ctx, documentID)
}

func (s *Store) addReviewItemTodo(ctx context.Context, tx *Tx, caseID, documentID, itemID int64) error {
	var audience drawingreview.Audience
	var area, title string
	var existing sql.NullInt64
	err := tx.QueryRowContext(ctx, `SELECT audience, area, title, todo_id FROM drawing_review_items WHERE id = ? AND document_id = ?`, itemID, documentID).
		Scan(&audience, &area, &title, &existing)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if existing.Valid {
		return nil
	}
	if area != "" && !strings.Contains(title, area) {
		title = area + "，" + title
	}
	var todoID int64
	err = tx.QueryRowContext(ctx, `INSERT INTO case_todos (case_id, title, due_on, for_client, created_at) VALUES (?, ?, '', false, ?) RETURNING id`,
		caseID, reviewTodoPrefix[audience]+title, s.timestamp()).Scan(&todoID)
	if err != nil {
		return fmt.Errorf("insert todo: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE drawing_review_items SET todo_id = ? WHERE id = ?`, todoID, itemID); err != nil {
		return fmt.Errorf("link review item to todo: %w", err)
	}
	return nil
}
