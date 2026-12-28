package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

const (
	maxClientTitle   = 30
	maxClientWords   = 80
	maxClientCaption = 30
	clientNewsDays   = 14
)

type ClientCover struct {
	Title     string
	Words     string
	Photo     *ClientPhoto
	ShiftedOn string
	Weekly    []WeeklyReport
	MoveIn    MoveInPlan
	Notice    NeighborNoticePlan
	DaysAway  []ShareAwayDays
}

type ClientCoverInput struct {
	Title          string `json:"title"`
	Words          string `json:"words"`
	CaptionPhotoID int64  `json:"captionPhotoId"`
	Caption        string `json:"caption"`
}

func (s *Store) ClientCover(ctx context.Context, caseID int64) (ClientCover, error) {
	var cover ClientCover
	var photoID sql.NullInt64
	var source, label, caption, shiftedAt sql.NullString
	var daysAway, weekly, moveIn, notice string
	var depositTracked bool
	err := s.db.QueryRowContext(ctx,
		`SELECT cover.client_title, cover.client_words, photo.id, photo.source, photo.label, photo.caption, (SELECT created_at FROM crew_shifts WHERE case_id = cover.id), `+shareAwayDaysJSON+`,
		        `+sentWeeklyReportsJSON+`cover.id), cover.move_in_plan, `+depositTrackedOf("cover")+`, cover.neighbor_notice
		 FROM cases cover LEFT JOIN LATERAL (`+shownClientPhoto+`) photo ON TRUE WHERE cover.id = ?`, s.today(), caseID, caseID).
		Scan(&cover.Title, &cover.Words, &photoID, &source, &label, &caption, &shiftedAt, &daysAway, &weekly, &moveIn, &depositTracked, &notice)
	if err != nil {
		return ClientCover{}, notFoundIfNoRows(err)
	}
	if cover.Weekly, err = weeklyReportsForClient(weekly); err != nil {
		return ClientCover{}, err
	}
	if cover.MoveIn, err = parseMoveInPlan(moveIn); err != nil {
		return ClientCover{}, err
	}
	cover.MoveIn.DepositTracked = depositTracked
	if cover.Notice, err = parseNeighborNotice(notice); err != nil {
		return ClientCover{}, err
	}
	if err := json.Unmarshal([]byte(daysAway), &cover.DaysAway); err != nil {
		return ClientCover{}, fmt.Errorf("decode days away: %w", err)
	}
	if photoID.Valid {
		cover.Photo = &ClientPhoto{ID: photoID.Int64, Source: ClientPhotoSource(source.String), Label: label.String, Caption: caption.String}
	}
	if shiftedAt.Valid {
		cover.ShiftedOn = s.recentDay(mustParseTime(shiftedAt.String))
	}
	return cover, nil
}

func (s *Store) recentDay(at time.Time) string {
	if taipeiDaysBetween(at, s.Now()) > clientNewsDays {
		return ""
	}
	return taipeiDate(&at)
}

func (input ClientCoverInput) normalized() (ClientCoverInput, error) {
	for _, field := range []struct {
		text  *string
		limit int
	}{{&input.Title, maxClientTitle}, {&input.Words, maxClientWords}, {&input.Caption, maxClientCaption}} {
		*field.text = strings.Join(strings.Fields(*field.text), " ")
		if len([]rune(*field.text)) > field.limit {
			return input, fmt.Errorf("%w: text for the client page is too long", ErrInvalid)
		}
	}
	return input, nil
}

func (s *Store) SetClientCover(ctx context.Context, caseID int64, input ClientCoverInput) (ClientPhotoChoices, error) {
	input, err := input.normalized()
	if err != nil {
		return ClientPhotoChoices{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var found int64
		if err := tx.QueryRowContext(ctx, `UPDATE cases SET client_title = ?, client_words = ? WHERE id = ? RETURNING id`, input.Title, input.Words, caseID).Scan(&found); err != nil {
			return notFoundIfNoRows(err)
		}
		if input.CaptionPhotoID == 0 {
			return nil
		}
		shown, err := scanClientPhoto(tx.QueryRowContext(ctx, shownClientPhoto, caseID))
		if err != nil || shown.ID != input.CaptionPhotoID || shown.Source == ClientPhotoScheme {
			return fmt.Errorf("%w: this photo cannot have its own caption", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE photos SET client_caption = ? WHERE id = ?`, input.Caption, shown.ID); err != nil {
			return fmt.Errorf("save the caption for the client: %w", err)
		}
		return nil
	})
	if err != nil {
		return ClientPhotoChoices{}, err
	}
	return s.ClientPhotoChoices(ctx, caseID)
}
