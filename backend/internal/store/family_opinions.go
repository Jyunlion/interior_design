package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
)

const (
	maxFamilyMembers      = 8
	maxFamilyMemberRunes  = 12
	maxFamilyCommentRunes = 100
)

type SelectionOpinionInput struct {
	Member  string  `json:"member"`
	Seen    string  `json:"seen"`
	Liked   []int64 `json:"liked"`
	Comment string  `json:"comment"`
}

type ProposalOpinionInput struct {
	Member    string                  `json:"member"`
	Liked     []int64                 `json:"liked"`
	Reactions []ProposalReactionInput `json:"reactions"`
	Comment   string                  `json:"comment"`
}

type familySubject struct {
	SelectionID int64 `json:"selectionId,omitempty"`
	ProposalID  int64 `json:"proposalId,omitempty"`
	OptionID    int64 `json:"optionId,omitempty"`
	ItemID      int64 `json:"itemId,omitempty"`

	Reaction string `json:"reaction,omitempty"`
	Comment  string `json:"comment,omitempty"`
}

type FamilyOpinion struct {
	Member string `json:"member"`
	familySubject
	At time.Time `json:"at"`

	id     int64
	caseID int64
}

func familyWords(member, comment string) (string, string, error) {
	member = strings.Join(strings.Fields(member), " ")
	comment = strings.TrimSpace(comment)
	switch {
	case member == "":
		return "", "", fmt.Errorf("%w: family member is required", ErrInvalid)
	case tooLong(member, maxFamilyMemberRunes):
		return "", "", fmt.Errorf("%w: family member is too long", ErrInvalid)
	case tooLong(comment, maxFamilyCommentRunes):
		return "", "", fmt.Errorf("%w: family comment is too long", ErrInvalid)
	}
	return member, comment, nil
}

func (s *Store) SetSelectionOpinion(ctx context.Context, caseID int64, input SelectionOpinionInput) error {
	member, comment, err := familyWords(input.Member, input.Comment)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		items, err := draftSelectionItems(ctx, tx, caseID)
		if err != nil {
			return err
		}
		index := slices.IndexFunc(items, func(item *draftSelectionItem) bool { return item.fingerprint == input.Seen })
		if index < 0 {
			return fmt.Errorf("%w: shared content differs from the page", ErrContentChanged)
		}
		options, waiting := items[index].options, []int64{}
		for _, item := range items {
			waiting = append(waiting, item.options...)
		}
		said := []familySubject{}
		for _, id := range input.Liked {
			if !slices.Contains(options, id) {
				return fmt.Errorf("%w: unknown family choice", ErrInvalid)
			}
			said = append(said, familySubject{SelectionID: id, Reaction: ProposalLiked})
		}
		if comment != "" {
			said = append(said, familySubject{SelectionID: options[0], Comment: comment})
		}
		if err := ensureRoomForMember(ctx, tx, member, said, `selection_id = ANY(?)`, waiting); err != nil {
			return err
		}
		return s.replaceOpinion(ctx, tx, caseID, member, said, `selection_id = ANY(?)`, options)
	})
}

func (s *Store) SetProposalOpinion(ctx context.Context, proposalID int64, input ProposalOpinionInput) error {
	member, comment, err := familyWords(input.Member, input.Comment)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, proposalID)
		if err != nil {
			return err
		}
		if state.superseded {
			return fmt.Errorf("%w: a newer proposal version has been sent", ErrWrongState)
		}
		if state.status != ProposalSent {
			return fmt.Errorf("%w: proposal is already answered", ErrWrongState)
		}
		said, err := proposalOpinion(ctx, tx, proposalID, input)
		if err != nil {
			return err
		}
		if comment != "" {
			said = append(said, familySubject{ProposalID: proposalID, Comment: comment})
		}
		if err := ensureRoomForMember(ctx, tx, member, said, `proposal_id = ?`, proposalID); err != nil {
			return err
		}
		return s.replaceOpinion(ctx, tx, state.caseID, member, said, `proposal_id = ?`, proposalID)
	})
}

func proposalOpinion(ctx context.Context, tx *Tx, proposalID int64, input ProposalOpinionInput) ([]familySubject, error) {
	options, items := map[int64]bool{}, map[int64]bool{}
	err := eachRow(ctx, tx, "proposal content",
		`SELECT id, 0 FROM design_proposal_options WHERE proposal_id = ?
		 UNION ALL SELECT 0, i.id FROM design_proposal_items i JOIN design_proposal_sections s ON s.id = i.section_id
		   JOIN design_proposal_options o ON o.id = s.option_id WHERE o.proposal_id = ?`, []any{proposalID, proposalID},
		func(row rowScanner) error {
			var optionID, itemID int64
			if err := row.Scan(&optionID, &itemID); err != nil {
				return err
			}
			options[optionID], items[itemID] = true, true
			return nil
		})
	if err != nil {
		return nil, err
	}
	said, marked := []familySubject{}, map[int64]bool{}
	for _, id := range input.Liked {
		if id == 0 || !options[id] {
			return nil, fmt.Errorf("%w: unknown family choice", ErrInvalid)
		}
		said = append(said, familySubject{ProposalID: proposalID, OptionID: id, Reaction: ProposalLiked})
	}
	for _, mark := range input.Reactions {
		if mark.Reaction != ProposalLiked && mark.Reaction != ProposalDisliked {
			return nil, fmt.Errorf("%w: unknown proposal reaction", ErrInvalid)
		}
		if mark.ItemID == 0 || !items[mark.ItemID] || marked[mark.ItemID] {
			return nil, fmt.Errorf("%w: unknown proposal photo", ErrInvalid)
		}
		marked[mark.ItemID] = true
		said = append(said, familySubject{ProposalID: proposalID, ItemID: mark.ItemID, Reaction: mark.Reaction})
	}
	return said, nil
}

func ensureRoomForMember(ctx context.Context, tx *Tx, member string, said []familySubject, where string, scope any) error {
	if len(said) == 0 {
		return nil
	}
	var others int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(DISTINCT member) FROM family_opinions WHERE member <> ? AND `+where, member, scope).Scan(&others); err != nil {
		return fmt.Errorf("count family members: %w", err)
	}
	if others >= maxFamilyMembers {
		return fmt.Errorf("%w: too many family members", ErrInvalid)
	}
	return nil
}

func (s *Store) replaceOpinion(ctx context.Context, tx *Tx, caseID int64, member string, said []familySubject, where string, scope any) error {
	before, err := queryFamilyOpinions(ctx, tx, `member = ? AND `+where, member, scope)
	if err != nil {
		return err
	}
	unsaid := []int64{}
	for _, opinion := range before {
		if slices.ContainsFunc(said, opinion.repeats) {
			said = slices.DeleteFunc(said, opinion.repeats)
		} else {
			unsaid = append(unsaid, opinion.id)
		}
	}
	if len(unsaid) > 0 {
		if _, err := tx.ExecContext(ctx, `DELETE FROM family_opinions WHERE id = ANY(?)`, unsaid); err != nil {
			return fmt.Errorf("replace family opinion: %w", err)
		}
	}
	rows := [][]any{}
	added := map[familySubject]bool{}
	for _, subject := range said {
		if added[subject] {
			continue
		}
		added[subject] = true
		rows = append(rows, []any{caseID, member, idOrNull(subject.SelectionID), idOrNull(subject.ProposalID), idOrNull(subject.OptionID), idOrNull(subject.ItemID), subject.Reaction, subject.Comment, s.timestamp()})
	}
	if len(rows) == 0 {
		return nil
	}
	_, err = addRows(ctx, tx, "family opinions",
		`family_opinions (case_id, member, selection_id, proposal_id, proposal_option_id, proposal_item_id, reaction, comment, created_at)`,
		`(?, ?, ?, ?, ?, ?, ?, ?, ?)`, rows)
	return err
}

func (opinion FamilyOpinion) repeats(subject familySubject) bool {
	if opinion.Comment != "" && subject.SelectionID != 0 {
		return opinion.Comment == subject.Comment
	}
	return opinion.familySubject == subject
}

func queryFamilyOpinions(ctx context.Context, q queryer, where string, args ...any) ([]FamilyOpinion, error) {
	opinions := []FamilyOpinion{}
	err := eachRow(ctx, q, "family opinions",
		`SELECT id, case_id, member, COALESCE(selection_id, 0), COALESCE(proposal_id, 0), COALESCE(proposal_option_id, 0), COALESCE(proposal_item_id, 0), reaction, comment, created_at
		 FROM family_opinions WHERE `+where+` ORDER BY id`, args,
		func(row rowScanner) error {
			var opinion FamilyOpinion
			var at string
			if err := row.Scan(&opinion.id, &opinion.caseID, &opinion.Member, &opinion.SelectionID, &opinion.ProposalID, &opinion.OptionID, &opinion.ItemID,
				&opinion.Reaction, &opinion.Comment, &at); err != nil {
				return err
			}
			opinion.At = mustParseTime(at)
			opinions = append(opinions, opinion)
			return nil
		})
	return opinions, err
}

func (s *Store) ListFamilyOpinions(ctx context.Context, caseID int64) ([]FamilyOpinion, error) {
	return listOfCase(ctx, s, caseID, s.listFamilyOpinions)
}

func (s *Store) listFamilyOpinions(ctx context.Context, scope caseScope) (byCase[FamilyOpinion], error) {
	where, args := scope.filter("case_id")
	opinions, err := queryFamilyOpinions(ctx, s.db, where, args...)
	return groupByCase(opinions, func(opinion FamilyOpinion) int64 { return opinion.caseID }), err
}

func (s *Store) OpenSelectionOpinions(ctx context.Context, caseID int64) ([]FamilyOpinion, error) {
	return queryFamilyOpinions(ctx, s.db, `case_id = ? AND selection_id IN (SELECT id FROM material_selections WHERE case_id = ? AND status = ?)`, caseID, caseID, SelectionDraft)
}

func (s *Store) OpenProposalOpinions(ctx context.Context, proposalID int64) ([]FamilyOpinion, error) {
	return queryFamilyOpinions(ctx, s.db,
		`proposal_id = ? AND EXISTS (SELECT 1 FROM design_proposals p WHERE p.id = family_opinions.proposal_id AND p.status = ? AND NOT `+newerSentProposal+`)`, proposalID, ProposalSent)
}

func dropLikesOfOtherSpec(tx *Tx, selectionID int64, spec string) {
	tx.later(`DELETE FROM family_opinions WHERE selection_id = ? AND reaction <> '' AND EXISTS (SELECT 1 FROM material_selections s WHERE s.id = ? AND s.spec <> ?)`,
		selectionID, selectionID, spec)
}

func keepFamilyCommentsOfPlace(tx *Tx, selectionID int64) {
	tx.later(`UPDATE family_opinions f SET selection_id = other.id
		 FROM (SELECT MIN(o.id) AS id FROM material_selections s JOIN material_selections o ON o.case_id = s.case_id AND o.location = s.location AND o.item = s.item AND o.id <> s.id AND o.status = s.status
		       WHERE s.id = ?) other
		 WHERE f.selection_id = ? AND f.comment <> '' AND other.id IS NOT NULL`, selectionID, selectionID)
}
