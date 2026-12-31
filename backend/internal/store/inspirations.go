package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
)

const (
	MaxInspirations             = 1000
	MaxInspirationBatch         = 60
	maxInspirationPicks         = 30
	maxInspirationNoteRunes     = 300
	maxInspirationSourceRunes   = 100
	maxUnsavedInspirationPhotos = 200
)

var InspirationRooms = []string{"living", "dining", "kitchen", "master", "second", "kids", "study", "bath", "entry", "balcony", "detail"}

type InspirationInput struct {
	Room      string   `json:"room"`
	Styles    []string `json:"styles"`
	Note      string   `json:"note"`
	Source    string   `json:"source"`
	Favourite bool     `json:"favourite"`
}

type InspirationBatchInput struct {
	PhotoIDs []int64  `json:"photoIds"`
	Room     string   `json:"room"`
	Styles   []string `json:"styles"`
	Note     string   `json:"note"`
	Source   string   `json:"source"`
}

type InspirationTagsInput struct {
	IDs    []int64  `json:"ids"`
	Room   string   `json:"room"`
	Styles []string `json:"styles"`
}

type InspirationFromPhotoInput struct {
	Room string `json:"room"`
}

type InspirationPicksInput struct {
	IDs []int64 `json:"ids"`
}

type Inspiration struct {
	ID int64 `json:"id"`
	InspirationInput
	CreatedAt       time.Time `json:"createdAt"`
	SourceCaseID    int64     `json:"sourceCaseId,omitempty"`
	SourceCaseName  string    `json:"sourceCaseName,omitempty"`
	WithoutConsent  bool      `json:"withoutConsent"`
	ProposedCases   int       `json:"proposedCases"`
	LikedByCases    int       `json:"likedByCases"`
	DislikedByCases int       `json:"dislikedByCases"`
}

type InspirationBatchResult struct {
	Added     int `json:"added"`
	Duplicate int `json:"duplicate"`
}

type SavedInspiration struct {
	ID      int64 `json:"id"`
	Created bool  `json:"created"`
}

type CaseInspirationPhoto struct {
	PhotoID       int64 `json:"photoId"`
	InspirationID int64 `json:"inspirationId"`
	Liked         bool  `json:"liked"`
	Disliked      bool  `json:"disliked"`
}

func checkedInspirationTags(room string, styles []string) ([]string, error) {
	if room != "" && !slices.Contains(InspirationRooms, room) {
		return nil, fmt.Errorf("%w: unknown inspiration room", ErrInvalid)
	}
	if !distinctChoices(styles, IntakeStyleOptions) {
		return nil, fmt.Errorf("%w: unknown inspiration style", ErrInvalid)
	}
	if styles == nil {
		styles = []string{}
	}
	return styles, nil
}

func (input InspirationInput) normalized() (InspirationInput, error) {
	input.Note, input.Source = strings.TrimSpace(input.Note), strings.TrimSpace(input.Source)
	if tooLong(input.Note, maxInspirationNoteRunes) || tooLong(input.Source, maxInspirationSourceRunes) {
		return input, fmt.Errorf("%w: inspiration text is too long", ErrInvalid)
	}
	styles, err := checkedInspirationTags(input.Room, input.Styles)
	input.Styles = styles
	return input, err
}

const inspirationColumns = `i.id, i.room, i.styles, i.note, i.source, i.favourite, i.created_at, COALESCE(c.id, 0), COALESCE(c.name, ''),
	EXISTS (SELECT 1 FROM client_feedback f WHERE f.case_id = i.source_case_id AND NOT f.consent_photos),
	COALESCE(used.proposed, 0), COALESCE(used.liked, 0), COALESCE(used.disliked, 0)`

const inspirationUse = `SELECT ph.inspiration_id, COUNT(DISTINCT p.case_id) AS proposed,
	COUNT(DISTINCT p.case_id) FILTER (WHERE item.reaction = '` + ProposalLiked + `') AS liked,
	COUNT(DISTINCT p.case_id) FILTER (WHERE item.reaction = '` + ProposalDisliked + `') AS disliked
	FROM photos ph JOIN design_proposal_items item ON item.photo_id = ph.id JOIN design_proposal_sections s ON s.id = item.section_id
	JOIN design_proposal_options o ON o.id = s.option_id JOIN design_proposals p ON p.id = o.proposal_id
	WHERE ph.inspiration_id IS NOT NULL AND p.sent_at IS NOT NULL GROUP BY ph.inspiration_id`

func queryInspirations(ctx context.Context, q queryer, where string, args ...any) ([]Inspiration, error) {
	inspirations := []Inspiration{}
	err := eachRow(ctx, q, "inspirations",
		`SELECT `+inspirationColumns+` FROM inspirations i LEFT JOIN cases c ON c.id = i.source_case_id
		 LEFT JOIN (`+inspirationUse+`) used ON used.inspiration_id = i.id
		 WHERE i.saved_at IS NOT NULL AND `+where+` ORDER BY i.favourite DESC, i.saved_at DESC, i.id DESC`, args,
		func(row rowScanner) error {
			var inspiration Inspiration
			var styles []byte
			var createdAt string
			if err := row.Scan(&inspiration.ID, &inspiration.Room, &styles, &inspiration.Note, &inspiration.Source, &inspiration.Favourite, &createdAt,
				&inspiration.SourceCaseID, &inspiration.SourceCaseName, &inspiration.WithoutConsent,
				&inspiration.ProposedCases, &inspiration.LikedByCases, &inspiration.DislikedByCases); err != nil {
				return err
			}
			if err := json.Unmarshal(styles, &inspiration.Styles); err != nil {
				return fmt.Errorf("decode inspiration styles: %w", err)
			}
			inspiration.CreatedAt = mustParseTime(createdAt)
			inspirations = append(inspirations, inspiration)
			return nil
		})
	return inspirations, err
}

func (s *Store) ListInspirations(ctx context.Context) ([]Inspiration, error) {
	return queryInspirations(ctx, s.db, `TRUE`)
}

func (s *Store) getInspiration(ctx context.Context, id int64) (Inspiration, error) {
	inspirations, err := queryInspirations(ctx, s.db, `i.id = ?`, id)
	if err != nil {
		return Inspiration{}, err
	}
	if len(inspirations) == 0 {
		return Inspiration{}, ErrNotFound
	}
	return inspirations[0], nil
}

func (s *Store) UpdateInspiration(ctx context.Context, id int64, input InspirationInput) (Inspiration, error) {
	input, err := input.normalized()
	if err != nil {
		return Inspiration{}, err
	}
	styles, err := json.Marshal(input.Styles)
	if err != nil {
		return Inspiration{}, fmt.Errorf("encode inspiration styles: %w", err)
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE inspirations SET room = ?, styles = ?, note = ?, source = ?, favourite = ?, updated_at = ? WHERE id = ? AND saved_at IS NOT NULL`,
		input.Room, string(styles), input.Note, input.Source, input.Favourite, s.timestamp(), id)
	if err != nil {
		return Inspiration{}, fmt.Errorf("update inspiration: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return Inspiration{}, ErrNotFound
	}
	return s.getInspiration(ctx, id)
}

func (s *Store) DeleteInspiration(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var fileName string
		if err := tx.QueryRowContext(ctx, `DELETE FROM inspirations WHERE id = ? AND saved_at IS NOT NULL RETURNING file_name`, id).Scan(&fileName); err != nil {
			return notFoundIfNoRows(err)
		}
		tx.discardFiles(withThumbs([]string{fileName}))
		return nil
	})
}

func addInspirationTags(ctx context.Context, tx *Tx, ids []int64, room string, styles []string, onlyBlank bool, now string) (int64, error) {
	encoded, err := json.Marshal(styles)
	if err != nil {
		return 0, fmt.Errorf("encode inspiration styles: %w", err)
	}
	result, err := tx.ExecContext(ctx,
		`UPDATE inspirations SET room = CASE WHEN CAST(? AS TEXT) = '' OR (? AND room <> '') THEN room ELSE ? END,
		   styles = CASE WHEN ? AND styles <> '[]' THEN styles ELSE (SELECT COALESCE(jsonb_agg(DISTINCT style), '[]') FROM jsonb_array_elements_text(styles || CAST(? AS JSONB)) style) END,
		   updated_at = ?
		 WHERE id = ANY(?) AND saved_at IS NOT NULL`,
		room, onlyBlank, room, onlyBlank, string(encoded), now, nonNilIDs(ids))
	if err != nil {
		return 0, fmt.Errorf("tag inspirations: %w", err)
	}
	return result.RowsAffected()
}

func (s *Store) TagInspirations(ctx context.Context, input InspirationTagsInput) ([]Inspiration, error) {
	styles, err := checkedInspirationTags(input.Room, input.Styles)
	if err != nil {
		return nil, err
	}
	if len(input.IDs) == 0 || (input.Room == "" && len(styles) == 0) {
		return nil, fmt.Errorf("%w: pick photos and a tag", ErrInvalid)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		tagged, err := addInspirationTags(ctx, tx, input.IDs, input.Room, styles, false, s.timestamp())
		if err == nil && tagged == 0 {
			return ErrNotFound
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.ListInspirations(ctx)
}

func (s *Store) ListCaseInspirations(ctx context.Context, caseID int64) ([]CaseInspirationPhoto, error) {
	photos := []CaseInspirationPhoto{}
	err := eachRow(ctx, s.db, "inspirations of a case",
		`SELECT ph.id, ph.inspiration_id, COALESCE(bool_or(item.reaction = '`+ProposalLiked+`'), false), COALESCE(bool_or(item.reaction = '`+ProposalDisliked+`'), false)
		 FROM photos ph LEFT JOIN design_proposal_items item ON item.photo_id = ph.id
		 WHERE ph.case_id = ? AND ph.inspiration_id IS NOT NULL GROUP BY ph.id ORDER BY ph.id`, []any{caseID},
		func(row rowScanner) error {
			var photo CaseInspirationPhoto
			err := row.Scan(&photo.PhotoID, &photo.InspirationID, &photo.Liked, &photo.Disliked)
			photos = append(photos, photo)
			return err
		})
	return photos, err
}

func (s *Store) ProposalItemsFromInspirations(ctx context.Context, caseID int64, input InspirationPicksInput) ([]ProposalItemInput, error) {
	if len(input.IDs) == 0 || len(input.IDs) > maxInspirationPicks {
		return nil, fmt.Errorf("%w: pick 1 to 30 inspirations", ErrInvalid)
	}
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	placed, err := s.proposalPhotosOfInspirations(ctx, caseID, input.IDs)
	if err != nil {
		return nil, err
	}
	sources, err := photoSources(ctx, s.db, `SELECT id, file_name, content_type FROM inspirations WHERE id = ANY(?) AND saved_at IS NOT NULL`, input.IDs)
	if err != nil {
		return nil, err
	}
	sources = slices.DeleteFunc(sources, func(source photoCopy) bool { return placed[source.sourceID] != 0 })
	copies, err := s.copyPhotoFiles(ctx, sources)
	if err != nil {
		return nil, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		photoIDs, err := insertCasePhotoCopies(ctx, tx, caseID, copies, s.timestamp())
		if err != nil {
			return err
		}
		for i, copied := range copies {
			placed[copied.sourceID] = photoIDs[i]
			if err := linkInspirationPhoto(ctx, tx, photoIDs[i], copied.sourceID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		s.deleteBlobs(ctx, copiedFileNames(copies))
		return nil, err
	}
	items := []ProposalItemInput{}
	for _, id := range input.IDs {
		if photoID := placed[id]; photoID != 0 {
			items = append(items, ProposalItemInput{PhotoID: photoID})
			delete(placed, id)
		}
	}
	if len(items) == 0 {
		return nil, ErrNotFound
	}
	return items, nil
}

func (s *Store) proposalPhotosOfInspirations(ctx context.Context, caseID int64, ids []int64) (map[int64]int64, error) {
	placed := map[int64]int64{}
	err := eachRow(ctx, s.db, "inspirations already in a proposal",
		`SELECT ph.inspiration_id, MAX(ph.id) FROM photos ph
		 WHERE ph.case_id = ? AND ph.inspiration_id = ANY(?) AND ph.site_log_id IS NULL AND ph.change_order_id IS NULL AND ph.selection_id IS NULL AND NOT ph.link_upload
		   AND EXISTS (SELECT 1 FROM design_proposal_items item WHERE item.photo_id = ph.id)
		 GROUP BY ph.inspiration_id`, []any{caseID, ids},
		func(row rowScanner) error {
			var inspirationID, photoID int64
			if err := row.Scan(&inspirationID, &photoID); err != nil {
				return err
			}
			placed[inspirationID] = photoID
			return nil
		})
	return placed, err
}

func linkInspirationPhoto(ctx context.Context, tx *Tx, photoID, inspirationID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET inspiration_id = ? WHERE id = ?`, inspirationID, photoID); err != nil {
		return fmt.Errorf("link photo to inspiration: %w", err)
	}
	return nil
}
