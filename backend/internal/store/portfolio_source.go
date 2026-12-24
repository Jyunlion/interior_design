package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	portfolioFinishDays    = 14
	maxSuggestedPairs      = 6
	maxSuggestedSitePhotos = 12
	fewestPhotosWorthAWork = 4
)

type PortfolioSuggestion struct {
	CasePhotoID       int64  `json:"casePhotoId"`
	BeforeCasePhotoID int64  `json:"beforeCasePhotoId,omitempty"`
	Space             string `json:"space"`
}

type PortfolioCaseWork struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Visible bool   `json:"visible"`
}

type PortfolioSource struct {
	CaseID    int64                 `json:"caseId"`
	CaseName  string                `json:"caseName"`
	Consent   PortfolioConsent      `json:"consent"`
	AreaPing  float64               `json:"areaPing"`
	District  string                `json:"district"`
	Photos    []PairablePhoto       `json:"photos"`
	Suggested []PortfolioSuggestion `json:"suggested"`
	Works     []PortfolioCaseWork   `json:"works"`
	Worth     bool                  `json:"worth"`
}

func (s *Store) PortfolioSource(ctx context.Context, caseID int64) (PortfolioSource, error) {
	source := PortfolioSource{CaseID: caseID, Suggested: []PortfolioSuggestion{}, Works: []PortfolioCaseWork{}}
	var address string
	var finishedAt, acceptedAt sql.NullString
	var cover sql.NullInt64
	err := s.db.QueryRowContext(ctx, `SELECT name, address, area_ping, construction_finished_at, accepted_at, cover_photo_id FROM cases WHERE id = ?`, caseID).
		Scan(&source.CaseName, &address, &source.AreaPing, &finishedAt, &acceptedAt, &cover)
	if err != nil {
		return PortfolioSource{}, notFoundIfNoRows(err)
	}
	source.District = domain.DistrictOf(address)
	if source.Consent, err = s.portfolioCaseConsent(ctx, caseID); err != nil {
		return PortfolioSource{}, err
	}
	if err := s.addPortfolioCaseWorks(ctx, &source); err != nil {
		return PortfolioSource{}, err
	}
	if source.Photos, err = s.portfolioCasePhotos(ctx, caseID); err != nil {
		return PortfolioSource{}, err
	}
	pairs, err := s.CaseBeforeAfterPairs(ctx, caseID)
	if err != nil {
		return PortfolioSource{}, err
	}
	finished := finishedAt
	if !finished.Valid {
		finished = acceptedAt
	}
	finishPhotos, err := s.finishPhotos(ctx, caseID, parseTime(finished))
	if err != nil {
		return PortfolioSource{}, err
	}
	source.Suggested = suggestPortfolio(source.Photos, pairs, finishPhotos, cover.Int64)
	source.Worth = finished.Valid && len(source.Suggested) >= fewestPhotosWorthAWork
	return source, nil
}

func (s *Store) portfolioCaseConsent(ctx context.Context, caseID int64) (PortfolioConsent, error) {
	var records portfolioConsentRecords
	var agreedAt, withdrawnAt, feedbackAt sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(w.agreed_by, ''), COALESCE(w.agreed_on, ''), COALESCE(w.agreed_how, ''), w.agreed_at, w.withdrawn_at,
		        `+feedbackDecidedAt+`, COALESCE(f.consent_photos, FALSE), COALESCE(f.display_name, '')
		 FROM cases c LEFT JOIN client_feedback f ON f.case_id = c.id
		 LEFT JOIN LATERAL (SELECT * FROM portfolio_works p WHERE p.source_case_id = c.id ORDER BY p.id DESC LIMIT 1) w ON TRUE WHERE c.id = ?`, caseID).
		Scan(&records.agreed.AgreedBy, &records.agreed.AgreedOn, &records.agreed.AgreedHow, &agreedAt, &withdrawnAt, &feedbackAt, &records.feedbackYes, &records.feedbackBy)
	if err != nil {
		return PortfolioConsent{}, fmt.Errorf("load portfolio consent: %w", err)
	}
	records.agreedAt, records.withdrawnAt, records.feedbackAt = parseTime(agreedAt), parseTime(withdrawnAt), parseTime(feedbackAt)
	consent, _ := records.latest()
	return consent, nil
}

func (s *Store) addPortfolioCaseWorks(ctx context.Context, source *PortfolioSource) error {
	return eachRow(ctx, s.db, "portfolio works of a case",
		`SELECT id, title, published_at IS NOT NULL FROM portfolio_works WHERE source_case_id = ? ORDER BY position, id DESC`, []any{source.CaseID},
		func(row rowScanner) error {
			var work PortfolioCaseWork
			err := row.Scan(&work.ID, &work.Title, &work.Visible)
			work.Visible = work.Visible && source.Consent.State == PortfolioAgreed
			source.Works = append(source.Works, work)
			return err
		})
}

func (s *Store) portfolioCasePhotos(ctx context.Context, caseID int64) ([]PairablePhoto, error) {
	photos, err := s.ListPairablePhotos(ctx, caseID)
	if err != nil {
		return nil, err
	}
	viewable, err := s.caseIDs(ctx, `SELECT p.id FROM photos p WHERE p.case_id = ? AND `+viewablePhoto, caseID)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(photos, func(photo PairablePhoto) bool { return !slices.Contains(viewable, photo.ID) }), nil
}

func (s *Store) finishPhotos(ctx context.Context, caseID int64, finishedAt *time.Time) ([]int64, error) {
	until := `(SELECT MAX(latest.log_date) FROM site_logs latest JOIN photos q ON q.site_log_id = latest.id WHERE latest.case_id = l.case_id)`
	args := []any{caseID}
	if finishedAt != nil {
		until = `GREATEST(CAST(? AS TEXT), ` + until + `)`
		args = append(args, finishedAt.In(domain.Taipei).Format(time.DateOnly))
	}
	return s.caseIDs(ctx,
		`SELECT p.id FROM photos p JOIN site_logs l ON l.id = p.site_log_id
		 WHERE p.case_id = ? AND l.concealed_work = 0 AND NOT l.from_intake AND `+coverWorthy+`
		   AND CAST(l.log_date AS DATE) >= CAST(`+until+` AS DATE) - `+fmt.Sprint(portfolioFinishDays)+`
		 ORDER BY l.log_date DESC, p.id DESC LIMIT `+fmt.Sprint(maxSuggestedSitePhotos), args...)
}

func (s *Store) caseIDs(ctx context.Context, query string, args ...any) ([]int64, error) {
	ids := []int64{}
	err := eachRow(ctx, s.db, "case photo ids", query, args, func(row rowScanner) error {
		var id int64
		err := row.Scan(&id)
		ids = append(ids, id)
		return err
	})
	return ids, err
}

func suggestPortfolio(photos []PairablePhoto, pairs []BeforeAfterPair, finishPhotos []int64, cover int64) []PortfolioSuggestion {
	suggested := []PortfolioSuggestion{}
	used := map[int64]bool{}
	available := func(id int64) bool {
		return !used[id] && slices.ContainsFunc(photos, func(photo PairablePhoto) bool { return photo.ID == id })
	}
	for _, pair := range pairs {
		if len(suggested) < maxSuggestedPairs && available(pair.BeforePhotoID) && available(pair.AfterPhotoID) {
			used[pair.BeforePhotoID], used[pair.AfterPhotoID] = true, true
			suggested = append(suggested, PortfolioSuggestion{CasePhotoID: pair.AfterPhotoID, BeforeCasePhotoID: pair.BeforePhotoID, Space: strings.TrimSpace(pair.Space)})
		}
	}
	for _, id := range finishPhotos {
		if available(id) {
			used[id] = true
			suggested = append(suggested, PortfolioSuggestion{CasePhotoID: id})
		}
	}
	slices.SortStableFunc(suggested, func(a, b PortfolioSuggestion) int {
		return boolToInt(b.CasePhotoID == cover) - boolToInt(a.CasePhotoID == cover)
	})
	return suggested
}
