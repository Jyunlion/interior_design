package store

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
)

const maxFirstMeetingPhotos = 100

var styleQuestions = []string{"stylesLiked", "stylesDisliked"}

var styleNeedSource = regexp.MustCompile(`^(?:intake|meeting):(stylesLiked|stylesDisliked)(?:=|$)`)

type FirstMeetingPhoto struct {
	InspirationID int64  `json:"inspirationId"`
	Reaction      string `json:"reaction"`
}

type FirstMeetingPhotosInput struct {
	Photos         []FirstMeetingPhoto `json:"photos"`
	Replace        bool                `json:"replace"`
	StylesLiked    []string            `json:"stylesLiked"`
	StylesDisliked []string            `json:"stylesDisliked"`
	Needs          []NeedInput         `json:"needs"`
}

func styleNeedQuestion(sourceKey string) string {
	if match := styleNeedSource.FindStringSubmatch(sourceKey); match != nil {
		return match[1]
	}
	return ""
}

func (input FirstMeetingPhotosInput) check() error {
	if len(input.Photos) == 0 || len(input.Photos) > maxFirstMeetingPhotos {
		return fmt.Errorf("%w: mark 1 to 100 photos", ErrInvalid)
	}
	seen := map[int64]bool{}
	for _, photo := range input.Photos {
		if (photo.Reaction != ProposalLiked && photo.Reaction != ProposalDisliked) || seen[photo.InspirationID] {
			return fmt.Errorf("%w: mark each photo once", ErrInvalid)
		}
		seen[photo.InspirationID] = true
	}
	if !distinctChoices(slices.Concat(input.StylesLiked, input.StylesDisliked), IntakeStyleOptions) {
		return fmt.Errorf("%w: unknown inspiration style", ErrInvalid)
	}
	asked := []string{}
	for _, need := range input.Needs {
		question := styleNeedQuestion(need.SourceKey)
		if question == "" || slices.Contains(asked, question) {
			return fmt.Errorf("%w: a photo chat writes only style needs", ErrInvalid)
		}
		asked = append(asked, question)
	}
	return nil
}

func (s *Store) SaveFirstMeetingPhotos(ctx context.Context, caseID int64, input FirstMeetingPhotosInput) (FirstMeeting, error) {
	if err := input.check(); err != nil {
		return FirstMeeting{}, err
	}
	err := needList.change(ctx, s, caseID, func(tx *Tx, state *clientListState[Need, NeedLine], now string) error {
		if err := savePhotoReactions(ctx, tx, caseID, input, now); err != nil {
			return err
		}
		for question, picked := range map[string][]string{"stylesLiked": input.StylesLiked, "stylesDisliked": input.StylesDisliked} {
			if err := pickFirstMeetingStyles(ctx, tx, caseID, question, picked, now); err != nil {
				return err
			}
		}
		return replaceStyleNeeds(ctx, tx, caseID, state.items, input.Needs, now)
	})
	if err != nil {
		return FirstMeeting{}, err
	}
	return s.CaseFirstMeeting(ctx, caseID)
}

func savePhotoReactions(ctx context.Context, tx *Tx, caseID int64, input FirstMeetingPhotosInput, now string) error {
	if input.Replace {
		if _, err := tx.ExecContext(ctx, `DELETE FROM first_meeting_photos WHERE case_id = ?`, caseID); err != nil {
			return fmt.Errorf("forget earlier photo reactions: %w", err)
		}
	}
	for _, photo := range input.Photos {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO first_meeting_photos (case_id, inspiration_id, reaction, created_at)
			 SELECT ?, i.id, ?, ? FROM inspirations i WHERE i.id = ? AND i.saved_at IS NOT NULL
			 ON CONFLICT (case_id, inspiration_id) DO UPDATE SET reaction = EXCLUDED.reaction, created_at = EXCLUDED.created_at`,
			caseID, photo.Reaction, now, photo.InspirationID); err != nil {
			return fmt.Errorf("save photo reaction: %w", err)
		}
	}
	return nil
}

func pickFirstMeetingStyles(ctx context.Context, tx *Tx, caseID int64, question string, styles []string, now string) error {
	picked, err := json.Marshal(append([]string{}, styles...))
	if err != nil {
		return fmt.Errorf("encode first meeting styles: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO first_meeting_answers (case_id, question_key, picked, updated_at) VALUES (?, ?, ?, ?)
		 ON CONFLICT (case_id, question_key) DO UPDATE SET picked = EXCLUDED.picked, skipped = FALSE, updated_at = EXCLUDED.updated_at`,
		caseID, question, string(picked), now); err != nil {
		return fmt.Errorf("save first meeting styles: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM first_meeting_answers WHERE case_id = ? AND question_key = ? AND picked = '[]' AND value = '' AND note = ''`, caseID, question); err != nil {
		return fmt.Errorf("clear first meeting styles: %w", err)
	}
	return nil
}

func replaceStyleNeeds(ctx context.Context, tx *Tx, caseID int64, listed []Need, inputs []NeedInput, now string) error {
	kept := slices.Clone(listed)
	fresh := []NeedInput{}
	for _, question := range styleQuestions {
		isOld := func(need Need) bool { return styleNeedQuestion(need.SourceKey) == question }
		index := slices.IndexFunc(inputs, func(need NeedInput) bool { return styleNeedQuestion(need.SourceKey) == question })
		first := slices.IndexFunc(kept, isOld)
		if index >= 0 {
			input, err := inputs[index].normalized()
			if err != nil {
				return err
			}
			elsewhere := slices.ContainsFunc(kept, func(need Need) bool { return !isOld(need) && input.sameAs(need.Space, need.Text) })
			if first >= 0 && !elsewhere {
				if err := rewriteStyleNeed(ctx, tx, kept[first], input); err != nil {
					return err
				}
				kept[first] = Need{Space: input.Space, Text: input.Text}
			} else {
				fresh = append(fresh, input)
			}
		}
		for _, need := range kept {
			if !isOld(need) {
				continue
			}
			if _, err := tx.ExecContext(ctx, `DELETE FROM client_needs WHERE id = ?`, need.ID); err != nil {
				return fmt.Errorf("delete old style need: %w", err)
			}
		}
		kept = slices.DeleteFunc(kept, isOld)
	}
	return insertNeeds(ctx, tx, caseID, kept, fresh, now)
}

func rewriteStyleNeed(ctx context.Context, tx *Tx, need Need, input NeedInput) error {
	if input.sameAs(need.Space, need.Text) {
		return nil
	}
	if _, err := tx.ExecContext(ctx, `UPDATE client_needs SET space = ?, text = ?, source_key = ?, status = ?, skip_reason = '', needs_review = FALSE WHERE id = ?`,
		input.Space, input.Text, input.SourceKey, NeedOpen, need.ID); err != nil {
		return fmt.Errorf("rewrite style need: %w", err)
	}
	return nil
}

func (s *Store) listFirstMeetingPhotos(ctx context.Context, caseID int64) ([]FirstMeetingPhoto, error) {
	photos := []FirstMeetingPhoto{}
	err := eachRow(ctx, s.db, "first meeting photos", `SELECT inspiration_id, reaction FROM first_meeting_photos WHERE case_id = ? ORDER BY created_at, inspiration_id`, []any{caseID},
		func(row rowScanner) error {
			var photo FirstMeetingPhoto
			err := row.Scan(&photo.InspirationID, &photo.Reaction)
			photos = append(photos, photo)
			return err
		})
	return photos, err
}

func (s *Store) stylesComeFromPhotos(ctx context.Context, caseID int64) (bool, error) {
	var fromPhotos bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM first_meeting_photos WHERE case_id = ?) AND NOT EXISTS (
		   SELECT 1 FROM first_meeting_answers a WHERE a.case_id = ? AND a.question_key = ANY(?)
		   AND a.updated_at > (SELECT MAX(p.created_at) FROM first_meeting_photos p WHERE p.case_id = a.case_id))`,
		caseID, caseID, styleQuestions).Scan(&fromPhotos)
	if err != nil {
		return false, fmt.Errorf("find where the styles come from: %w", err)
	}
	return fromPhotos, nil
}
