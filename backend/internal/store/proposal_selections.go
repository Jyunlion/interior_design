package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

const sameAsProposalPhoto = "同提案照片"

type ProposalSelectionItemInput struct {
	ItemID int64  `json:"itemId"`
	Name   string `json:"name"`
	Trade  string `json:"trade"`
}

type ProposalSelectionsInput struct {
	Items []ProposalSelectionItemInput `json:"items"`
}

type ProposalSelection struct {
	ItemID      int64 `json:"itemId"`
	SelectionID int64 `json:"selectionId"`
}

type proposalMaterialKey struct {
	section string
	photoID int64
	title   string
	spec    string
}

type proposalSelectionDraft struct {
	itemID    int64
	key       proposalMaterialKey
	selection SelectionInput
}

func (p Proposal) chosenItemKeys() ([]int64, map[int64]proposalMaterialKey) {
	order := []int64{}
	keys := map[int64]proposalMaterialKey{}
	for _, option := range p.Options {
		if !p.decidedOn(option) {
			continue
		}
		for _, section := range option.Sections {
			for _, item := range section.Items {
				order = append(order, item.ID)
				keys[item.ID] = proposalMaterialKey{section: section.Name, photoID: item.PhotoID, title: item.Title, spec: item.Spec}
			}
		}
	}
	return order, keys
}

func selectionsByProposalMaterial(ctx context.Context, q queryer, groupID int64) (map[proposalMaterialKey]int64, error) {
	made := map[proposalMaterialKey]int64{}
	err := eachRow(ctx, q, "selections made from a proposal",
		`SELECT m.id, s.name, i.photo_id, i.title, i.spec FROM material_selections m
		 JOIN design_proposal_items i ON i.id = m.proposal_item_id JOIN design_proposal_sections s ON s.id = i.section_id
		 JOIN design_proposal_options o ON o.id = s.option_id JOIN design_proposals p ON p.id = o.proposal_id
		 WHERE p.group_id = ? ORDER BY m.id`, []any{groupID},
		func(row rowScanner) error {
			var selectionID int64
			var key proposalMaterialKey
			if err := row.Scan(&selectionID, &key.section, &key.photoID, &key.title, &key.spec); err != nil {
				return err
			}
			made[key] = selectionID
			return nil
		})
	return made, err
}

func (s *Store) ListProposalSelections(ctx context.Context, proposalID int64) ([]ProposalSelection, error) {
	proposal, err := s.GetProposal(ctx, proposalID)
	if err != nil {
		return nil, err
	}
	made, err := selectionsByProposalMaterial(ctx, s.db, proposal.GroupID)
	if err != nil {
		return nil, err
	}
	listed := []ProposalSelection{}
	order, keys := proposal.chosenItemKeys()
	for _, itemID := range order {
		if selectionID, ok := made[keys[itemID]]; ok {
			listed = append(listed, ProposalSelection{ItemID: itemID, SelectionID: selectionID})
		}
	}
	return listed, nil
}

func (input ProposalSelectionsInput) drafts(keys map[int64]proposalMaterialKey) ([]proposalSelectionDraft, error) {
	if len(input.Items) == 0 {
		return nil, fmt.Errorf("%w: pick at least one proposal photo", ErrInvalid)
	}
	drafts := make([]proposalSelectionDraft, len(input.Items))
	for i, item := range input.Items {
		key, ok := keys[item.ItemID]
		if !ok {
			return nil, fmt.Errorf("%w: photo is not in the chosen proposal option", ErrInvalid)
		}
		name, spec := key.title, key.spec
		if name == "" {
			name = strings.TrimSpace(item.Name)
		}
		if name == "" {
			return nil, fmt.Errorf("%w: proposal photo needs a name to become a selection", ErrInvalid)
		}
		if tooLong(name, maxProposalNameRunes) {
			return nil, fmt.Errorf("%w: proposal text is too long", ErrInvalid)
		}
		if spec == "" {
			spec = sameAsProposalPhoto
		}
		selection, err := SelectionInput{Location: key.section, Item: name, Spec: spec, Trade: item.Trade}.normalized()
		if err != nil {
			return nil, err
		}
		drafts[i] = proposalSelectionDraft{itemID: item.ItemID, key: key, selection: selection}
	}
	return drafts, nil
}

func (s *Store) CreateProposalSelections(ctx context.Context, proposalID int64, input ProposalSelectionsInput) ([]ProposalSelection, error) {
	proposal, err := s.GetProposal(ctx, proposalID)
	if err != nil {
		return nil, err
	}
	if err := checkProposalIsDecided(proposal.Status, proposal.InPersonAt != nil, proposal.Superseded); err != nil {
		return nil, err
	}
	_, keys := proposal.chosenItemKeys()
	drafts, err := input.drafts(keys)
	if err != nil {
		return nil, err
	}
	made, err := selectionsByProposalMaterial(ctx, s.db, proposal.GroupID)
	if err != nil {
		return nil, err
	}
	copies, err := s.copyProposalPhotos(ctx, drafts, made)
	if err != nil {
		return nil, err
	}
	unused := map[int64][]photoCopy{}
	for _, copied := range copies {
		unused[copied.sourceID] = append(unused[copied.sourceID], copied)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		return s.insertProposalSelections(ctx, tx, proposalID, drafts, unused)
	})
	if err != nil {
		s.deleteBlobs(ctx, copiedFileNames(copies))
		return nil, err
	}
	for _, left := range unused {
		s.deleteBlobs(ctx, copiedFileNames(left))
	}
	return s.ListProposalSelections(ctx, proposalID)
}

func (s *Store) copyProposalPhotos(ctx context.Context, drafts []proposalSelectionDraft, made map[proposalMaterialKey]int64) ([]photoCopy, error) {
	wanted := map[proposalMaterialKey]bool{}
	photoIDs := []int64{}
	for _, draft := range drafts {
		if _, done := made[draft.key]; !done && !wanted[draft.key] {
			wanted[draft.key] = true
			photoIDs = append(photoIDs, draft.key.photoID)
		}
	}
	sources, err := photoSources(ctx, s.db,
		`SELECT p.id, p.file_name, p.content_type FROM unnest(CAST(? AS BIGINT[])) wanted(id) JOIN photos p ON p.id = wanted.id`, photoIDs)
	if err != nil {
		return nil, err
	}
	return s.copyPhotoFiles(ctx, sources)
}

func checkProposalIsDecided(status ProposalStatus, inPerson, superseded bool) error {
	if superseded || !status.decided(inPerson) {
		return fmt.Errorf("%w: only the latest answered proposal can become selections", ErrWrongState)
	}
	return nil
}

func (s *Store) insertProposalSelections(ctx context.Context, tx *Tx, proposalID int64, drafts []proposalSelectionDraft, copies map[int64][]photoCopy) error {
	state, err := lockProposal(ctx, tx, proposalID)
	if err != nil {
		return err
	}
	if err := checkProposalIsDecided(state.status, state.inPerson, state.superseded); err != nil {
		return err
	}
	made, err := selectionsByProposalMaterial(ctx, tx, state.groupID)
	if err != nil {
		return err
	}
	now := s.timestamp()
	for _, draft := range drafts {
		if _, done := made[draft.key]; done {
			continue
		}
		if available := copies[draft.key.photoID]; len(available) > 0 {
			draft.selection.PhotoIDs, err = insertCasePhotoCopies(ctx, tx, state.caseID, available[:1], now)
			if err != nil {
				return err
			}
			copies[draft.key.photoID] = available[1:]
		}
		added, err := insertSelections(ctx, tx, state.caseID, []selectionRow{{SelectionInput: draft.selection, proposalItemID: sql.NullInt64{Int64: draft.itemID, Valid: true}}}, now)
		if err != nil {
			return err
		}
		made[draft.key] = added[0]
	}
	return touchCase(ctx, tx, state.caseID, now)
}

func (s *Store) ProposalItemFromMaterial(ctx context.Context, caseID, materialID int64) (ProposalItemInput, error) {
	material, err := s.GetMaterial(ctx, materialID)
	if err != nil {
		return ProposalItemInput{}, err
	}
	photos, err := photoSources(ctx, s.db, `SELECT id, file_name, content_type FROM material_photos WHERE material_id = ? ORDER BY id LIMIT 1`, materialID)
	if err != nil {
		return ProposalItemInput{}, err
	}
	selection, err := s.prefillSelection(ctx, caseID, SelectionInput{Item: material.Name, Spec: material.Spec}, photos)
	if err != nil {
		return ProposalItemInput{}, err
	}
	if len(selection.PhotoIDs) == 0 {
		return ProposalItemInput{}, fmt.Errorf("%w: material has no photo for a proposal", ErrInvalid)
	}
	return ProposalItemInput{PhotoID: selection.PhotoIDs[0], Title: selection.Item, Spec: selection.Spec}, nil
}

func (s *Store) SaveProposalItemAsMaterial(ctx context.Context, itemID int64, input SelectionTradeInput) (SavedMaterial, error) {
	var title, spec string
	err := s.db.QueryRowContext(ctx, `SELECT title, spec FROM design_proposal_items WHERE id = ?`, itemID).Scan(&title, &spec)
	if err != nil {
		return SavedMaterial{}, notFoundIfNoRows(err)
	}
	return s.saveCasePhotosAsMaterial(ctx, MaterialInput{Trade: input.Trade, Name: title, Spec: spec},
		`SELECT p.id, p.file_name, p.content_type FROM photos p JOIN design_proposal_items i ON i.photo_id = p.id WHERE i.id = ?`, itemID)
}
