package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"
)

const SharePortfolio ShareKind = "portfolio"

type PortfolioSendInput struct {
	IntakeID int64   `json:"intakeId"`
	Label    string  `json:"label"`
	WorkIDs  []int64 `json:"workIds"`
}

type PortfolioLink struct {
	ID           int64      `json:"id"`
	Token        string     `json:"token"`
	IntakeID     int64      `json:"intakeId,omitempty"`
	Name         string     `json:"name,omitempty"`
	WorkIDs      []int64    `json:"workIds"`
	UpdatedAt    time.Time  `json:"updatedAt"`
	LastOpenedAt *time.Time `json:"lastOpenedAt"`
	OpenCount    int        `json:"openCount"`

	forEveryone bool
	intakeToken string
}

type SharePortfolioItem struct {
	PhotoID       int64  `json:"photoId"`
	BeforePhotoID int64  `json:"beforePhotoId,omitempty"`
	Space         string `json:"space,omitempty"`
	IsBefore      bool   `json:"isBefore,omitempty"`
}

type SharePortfolioWork struct {
	ID           int64                `json:"id"`
	Title        string               `json:"title"`
	Styles       []string             `json:"styles"`
	AreaPing     float64              `json:"areaPing,omitempty"`
	District     string               `json:"district,omitempty"`
	Story        string               `json:"story,omitempty"`
	CoverPhotoID int64                `json:"coverPhotoId"`
	Items        []SharePortfolioItem `json:"items"`
}

type SharePortfolioContent struct {
	Works       []SharePortfolioWork `json:"works"`
	IntakeToken string               `json:"intakeToken,omitempty"`
}

const activePortfolioLink = `l.disabled_at IS NULL`

func portfolioLinks(ctx context.Context, q queryer, where string, args ...any) ([]PortfolioLink, error) {
	links := []PortfolioLink{}
	err := eachRow(ctx, q, "portfolio links",
		`SELECT l.id, l.token, l.for_everyone, l.work_ids, l.updated_at, l.last_opened_at, l.open_count, COALESCE(l.intake_id, 0),
		        COALESCE(NULLIF(i.contact_name, ''), i.label, ''),
		        CASE WHEN i.submitted_at IS NULL AND i.converted_at IS NULL AND i.disabled_at IS NULL THEN COALESCE(i.token, '') ELSE '' END
		 FROM portfolio_links l LEFT JOIN client_intakes i ON i.id = l.intake_id WHERE `+activePortfolioLink+` AND `+where+` ORDER BY l.updated_at DESC, l.id DESC`, args,
		func(row rowScanner) error {
			var link PortfolioLink
			var workIDs []byte
			var updatedAt string
			var openedAt sql.NullString
			if err := row.Scan(&link.ID, &link.Token, &link.forEveryone, &workIDs, &updatedAt, &openedAt, &link.OpenCount, &link.IntakeID, &link.Name, &link.intakeToken); err != nil {
				return err
			}
			if err := json.Unmarshal(workIDs, &link.WorkIDs); err != nil {
				return fmt.Errorf("decode portfolio link works: %w", err)
			}
			link.UpdatedAt, link.LastOpenedAt = mustParseTime(updatedAt), parseTime(openedAt)
			links = append(links, link)
			return nil
		})
	return links, err
}

func onePortfolioLink(ctx context.Context, q queryer, where string, args ...any) (PortfolioLink, error) {
	links, err := portfolioLinks(ctx, q, where, args...)
	if err != nil {
		return PortfolioLink{}, err
	}
	if len(links) == 0 {
		return PortfolioLink{}, ErrNotFound
	}
	return links[0], nil
}

func (s *Store) PortfolioMainLink(ctx context.Context) (*PortfolioLink, error) {
	link, err := onePortfolioLink(ctx, s.db, `l.for_everyone`)
	if errors.Is(err, ErrNotFound) {
		return nil, nil
	}
	return &link, err
}

func (s *Store) ListPortfolioSends(ctx context.Context) ([]PortfolioLink, error) {
	return portfolioLinks(ctx, s.db, `NOT l.for_everyone`)
}

func (s *Store) EnsurePortfolioLink(ctx context.Context) (PortfolioLink, error) {
	return s.mainPortfolioLink(ctx, false)
}

func (s *Store) ResetPortfolioLink(ctx context.Context) (PortfolioLink, error) {
	return s.mainPortfolioLink(ctx, true)
}

func (s *Store) mainPortfolioLink(ctx context.Context, reset bool) (PortfolioLink, error) {
	var link PortfolioLink
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockPortfolio(ctx, tx); err != nil {
			return err
		}
		if reset {
			if err := closePortfolioLinks(ctx, tx, `for_everyone`, s.timestamp()); err != nil {
				return err
			}
		}
		var err error
		link, err = onePortfolioLink(ctx, tx, `l.for_everyone`)
		if !errors.Is(err, ErrNotFound) {
			return err
		}
		if err := insertPortfolioLink(ctx, tx, 0, []int64{}, s.timestamp()); err != nil {
			return err
		}
		link, err = onePortfolioLink(ctx, tx, `l.for_everyone`)
		return err
	})
	return link, err
}

func insertPortfolioLink(ctx context.Context, tx *Tx, intakeID int64, workIDs []int64, now string) error {
	token, err := randomToken()
	if err != nil {
		return err
	}
	encoded, err := json.Marshal(nonNilIDs(workIDs))
	if err != nil {
		return fmt.Errorf("encode portfolio link works: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO portfolio_links (token, for_everyone, intake_id, work_ids, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
		token, intakeID == 0, idOrNull(intakeID), string(encoded), now, now); err != nil {
		return fmt.Errorf("insert portfolio link: %w", err)
	}
	return nil
}

func closePortfolioLinks(ctx context.Context, tx *Tx, where, now string, args ...any) error {
	result, err := tx.ExecContext(ctx, `UPDATE portfolio_links SET disabled_at = ? WHERE disabled_at IS NULL AND `+where, append([]any{now}, args...)...)
	if err != nil {
		return fmt.Errorf("close portfolio link: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DisablePortfolioLink(ctx context.Context) error {
	return s.inTx(ctx, func(tx *Tx) error { return closePortfolioLinks(ctx, tx, `for_everyone`, s.timestamp()) })
}

func (s *Store) DisablePortfolioSend(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		return closePortfolioLinks(ctx, tx, `NOT for_everyone AND id = ?`, s.timestamp(), id)
	})
}

func (s *Store) SendPortfolio(ctx context.Context, input PortfolioSendInput) (PortfolioLink, error) {
	works, err := s.ListPortfolioWorks(ctx)
	if err != nil {
		return PortfolioLink{}, err
	}
	visible := slices.DeleteFunc(works, func(work PortfolioWork) bool { return !work.Visible })
	if len(visible) == 0 {
		return PortfolioLink{}, fmt.Errorf("%w: no published portfolio works to send", ErrWrongState)
	}
	picked := []int64{}
	for _, work := range visible {
		if slices.Contains(input.WorkIDs, work.ID) {
			picked = append(picked, work.ID)
		}
	}
	if len(picked) != len(input.WorkIDs) {
		return PortfolioLink{}, fmt.Errorf("%w: a picked work is not published", ErrInvalid)
	}
	intakeID := input.IntakeID
	if intakeID == 0 {
		intake, err := s.CreateClientIntake(ctx, ClientIntakeCreateInput{Label: input.Label})
		if err != nil {
			return PortfolioLink{}, err
		}
		intakeID = intake.ID
	}
	return s.portfolioLinkFor(ctx, intakeID, picked)
}

func (s *Store) portfolioLinkFor(ctx context.Context, intakeID int64, workIDs []int64) (PortfolioLink, error) {
	var link PortfolioLink
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockPortfolio(ctx, tx); err != nil {
			return err
		}
		var found int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM client_intakes WHERE id = ? AND disabled_at IS NULL`, intakeID).Scan(&found); err != nil {
			return notFoundIfNoRows(err)
		}
		current, err := onePortfolioLink(ctx, tx, `l.intake_id = ?`, intakeID)
		switch {
		case errors.Is(err, ErrNotFound):
			err = insertPortfolioLink(ctx, tx, intakeID, workIDs, s.timestamp())
		case err == nil:
			err = pickPortfolioLinkWorks(ctx, tx, current.ID, workIDs, s.timestamp())
		}
		if err != nil {
			return err
		}
		link, err = onePortfolioLink(ctx, tx, `l.intake_id = ?`, intakeID)
		return err
	})
	return link, err
}

func pickPortfolioLinkWorks(ctx context.Context, tx *Tx, linkID int64, workIDs []int64, now string) error {
	encoded, err := json.Marshal(nonNilIDs(workIDs))
	if err != nil {
		return fmt.Errorf("encode portfolio link works: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE portfolio_links SET work_ids = ?, updated_at = ? WHERE id = ?`, string(encoded), now, linkID); err != nil {
		return fmt.Errorf("update portfolio link: %w", err)
	}
	return nil
}

func (s *Store) sharedPortfolioWorks(ctx context.Context, link PortfolioLink) ([]PortfolioWork, error) {
	works, err := portfolioWorks(ctx, s.db, `w.published_at IS NOT NULL AND (? OR w.id = ANY(?))`, len(link.WorkIDs) == 0, nonNilIDs(link.WorkIDs))
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(works, func(work PortfolioWork) bool { return !work.Visible }), nil
}

func (s *Store) SharedPortfolio(ctx context.Context, token string) (SharePortfolioContent, error) {
	link, err := onePortfolioLink(ctx, s.db, `l.token = ?`, token)
	if err != nil {
		return SharePortfolioContent{}, err
	}
	works, err := s.sharedPortfolioWorks(ctx, link)
	if err != nil {
		return SharePortfolioContent{}, err
	}
	content := SharePortfolioContent{Works: []SharePortfolioWork{}, IntakeToken: link.intakeToken}
	for _, work := range works {
		content.Works = append(content.Works, work.shared())
	}
	return content, nil
}

func (work PortfolioWork) shared() SharePortfolioWork {
	items := make([]SharePortfolioItem, 0, len(work.Items))
	for _, item := range work.Items {
		items = append(items, SharePortfolioItem{PhotoID: item.PhotoID, BeforePhotoID: item.BeforePhotoID, Space: item.Space, IsBefore: item.IsBefore})
	}
	return SharePortfolioWork{ID: work.ID, Title: work.Title, Styles: work.Styles, AreaPing: work.AreaPing, District: work.District,
		Story: work.Story, CoverPhotoID: work.CoverPhotoID, Items: items}
}

func (s *Store) SharedPortfolioPhoto(ctx context.Context, token string, photoID int64) (Photo, error) {
	link, err := onePortfolioLink(ctx, s.db, `l.token = ?`, token)
	if err != nil {
		return Photo{}, err
	}
	var workID int64
	if err := s.db.QueryRowContext(ctx, `SELECT work_id FROM portfolio_photos WHERE id = ? AND work_id IS NOT NULL`, photoID).Scan(&workID); err != nil {
		return Photo{}, notFoundIfNoRows(err)
	}
	if len(link.WorkIDs) > 0 && !slices.Contains(link.WorkIDs, workID) {
		return Photo{}, ErrNotFound
	}
	work, err := s.GetPortfolioWork(ctx, workID)
	if err != nil {
		return Photo{}, err
	}
	if !work.Visible {
		return Photo{}, ErrNotFound
	}
	return s.GetPortfolioPhoto(ctx, photoID)
}

func (s *Store) RecordPortfolioOpen(ctx context.Context, token string) error {
	now := s.Now()
	_, err := s.db.ExecContext(ctx,
		`UPDATE portfolio_links SET open_count = open_count + 1, last_opened_at = ?
		 WHERE token = ? AND disabled_at IS NULL AND (last_opened_at IS NULL OR last_opened_at <= ?)`,
		formatTime(now), token, formatTime(now.Add(-LinkVisitWindow)))
	if err != nil {
		return fmt.Errorf("record portfolio open: %w", err)
	}
	return nil
}
