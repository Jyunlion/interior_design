package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxCoverChoices = 60
	noCover         = 0
)

type CaseCoverMode string

const (
	CoverAuto   CaseCoverMode = "auto"
	CoverNone   CaseCoverMode = "none"
	CoverPicked CaseCoverMode = "picked"
)

type CaseCoverInput struct {
	PhotoID *int64 `json:"photoId"`
}

type CoverPhoto struct {
	ID      int64  `json:"id"`
	TakenOn string `json:"takenOn"`
}

type CaseCoverChoices struct {
	Mode   CaseCoverMode `json:"mode"`
	Photos []CoverPhoto  `json:"photos"`
}

const inProposal = `EXISTS (SELECT 1 FROM design_proposal_items d WHERE d.photo_id = p.id)`

const viewablePhoto = `p.content_type <> 'image/heic'`

const isCover = `EXISTS (SELECT 1 FROM cases c WHERE c.id = p.case_id AND c.cover_photo_id = p.id)`

const decidedOption = `(o.chosen OR (dp.status = '` + string(ProposalSent) + `' AND o.chosen_in_person))`

const decidedAgain = `EXISTS (SELECT 1 FROM design_proposals newer JOIN design_proposal_options no ON no.proposal_id = newer.id
	WHERE newer.group_id = dp.group_id AND newer.version > dp.version AND (no.chosen OR (newer.status = '` + string(ProposalSent) + `' AND no.chosen_in_person)))`

const casePhotoOfScheme = `SELECT p.id FROM design_proposals dp
	JOIN design_proposal_options o ON o.proposal_id = dp.id
	JOIN design_proposal_sections ps ON ps.option_id = o.id
	JOIN design_proposal_items pi ON pi.section_id = ps.id
	JOIN photos p ON p.id = pi.photo_id
	WHERE dp.case_id = cases.id AND ` + viewablePhoto

const firstPhotoOfScheme = ` ORDER BY dp.group_id, dp.version DESC, pi.reaction = '` + ProposalDisliked + `', NOT pi.cover, o.position, ps.position, pi.position LIMIT 1`

const coverWorthy = viewablePhoto + ` AND p.punch_item_id IS NULL AND p.punch_fix_item_id IS NULL AND p.change_order_id IS NULL AND ` + pairablePhotoFilter

const coverPhotoColumn = `
	COALESCE(CASE WHEN cases.cover_photo_id = 0 THEN 0 END,
		(SELECT p.id FROM photos p WHERE p.id = cases.cover_photo_id AND p.case_id = cases.id),
		(` + casePhotoOfScheme + ` AND ` + decidedOption + ` AND NOT ` + decidedAgain + firstPhotoOfScheme + `),
		(SELECT p.id FROM before_after_pairs ba JOIN photos p ON p.id = ba.after_photo_id WHERE ba.case_id = cases.id AND ` + coverWorthy + ` ORDER BY ba.position, ba.id LIMIT 1),
		(` + casePhotoOfScheme + ` AND NOT EXISTS (SELECT 1 FROM design_proposals dp JOIN design_proposal_options o ON o.proposal_id = dp.id WHERE dp.case_id = cases.id AND ` + decidedOption + `)` + firstPhotoOfScheme + `),
		(SELECT MIN(p.id) FROM photos p JOIN site_logs l ON l.id = p.site_log_id WHERE p.case_id = cases.id AND l.concealed_work = 0 AND ` + coverWorthy + `), 0)`

func (s *Store) CaseCoverChoices(ctx context.Context, caseID int64) (CaseCoverChoices, error) {
	var chosen sql.NullInt64
	if err := s.db.QueryRowContext(ctx, `SELECT cover_photo_id FROM cases WHERE id = ?`, caseID).Scan(&chosen); err != nil {
		return CaseCoverChoices{}, notFoundIfNoRows(err)
	}
	choices := CaseCoverChoices{Mode: CoverAuto, Photos: []CoverPhoto{}}
	if chosen.Valid && chosen.Int64 == noCover {
		choices.Mode = CoverNone
	}
	err := eachRow(ctx, s.db, "cover photo choices",
		`SELECT p.id, p.created_at, COALESCE(l.log_date, '') FROM photos p
		 LEFT JOIN site_logs l ON l.id = p.site_log_id
		 WHERE p.case_id = ? AND `+viewablePhoto+` AND (p.id = ? OR ((`+pairablePhotoFilter+`) OR `+inProposal+`))
		 ORDER BY (p.id = ?) DESC, p.id DESC LIMIT ?`, []any{caseID, chosen.Int64, chosen.Int64, maxCoverChoices},
		func(row rowScanner) error {
			var photo CoverPhoto
			var createdAt string
			if err := row.Scan(&photo.ID, &createdAt, &photo.TakenOn); err != nil {
				return err
			}
			if photo.TakenOn == "" {
				photo.TakenOn = mustParseTime(createdAt).In(domain.Taipei).Format(time.DateOnly)
			}
			if chosen.Valid && photo.ID == chosen.Int64 {
				choices.Mode = CoverPicked
			}
			choices.Photos = append(choices.Photos, photo)
			return nil
		})
	return choices, err
}

func (s *Store) SetCaseCover(ctx context.Context, caseID int64, input CaseCoverInput) error {
	result, err := s.db.ExecContext(ctx,
		`UPDATE cases SET cover_photo_id = CAST(? AS BIGINT) WHERE id = ?
		 AND (COALESCE(CAST(? AS BIGINT), 0) = 0 OR EXISTS (SELECT 1 FROM photos p WHERE p.id = ? AND p.case_id = cases.id))`,
		input.PhotoID, caseID, input.PhotoID, input.PhotoID)
	if err != nil {
		return fmt.Errorf("set case cover: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected > 0 {
		return nil
	}
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return err
	}
	return fmt.Errorf("%w: the cover must be a photo of this case", ErrInvalid)
}
