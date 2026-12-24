package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxPortfolioWorks        = 40
	maxPortfolioTitleRunes   = 30
	maxPortfolioStoryRunes   = 300
	maxPortfolioSpaceRunes   = 20
	maxPortfolioStyles       = 3
	maxPortfolioAreaPing     = 10000
	portfolioLockKey         = 547
	portfolioTextNamesClient = "%w: portfolio text names the client or the address"
)

type PortfolioItemInput struct {
	Photo  PortfolioPhotoRef  `json:"photo"`
	Before *PortfolioPhotoRef `json:"before"`
	Space  string             `json:"space"`
	Cover  bool               `json:"cover"`

	IsBefore bool `json:"isBefore"`
}

type PortfolioWorkInput struct {
	Title    string               `json:"title"`
	Styles   []string             `json:"styles"`
	AreaPing float64              `json:"areaPing"`
	District string               `json:"district"`
	Story    string               `json:"story"`
	Items    []PortfolioItemInput `json:"items"`

	AgreementDraft *PortfolioAgreementInput `json:"agreementDraft"`
}

type PortfolioWorkCreateInput struct {
	CaseID int64 `json:"caseId"`
	PortfolioWorkInput
}

type PortfolioOrderInput struct {
	WorkIDs []int64 `json:"workIds"`
}

type PortfolioItem struct {
	PhotoID           int64  `json:"photoId"`
	BeforePhotoID     int64  `json:"beforePhotoId,omitempty"`
	Space             string `json:"space"`
	CasePhotoID       int64  `json:"casePhotoId,omitempty"`
	BeforeCasePhotoID int64  `json:"beforeCasePhotoId,omitempty"`
	InspirationID     int64  `json:"inspirationId,omitempty"`
	IsBefore          bool   `json:"isBefore,omitempty"`

	position int
}

type PortfolioWork struct {
	ID           int64            `json:"id"`
	Title        string           `json:"title"`
	Styles       []string         `json:"styles"`
	AreaPing     float64          `json:"areaPing"`
	District     string           `json:"district"`
	Story        string           `json:"story"`
	CaseID       int64            `json:"caseId,omitempty"`
	CaseName     string           `json:"caseName,omitempty"`
	CoverPhotoID int64            `json:"coverPhotoId"`
	Items        []PortfolioItem  `json:"items"`
	Consent      PortfolioConsent `json:"consent"`
	Published    bool             `json:"published"`
	Visible      bool             `json:"visible"`
	UpdatedAt    time.Time        `json:"updatedAt"`

	AgreementDraft *PortfolioAgreementInput `json:"agreementDraft,omitempty"`
}

func (input PortfolioWorkInput) normalized() (PortfolioWorkInput, error) {
	input.Title, input.District, input.Story = strings.TrimSpace(input.Title), strings.TrimSpace(input.District), strings.TrimSpace(input.Story)
	input.Items = slices.Clone(input.Items)
	if input.Styles == nil {
		input.Styles = []string{}
	}
	switch {
	case input.Title == "":
		return input, fmt.Errorf("%w: a portfolio work needs a title", ErrInvalid)
	case tooLong(input.Title, maxPortfolioTitleRunes) || tooLong(input.Story, maxPortfolioStoryRunes):
		return input, fmt.Errorf("%w: portfolio text is too long", ErrInvalid)
	case len(input.Styles) > maxPortfolioStyles || !distinctChoices(input.Styles, IntakeStyleOptions):
		return input, fmt.Errorf("%w: pick up to three styles", ErrInvalid)
	case input.AreaPing < 0 || input.AreaPing > maxPortfolioAreaPing:
		return input, fmt.Errorf("%w: portfolio area is out of range", ErrInvalid)
	case !domain.IsDistrict(input.District):
		return input, fmt.Errorf("%w: a portfolio location stops at the district", ErrInvalid)
	case len(input.Items) == 0:
		return input, fmt.Errorf("%w: a portfolio work needs a photo", ErrInvalid)
	}
	if input.AgreementDraft != nil {
		draft, err := input.AgreementDraft.asDraft()
		if err != nil {
			return input, err
		}
		input.AgreementDraft = &draft
	}
	return input, input.checkItems()
}

func (input PortfolioWorkInput) checkItems() error {
	seen := map[PortfolioPhotoRef]bool{}
	covers := 0
	for index := range input.Items {
		item := &input.Items[index]
		item.Space = strings.TrimSpace(item.Space)
		if tooLong(item.Space, maxPortfolioSpaceRunes) {
			return fmt.Errorf("%w: portfolio text is too long", ErrInvalid)
		}
		if item.IsBefore && (item.Before != nil || item.Cover) {
			return fmt.Errorf("%w: a before photo cannot be a cover or a pair", ErrInvalid)
		}
		if item.Cover {
			covers++
		}
		for _, ref := range item.refs() {
			if !ref.valid() || seen[ref] {
				return fmt.Errorf("%w: a portfolio photo is missing", ErrInvalid)
			}
			seen[ref] = true
		}
	}
	if len(seen) > MaxPortfolioPhotos {
		return fmt.Errorf("%w: too many portfolio photos", ErrInvalid)
	}
	if covers > 1 {
		return fmt.Errorf("%w: pick one portfolio cover", ErrInvalid)
	}
	finished := slices.IndexFunc(input.Items, func(item PortfolioItemInput) bool { return !item.IsBefore })
	if finished < 0 {
		return fmt.Errorf("%w: a portfolio work needs a finished photo", ErrInvalid)
	}
	if covers == 0 {
		input.Items[finished].Cover = true
	}
	return nil
}

func (item PortfolioItemInput) refs() []PortfolioPhotoRef {
	if item.Before == nil {
		return []PortfolioPhotoRef{item.Photo}
	}
	return []PortfolioPhotoRef{item.Photo, *item.Before}
}

func (input PortfolioWorkInput) refs() []PortfolioPhotoRef {
	refs := []PortfolioPhotoRef{}
	for _, item := range input.Items {
		refs = append(refs, item.refs()...)
	}
	return refs
}

func (input PortfolioWorkInput) publicTexts() []string {
	texts := []string{input.Title, input.Story}
	for _, item := range input.Items {
		texts = append(texts, item.Space)
	}
	return texts
}

func (s *Store) checkPortfolioTexts(ctx context.Context, caseID int64, input PortfolioWorkInput) error {
	if caseID == 0 {
		return nil
	}
	var identity domain.ClientIdentity
	err := s.db.QueryRowContext(ctx, `SELECT name, address, client_name, client_phone FROM cases WHERE id = ?`, caseID).
		Scan(&identity.CaseName, &identity.Address, &identity.ClientName, &identity.ClientPhone)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if slices.ContainsFunc(input.publicTexts(), identity.RevealedBy) {
		return fmt.Errorf(portfolioTextNamesClient, ErrInvalid)
	}
	return nil
}

func lockPortfolio(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(?)`, portfolioLockKey); err != nil {
		return fmt.Errorf("lock portfolio: %w", err)
	}
	return nil
}

const portfolioWorkColumns = `w.id, w.title, w.styles, w.area_ping, w.district, w.story, COALESCE(w.source_case_id, 0), COALESCE(c.name, ''),
	w.agreed_by, w.agreed_on, w.agreed_how, w.agreed_at, w.withdrawn_at, ` + feedbackDecidedAt + `, COALESCE(f.consent_photos, FALSE), COALESCE(f.display_name, ''),
	w.published_at IS NOT NULL, w.updated_at, w.agreement_draft, w.agreement_draft_at`

func portfolioWorks(ctx context.Context, q queryer, where string, args ...any) ([]PortfolioWork, error) {
	works := []PortfolioWork{}
	ids := []int64{}
	err := eachRow(ctx, q, "portfolio works",
		`SELECT `+portfolioWorkColumns+` FROM portfolio_works w LEFT JOIN cases c ON c.id = w.source_case_id
		 LEFT JOIN client_feedback f ON f.case_id = w.source_case_id WHERE `+where+` ORDER BY w.position, w.id DESC`, args,
		func(row rowScanner) error {
			work := PortfolioWork{Items: []PortfolioItem{}}
			var records portfolioConsentRecords
			var styles, draft []byte
			var agreedAt, withdrawnAt, feedbackAt, draftedAt sql.NullString
			var updatedAt string
			if err := row.Scan(&work.ID, &work.Title, &styles, &work.AreaPing, &work.District, &work.Story, &work.CaseID, &work.CaseName,
				&records.agreed.AgreedBy, &records.agreed.AgreedOn, &records.agreed.AgreedHow, &agreedAt, &withdrawnAt, &feedbackAt, &records.feedbackYes, &records.feedbackBy,
				&work.Published, &updatedAt, &draft, &draftedAt); err != nil {
				return err
			}
			if err := json.Unmarshal(styles, &work.Styles); err != nil {
				return fmt.Errorf("decode portfolio styles: %w", err)
			}
			records.agreedAt, records.withdrawnAt, records.feedbackAt = parseTime(agreedAt), parseTime(withdrawnAt), parseTime(feedbackAt)
			var decidedAt time.Time
			work.Consent, decidedAt = records.latest()
			if drafted := parseTime(draftedAt); drafted != nil && work.Consent.State != PortfolioAgreed && !drafted.Before(decidedAt) {
				if err := json.Unmarshal(draft, &work.AgreementDraft); err != nil {
					return fmt.Errorf("decode portfolio agreement draft: %w", err)
				}
			}
			work.Visible = work.Published && work.Consent.State == PortfolioAgreed
			work.UpdatedAt = mustParseTime(updatedAt)
			works = append(works, work)
			ids = append(ids, work.ID)
			return nil
		})
	if err != nil {
		return nil, err
	}
	return works, addPortfolioItems(ctx, q, works, ids)
}

func addPortfolioItems(ctx context.Context, q queryer, works []PortfolioWork, ids []int64) error {
	byID := map[int64]*PortfolioWork{}
	for index := range works {
		byID[works[index].ID] = &works[index]
	}
	return eachRow(ctx, q, "portfolio photos",
		`SELECT id, work_id, space, is_before, is_cover, position, COALESCE(source_photo_id, 0), COALESCE(source_inspiration_id, 0)
		 FROM portfolio_photos WHERE work_id = ANY(?) ORDER BY work_id, position, is_before, id`, []any{ids},
		func(row rowScanner) error {
			var item PortfolioItem
			var workID int64
			var before, cover bool
			if err := row.Scan(&item.PhotoID, &workID, &item.Space, &before, &cover, &item.position, &item.CasePhotoID, &item.InspirationID); err != nil {
				return err
			}
			work := byID[workID]
			if last := len(work.Items) - 1; before && last >= 0 && work.Items[last].position == item.position {
				work.Items[last].BeforePhotoID, work.Items[last].BeforeCasePhotoID = item.PhotoID, item.CasePhotoID
				return nil
			}
			item.IsBefore = before
			if cover {
				work.CoverPhotoID = item.PhotoID
			}
			work.Items = append(work.Items, item)
			return nil
		})
}

func portfolioWork(ctx context.Context, q queryer, id int64) (PortfolioWork, error) {
	works, err := portfolioWorks(ctx, q, `w.id = ?`, id)
	if err != nil {
		return PortfolioWork{}, err
	}
	if len(works) == 0 {
		return PortfolioWork{}, ErrNotFound
	}
	return works[0], nil
}

func (s *Store) ListPortfolioWorks(ctx context.Context) ([]PortfolioWork, error) {
	return portfolioWorks(ctx, s.db, `TRUE`)
}

func (s *Store) GetPortfolioWork(ctx context.Context, id int64) (PortfolioWork, error) {
	return portfolioWork(ctx, s.db, id)
}

func (s *Store) CreatePortfolioWork(ctx context.Context, input PortfolioWorkCreateInput) (PortfolioWork, error) {
	work, err := input.normalized()
	if err != nil {
		return PortfolioWork{}, err
	}
	if err := s.checkPortfolioTexts(ctx, input.CaseID, work); err != nil {
		return PortfolioWork{}, err
	}
	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM portfolio_works`).Scan(&count); err != nil {
		return PortfolioWork{}, fmt.Errorf("count portfolio works: %w", err)
	}
	if count >= MaxPortfolioWorks {
		return PortfolioWork{}, errTooManyWorks
	}
	return s.savePortfolioWork(ctx, input.CaseID, work, func(tx *Tx, styles, now string) (int64, error) {
		return insertPortfolioWork(ctx, tx, input.CaseID, work, styles, now)
	})
}

var errTooManyWorks = fmt.Errorf("%w: too many portfolio works", ErrWrongState)

func insertPortfolioWork(ctx context.Context, tx *Tx, caseID int64, input PortfolioWorkInput, styles, now string) (int64, error) {
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM portfolio_works`).Scan(&count); err != nil {
		return 0, fmt.Errorf("count portfolio works: %w", err)
	}
	if count >= MaxPortfolioWorks {
		return 0, errTooManyWorks
	}
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO portfolio_works (title, styles, area_ping, district, story, source_case_id, position, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MIN(position), 0) - 1 FROM portfolio_works), ?, ?) RETURNING id`,
		input.Title, styles, input.AreaPing, input.District, input.Story, idOrNull(caseID), now, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert portfolio work: %w", err)
	}
	_, err = tx.ExecContext(ctx,
		`UPDATE portfolio_works SET agreed_by = sibling.agreed_by, agreed_on = sibling.agreed_on, agreed_how = sibling.agreed_how,
		   agreed_at = sibling.agreed_at, withdrawn_at = sibling.withdrawn_at
		 FROM (SELECT * FROM portfolio_works WHERE source_case_id = ? AND id <> ? ORDER BY id DESC LIMIT 1) sibling WHERE portfolio_works.id = ?`,
		idOrNull(caseID), id, id)
	if err != nil {
		return 0, fmt.Errorf("carry portfolio agreement over: %w", err)
	}
	return id, nil
}

func (s *Store) UpdatePortfolioWork(ctx context.Context, id int64, input PortfolioWorkInput) (PortfolioWork, error) {
	input, err := input.normalized()
	if err != nil {
		return PortfolioWork{}, err
	}
	current, err := s.GetPortfolioWork(ctx, id)
	if err != nil {
		return PortfolioWork{}, err
	}
	if err := s.checkPortfolioTexts(ctx, current.CaseID, input); err != nil {
		return PortfolioWork{}, err
	}
	return s.savePortfolioWork(ctx, current.CaseID, input, func(tx *Tx, styles, now string) (int64, error) {
		result, err := tx.ExecContext(ctx,
			`UPDATE portfolio_works SET title = ?, styles = ?, area_ping = ?, district = ?, story = ?, updated_at = ? WHERE id = ?`,
			input.Title, styles, input.AreaPing, input.District, input.Story, now, id)
		if err != nil {
			return 0, fmt.Errorf("update portfolio work: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return 0, ErrNotFound
		}
		return id, nil
	})
}

func (s *Store) savePortfolioWork(ctx context.Context, caseID int64, input PortfolioWorkInput, saveRow func(tx *Tx, styles, now string) (int64, error)) (PortfolioWork, error) {
	styles, err := json.Marshal(input.Styles)
	if err != nil {
		return PortfolioWork{}, fmt.Errorf("encode portfolio styles: %w", err)
	}
	files, err := s.copyIntoPortfolio(ctx, caseID, input.refs())
	if err != nil {
		return PortfolioWork{}, err
	}
	var workID int64
	var dropped []string
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockPortfolio(ctx, tx); err != nil {
			return err
		}
		now := s.timestamp()
		if workID, err = saveRow(tx, string(styles), now); err != nil {
			return err
		}
		if input.AgreementDraft != nil {
			if err := keepAgreementDraft(ctx, tx, workID, *input.AgreementDraft, now); err != nil {
				return err
			}
		}
		if dropped, err = dropPortfolioPhotos(ctx, tx, workID, input.refs()); err != nil {
			return err
		}
		return placePortfolioItems(ctx, tx, workID, input.Items, files, now)
	})
	if err != nil {
		s.deleteBlobs(ctx, files.names())
		return PortfolioWork{}, err
	}
	s.deleteBlobs(ctx, withThumbs(dropped))
	return s.GetPortfolioWork(ctx, workID)
}

func placePortfolioItems(ctx context.Context, tx *Tx, workID int64, items []PortfolioItemInput, files portfolioFiles, now string) error {
	for position, item := range items {
		place := portfolioPlace{ref: item.Photo, space: item.Space, position: position, before: item.IsBefore, cover: item.Cover}
		if err := placePortfolioPhoto(ctx, tx, workID, place, files, now); err != nil {
			return err
		}
		if item.Before == nil {
			continue
		}
		place.ref, place.before, place.cover = *item.Before, true, false
		if err := placePortfolioPhoto(ctx, tx, workID, place, files, now); err != nil {
			return err
		}
	}
	return nil
}

func dropPortfolioPhotos(ctx context.Context, tx *Tx, workID int64, kept []PortfolioPhotoRef) ([]string, error) {
	ids := []int64{}
	for _, ref := range kept {
		if ref.ID > 0 {
			ids = append(ids, ref.ID)
		}
	}
	return deletedFileNames(ctx, tx, `DELETE FROM portfolio_photos WHERE work_id = ? AND NOT id = ANY(?) RETURNING file_name`, workID, ids)
}

func deletedFileNames(ctx context.Context, tx *Tx, query string, args ...any) ([]string, error) {
	names := []string{}
	err := eachRow(ctx, tx, "deleted portfolio photos", query, args, func(row rowScanner) error {
		var name string
		err := row.Scan(&name)
		names = append(names, name)
		return err
	})
	return names, err
}

func (s *Store) DeletePortfolioWork(ctx context.Context, id int64) error {
	var names []string
	err := s.inTx(ctx, func(tx *Tx) error {
		var err error
		if names, err = deletedFileNames(ctx, tx, `DELETE FROM portfolio_photos WHERE work_id = ? RETURNING file_name`, id); err != nil {
			return err
		}
		var deleted int64
		return notFoundIfNoRows(tx.QueryRowContext(ctx, `DELETE FROM portfolio_works WHERE id = ? RETURNING id`, id).Scan(&deleted))
	})
	if err != nil {
		return err
	}
	s.deleteBlobs(ctx, withThumbs(names))
	return nil
}

func (s *Store) OrderPortfolio(ctx context.Context, input PortfolioOrderInput) ([]PortfolioWork, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockPortfolio(ctx, tx); err != nil {
			return err
		}
		var same bool
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) = ? AND COUNT(*) FILTER (WHERE id = ANY(?)) = COUNT(*) FROM portfolio_works`,
			len(input.WorkIDs), nonNilIDs(input.WorkIDs)).Scan(&same); err != nil {
			return fmt.Errorf("check portfolio order: %w", err)
		}
		if !same {
			return fmt.Errorf("%w: the portfolio changed, reload before ordering", ErrWrongState)
		}
		_, err := tx.ExecContext(ctx,
			`UPDATE portfolio_works SET position = wanted.place FROM unnest(CAST(? AS BIGINT[])) WITH ORDINALITY AS wanted(id, place) WHERE portfolio_works.id = wanted.id`,
			nonNilIDs(input.WorkIDs))
		if err != nil {
			return fmt.Errorf("order portfolio: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.ListPortfolioWorks(ctx)
}
