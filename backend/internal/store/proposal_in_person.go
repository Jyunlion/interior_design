package store

import (
	"context"
	"fmt"
	"slices"
)

type ProposalInPersonMarkInput struct {
	ItemID   int64  `json:"itemId"`
	Reaction string `json:"reaction"`
}

type ProposalInPersonChoiceInput struct {
	OptionID int64 `json:"optionId"`
}

func knownProposalReaction(reaction string) bool {
	return slices.Contains([]string{"", ProposalLiked, ProposalDisliked}, reaction)
}

func (status ProposalStatus) decided(inPerson bool) bool {
	return status == ProposalConfirmed || status == ProposalSent && inPerson
}

func (p Proposal) decidedOn(option ProposalOption) bool {
	return option.Chosen || p.Status == ProposalSent && option.ChosenInPerson
}

func (p ProposalBrief) DecidedInPerson() bool {
	return p.Status == ProposalSent && p.InPersonAt != nil
}

func (p ProposalBrief) AwaitsClient() bool {
	return p.Status == ProposalSent && p.InPersonAt == nil
}

func (p Proposal) withoutInPerson() Proposal {
	p.InPersonAt = nil
	p.Options = slices.Clone(p.Options)
	for i := range p.Options {
		option := &p.Options[i]
		option.ChosenInPerson = false
		option.Sections = slices.Clone(option.Sections)
		for j := range option.Sections {
			section := &option.Sections[j]
			section.Items = slices.Clone(section.Items)
			for k := range section.Items {
				if item := &section.Items[k]; item.ReactionInPerson {
					item.Reaction, item.ReactionInPerson = "", false
				}
			}
		}
	}
	return p
}

func (s *Store) MarkProposalInPerson(ctx context.Context, id int64, input ProposalInPersonMarkInput) (Proposal, error) {
	if !knownProposalReaction(input.Reaction) {
		return Proposal{}, fmt.Errorf("%w: unknown proposal reaction", ErrInvalid)
	}
	return s.recordInPerson(ctx, id, func(tx *Tx, _ proposalState, _ string) error {
		result, err := tx.ExecContext(ctx,
			`UPDATE design_proposal_items i SET reaction = ?, reaction_in_person = ? FROM design_proposal_sections s, design_proposal_options o
			 WHERE i.id = ? AND s.id = i.section_id AND o.id = s.option_id AND o.proposal_id = ?`, input.Reaction, input.Reaction != "", input.ItemID, id)
		if err != nil {
			return fmt.Errorf("mark proposal photo in person: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: unknown proposal photo", ErrInvalid)
		}
		return nil
	})
}

func (s *Store) ChooseProposalInPerson(ctx context.Context, id int64, input ProposalInPersonChoiceInput) (Proposal, error) {
	return s.recordInPerson(ctx, id, func(tx *Tx, state proposalState, now string) error {
		if input.OptionID == 0 {
			return saveInPersonChoice(ctx, tx, id, 0, nil)
		}
		var known bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM design_proposal_options WHERE proposal_id = ? AND id = ?)`, id, input.OptionID).Scan(&known); err != nil {
			return fmt.Errorf("find proposal option: %w", err)
		}
		if !known {
			return fmt.Errorf("%w: choose one proposal option", ErrInvalid)
		}
		if state.status == ProposalDraft {
			if err := sendProposalDraft(ctx, tx, id, now); err != nil {
				return err
			}
			if _, err := ensureShareLink(ctx, tx, state.caseID, ShareProposal, id, now); err != nil {
				return err
			}
		}
		return saveInPersonChoice(ctx, tx, id, input.OptionID, now)
	})
}

func saveInPersonChoice(ctx context.Context, tx *Tx, id, optionID int64, at any) error {
	if _, err := tx.ExecContext(ctx, `UPDATE design_proposal_options SET chosen_in_person = (id = ?) WHERE proposal_id = ?`, optionID, id); err != nil {
		return fmt.Errorf("choose proposal option in person: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE design_proposals SET in_person_at = ? WHERE id = ?`, at, id); err != nil {
		return fmt.Errorf("record in-person choice: %w", err)
	}
	return nil
}

func (s *Store) recordInPerson(ctx context.Context, id int64, record func(tx *Tx, state proposalState, now string) error) (Proposal, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, id)
		if err != nil {
			return err
		}
		if state.superseded {
			return fmt.Errorf("%w: a newer proposal version exists", ErrWrongState)
		}
		if state.status.answered() {
			return fmt.Errorf("%w: an answered proposal takes no in-person notes", ErrWrongState)
		}
		now := s.timestamp()
		if err := record(tx, state, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, state.caseID, now)
	})
	if err != nil {
		return Proposal{}, err
	}
	return s.GetProposal(ctx, id)
}
